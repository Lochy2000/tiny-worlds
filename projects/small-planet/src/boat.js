// boat.js: dinghy model, dock, boarding, sailing and mooring.
// Boarding is a terrain-height threshold checked in main.js each
// frame. Stage 3 redesign: lofted plank hull, billowing sails,
// rigging, cargo, lantern, wake and a built dock. The boat stays
// grown to the frozen scale, 28 Dec 2026: 2.58 long.
import * as THREE from 'three';
import { R, SEA, COL, BOARD_H, SHORE_H, SAIL_MAX_SPEED, angleForUnits } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, alignToNormal, slerpDir, randomTangent } from './planet.js';
import { char } from './character.js';
import { caption, updateSailUI } from './ui.js';
import { BOAT_THRUST, BOAT_THRUST_DIR_RATE, BOAT_DRAG,
  BOAT_HEADING_RATE, BOAT_HEEL_RATE, BOAT_HEEL_MAX,
  applyBoatCollision } from './movement.js';
import { transportDesired, clearDesiredLock } from './input.js';
import { blip } from './audio.js';
import { SCALE } from '../../../shared/scale.js';

/* ---------- boat and dock ---------- */

// Boat state. The boat is a direction plus heading, same as the
// character. Once the ground under the character is below
// BOARD_H, the boat is under them that same frame. No timer, no
// fade. That is what makes boarding feel instant.
export const boat = {
  group: null, dir: new THREE.Vector3(0, 1, 0),
  heading: new THREE.Vector3(0, 0, -1),
  vel: new THREE.Vector3(), thrustDir: new THREE.Vector3(),
  pop: 0, lastDeepDir: null, heel: 0
};

// Hull stations, stern to bow: z, half width, sheer height, keel
// height. Lofting these gives a dinghy shape instead of a crate:
// wide amidships, pinched bow, flat transom stern.
export const HULL_STATIONS = [
  [-0.78, 0.20, 0.34, 0.10],
  [-0.62, 0.30, 0.30, -0.02],
  [-0.35, 0.35, 0.28, -0.09],
  [0.00, 0.36, 0.28, -0.10],
  [0.35, 0.33, 0.29, -0.06],
  [0.62, 0.24, 0.33, 0.04],
  [0.80, 0.03, 0.40, 0.22]
];
export const BOAT_LENGTH = SCALE.dinghyLength; // 2.58, 2.00 H
export const BOAT_BEAM = SCALE.dinghyBeam;     // 1.10
export const BOAT_MAST = SCALE.dinghyMast;     // 2.06
// Model was built 1.58 by 0.72, mast 1.52. Group scale
// stretches it to the frozen numbers exactly, proportions
// of the loft kept. Length, beam and mast all land exact.
export const BOAT_BASE_SCALE = {
  x: SCALE.dinghyBeam / 0.72,
  y: SCALE.dinghyMast / 1.52,
  z: SCALE.dinghyLength / 1.58
};

function sectionPoints([z, w, sheer, keel]) {
  return [
    new THREE.Vector3(-w, sheer, z),
    new THREE.Vector3(-w * 0.92, sheer - 0.17, z),
    new THREE.Vector3(0, keel, z),
    new THREE.Vector3(w * 0.92, sheer - 0.17, z),
    new THREE.Vector3(w, sheer, z)
  ];
}

// Lofted hull skin. Flat shading keeps the plank facets readable.
function loftGeometry(scaleW = 1, liftY = 0) {
  const rows = HULL_STATIONS.map(st => {
    const [z, w, sheer, keel] = st;
    return sectionPoints([z, w * scaleW, sheer + liftY, keel + liftY]);
  });
  const pos = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const a = rows[i][j], b = rows[i][j + 1];
      const c = rows[i + 1][j + 1], d = rows[i + 1][j];
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.computeVertexNormals();
  return geo;
}

// Painted stripe along the topsides, a lofted band just outside
// the hull skin so it never z-fights.
function stripeGeometry() {
  const pos = [];
  for (const side of [-1, 1]) {
    const top = [], low = [];
    for (const [z, w, sheer] of HULL_STATIONS) {
      top.push(new THREE.Vector3(side * (w + 0.008), sheer - 0.015, z));
      low.push(new THREE.Vector3(
        side * (w * 0.965 + 0.008), sheer - 0.095, z));
    }
    for (let i = 0; i < top.length - 1; i++) {
      const a = top[i], b = low[i], c = low[i + 1], d = top[i + 1];
      if (side > 0) {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      } else {
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
        pos.push(a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.computeVertexNormals();
  return geo;
}

// A bar between two points: rails, rigging, rope, tiller.
function bar(a, b, radius, mat) {
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, len, 6), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Billowing sail on a small grid. The foot and head edges meet at
// the mast, the leech runs clew to head, and the middle bellies
// out sideways. Vertex colours give the horizontal stripes.
function sailGeometry(tack, head, clew, belly, stripeEvery = 0.24) {
  const N = 7, pos = [], col = [], idx = [];
  const cream = new THREE.Color('#F3EFE6');
  const brick = new THREE.Color('#A63A2A');
  for (let j = 0; j <= N; j++) {
    const v = j / N;
    const luff = tack.clone().lerp(head, v);
    const leech = clew.clone().lerp(head, v);
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = luff.clone().lerp(leech, u);
      p.x += Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * belly;
      pos.push(p.x, p.y, p.z);
      const c = (Math.floor(v / stripeEvery) % 2 === 0) ? cream : brick;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('color',
    new THREE.BufferAttribute(new Float32Array(col), 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildBoat() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({
    color: '#9A6A3C', flatShading: true, roughness: 1,
    side: THREE.DoubleSide });
  const darkWood = new THREE.MeshStandardMaterial({
    color: '#6B4A2E', flatShading: true, roughness: 1 });
  const paleWood = new THREE.MeshStandardMaterial({
    color: '#D8BE93', flatShading: true, roughness: 1,
    side: THREE.DoubleSide });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: '#4A3B2A', roughness: 1 });

  const hull = new THREE.Mesh(loftGeometry(), hullMat);
  hull.castShadow = true; hull.receiveShadow = true;
  // Pale interior skin, slightly inside the outer loft.
  const inner = new THREE.Mesh(loftGeometry(0.90, 0.025), paleWood);
  inner.receiveShadow = true;
  const stripe = new THREE.Mesh(stripeGeometry(),
    new THREE.MeshStandardMaterial({
      color: COL.brick, flatShading: true, roughness: 1,
      side: THREE.DoubleSide }));
  g.add(hull, inner, stripe);

  // Transom across the stern.
  const transom = new THREE.Mesh(
    new THREE.BoxGeometry(0.40, 0.28, 0.04), hullMat);
  transom.position.set(0, 0.23, -0.78); transom.rotation.x = 0.1;
  transom.castShadow = true;
  g.add(transom);

  // Gunwale rail following the sheer line, both sides and stern.
  for (const side of [-1, 1]) {
    const pts = HULL_STATIONS.map(([z, w, sheer]) =>
      V(side * w, sheer + 0.015, z));
    for (let i = 0; i < pts.length - 1; i++) {
      g.add(bar(pts[i], pts[i + 1], 0.028, darkWood));
    }
  }
  g.add(bar(V(-0.20, 0.355, -0.78), V(0.20, 0.355, -0.78), 0.028, darkWood));

  // Plank lines: two dark seams running the length of the hull.
  for (const side of [-1, 1]) {
    for (const drop of [0.13, 0.21]) {
      const pts = HULL_STATIONS.map(([z, w, sheer]) =>
        V(side * (w * 0.97 + 0.004), sheer - drop, z));
      for (let i = 0; i < pts.length - 1; i++) {
        g.add(bar(pts[i], pts[i + 1], 0.006, ropeMat));
      }
    }
  }

  // Floorboards with gaps, low in the hull.
  for (let i = -2; i <= 2; i++) {
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.025, 1.12), paleWood);
    board.position.set(i * 0.105, 0.015, -0.05);
    board.receiveShadow = true;
    g.add(board);
  }
  // Thwart benches. The aft one is the seat; its height matches
  // the seated pose lift in character.js.
  for (const [z, w] of [[-0.38, 0.62], [0.04, 0.66], [0.44, 0.56]]) {
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.045, 0.20), darkWood);
    bench.position.set(0, 0.27, z);
    bench.castShadow = true; bench.receiveShadow = true;
    g.add(bench);
    for (const sx of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.16), darkWood);
      leg.position.set(sx * (w / 2 - 0.06), 0.13, z);
      g.add(leg);
    }
  }

  // Mast, boom swung out to starboard so the sail clears his
  // head, and the two sails.
  const mastTop = V(0, 1.52, 0.28);
  const mast = bar(V(0, 0.05, 0.28), mastTop, 0.030, darkWood);
  const boomEnd = V(0.36, 0.70, -0.54);
  const boom = bar(V(0, 0.64, 0.28), boomEnd, 0.022, darkWood);
  g.add(mast, boom);
  const sailMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, side: THREE.DoubleSide,
    flatShading: true });
  const mainsail = new THREE.Mesh(
    sailGeometry(V(0, 0.66, 0.28), V(0, 1.48, 0.28), boomEnd, 0.15),
    sailMat);
  mainsail.castShadow = true;
  const jib = new THREE.Mesh(
    sailGeometry(V(0, 0.44, 0.72), V(0, 1.40, 0.28),
      V(-0.24, 0.64, 0.02), -0.09, 1.1),
    sailMat);
  jib.castShadow = true;
  g.add(mainsail, jib);

  // Rigging: forestay, backstays, shrouds, mainsheet.
  g.add(bar(mastTop, V(0, 0.42, 0.76), 0.007, ropeMat));
  g.add(bar(mastTop, V(-0.18, 0.36, -0.76), 0.007, ropeMat));
  g.add(bar(mastTop, V(0.18, 0.36, -0.76), 0.007, ropeMat));
  g.add(bar(V(0, 1.30, 0.28), V(-0.35, 0.30, 0.10), 0.007, ropeMat));
  g.add(bar(V(0, 1.30, 0.28), V(0.35, 0.30, 0.10), 0.007, ropeMat));
  g.add(bar(boomEnd, V(0.14, 0.34, -0.72), 0.007, ropeMat));

  // Pennant at the masthead.
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0); flagShape.lineTo(0, 0.12);
  flagShape.lineTo(-0.30, 0.045); flagShape.closePath();
  const flag = new THREE.Mesh(new THREE.ShapeGeometry(flagShape),
    new THREE.MeshStandardMaterial({
      color: COL.brick, roughness: 1, side: THREE.DoubleSide }));
  flag.position.set(0, 1.52, 0.28);
  flag.rotation.y = Math.PI / 2;
  g.add(flag);

  // Tiller reaching forward to the seated right hand, rudder
  // blade behind the transom.
  g.add(bar(V(0, 0.34, -0.80), V(0.17, 0.50, -0.42), 0.020, darkWood));
  const rudder = new THREE.Mesh(
    new THREE.BoxGeometry(0.035, 0.34, 0.16), darkWood);
  rudder.position.set(0, 0.10, -0.85); rudder.rotation.x = 0.15;
  g.add(rudder);

  // Cargo: crate and barrel forward, coiled rope, shipped oar.
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.24, 0.24), paleWood);
  crate.position.set(-0.15, 0.16, 0.52); crate.rotation.y = 0.3;
  crate.castShadow = true;
  g.add(crate);
  for (const dy of [-0.08, 0.08]) {
    const batten = new THREE.Mesh(
      new THREE.BoxGeometry(0.255, 0.045, 0.255), darkWood);
    batten.position.set(-0.15, 0.16 + dy, 0.52);
    batten.rotation.y = 0.3;
    g.add(batten);
  }
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.105, 0.105, 0.28, 10), hullMat);
  barrel.position.set(0.16, 0.18, 0.50); barrel.castShadow = true;
  g.add(barrel);
  for (const dy of [-0.09, 0.09]) {
    const hoop = new THREE.Mesh(
      new THREE.TorusGeometry(0.108, 0.012, 6, 14), ropeMat);
    hoop.position.set(0.16, 0.18 + dy, 0.50);
    hoop.rotation.x = Math.PI / 2;
    g.add(hoop);
  }
  const coil = new THREE.Mesh(
    new THREE.TorusGeometry(0.10, 0.032, 6, 14),
    new THREE.MeshStandardMaterial({ color: '#C9B08A', roughness: 1 }));
  coil.position.set(0.18, 0.06, -0.12);
  coil.rotation.x = Math.PI / 2;
  g.add(coil);
  g.add(bar(V(-0.27, 0.20, 0.42), V(-0.27, 0.20, -0.42), 0.018, paleWood));
  const blade = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.10, 0.30), paleWood);
  blade.position.set(-0.27, 0.20, -0.55);
  g.add(blade);

  // Stern lantern: caged lamp with a warm halo at night. The
  // point light makes boat and character read after dark.
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 10, 8), lanternMat);
  lantern.position.set(-0.16, 0.56, -0.70);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#FFC46B', transparent: true, opacity: 0,
    depthWrite: false });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.20, 12, 10), haloMat);
  halo.position.copy(lantern.position);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.09, 8), darkWood);
  cap.position.set(-0.16, 0.67, -0.70);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.085, 0.035, 8), darkWood);
  base.position.set(-0.16, 0.46, -0.70);
  g.add(lantern, halo, cap, base);
  g.add(bar(V(-0.16, 0.30, -0.72), V(-0.16, 0.46, -0.70), 0.016, darkWood));
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.4;
    const x = -0.16 + Math.cos(a) * 0.075;
    const z = -0.70 + Math.sin(a) * 0.075;
    g.add(bar(V(x, 0.46, z), V(x, 0.64, z), 0.008, darkWood));
  }
  const lanternLight = new THREE.PointLight('#FFC46B', 0, 6, 1.6);
  lanternLight.position.copy(lantern.position);
  g.add(lanternLight);

  // Bow foam: two flat ellipses at the waterline, opacity driven
  // by speed in placeBoat.
  const bowFoamMats = [];
  for (const sx of [-1, 1]) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#F3EFE6', transparent: true, opacity: 0,
      depthWrite: false });
    const foam = new THREE.Mesh(new THREE.CircleGeometry(0.20, 12), mat);
    foam.geometry.rotateX(-Math.PI / 2);
    foam.position.set(sx * 0.20, 0.015, 0.62);
    foam.scale.set(0.8, 1, 1.9);
    foam.rotation.y = sx * 0.35;
    g.add(foam);
    bowFoamMats.push(mat);
  }

  g.userData.lanternMat = lanternMat;
  g.userData.lanternLight = lanternLight;
  g.userData.lanternHaloMat = haloMat;
  g.userData.bowFoamMats = bowFoamMats;
  g.userData.sail = mainsail;
  g.userData.flag = flag;
  boat.group = g;
  S.scene.add(g);
}

// Wake: fading foam quads dropped behind the stern. Each carries
// its own starting opacity so main.js can fade it honestly.
export const wake = [];
export function dropWake() {
  const quad = new THREE.Mesh(new THREE.CircleGeometry(0.45, 12),
    new THREE.MeshBasicMaterial({
      color: '#F3EFE6', transparent: true, opacity: 0.34,
      depthWrite: false }));
  quad.geometry.rotateX(-Math.PI / 2);
  const behind = boat.dir.clone()
    .addScaledVector(boat.heading, -0.14).normalize();
  quad.position.copy(behind).multiplyScalar(R + SEA + 0.045);
  alignToNormal(quad, behind);
  quad.scale.set(1.2, 1, 2.2);
  S.scene.add(quad);
  wake.push({ quad, life: 1, base: 0.34 });
  if (wake.length > 40) {
    const old = wake.shift();
    S.scene.remove(old.quad);
    old.quad.geometry.dispose(); old.quad.material.dispose();
  }
}

// Dock near spawn: built planks with gaps, side beams, capped
// posts, rope swags, a cleat and a live mooring line to the bow.
// Search outward from spawn for the nearest water.
export function buildDock() {
  S.dockDir = null;
  S.dockCleat = null;
  if (S.mooringLine) { S.scene.remove(S.mooringLine); S.mooringLine = null; }
  let best = null, bestDist = 1e9;
  for (let i = 0; i < 4000; i++) {
    const dir = char.dir.clone()
      .addScaledVector(randomTangent(char.dir),
        S.rand() * angleForUnits(5.5)).normalize();
    if (heightAt(dir) < -0.3 && char.dir.angleTo(dir) < bestDist) {
      bestDist = char.dir.angleTo(dir); best = dir;
    }
  }
  S.sailing = false;
  boat.vel.set(0, 0, 0);
  updateSailUI();
  if (!best) { boat.dir.copy(char.dir); boat.group.visible = false; return; }
  boat.group.visible = true;
  S.dockDir = best;
  const shoreDir = slerpDir(char.dir, best, 0.72);
  const midDir = slerpDir(shoreDir, best, 0.5);
  // Local frame: Y up the normal, +Z toward open water.
  const heading = best.clone()
    .addScaledVector(midDir, -best.dot(midDir)).normalize();
  const g = new THREE.Group();
  g.position.copy(midDir).multiplyScalar(R + SEA);
  const xAxis = new THREE.Vector3().crossVectors(midDir, heading).normalize();
  const zAxis = new THREE.Vector3().crossVectors(xAxis, midDir).normalize();
  g.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(xAxis, midDir.clone(), zAxis));
  const plankMat = new THREE.MeshStandardMaterial({
    color: '#8A5A33', roughness: 1 });
  const darkWood = new THREE.MeshStandardMaterial({
    color: '#6B4A2E', roughness: 1 });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: '#C9B08A', roughness: 1 });
  const span = shoreDir.angleTo(best) * R;
  const half = Math.max(0.55, span / 2);
  const plankCount = Math.max(4, Math.round(span / 0.36));
  for (let i = 0; i < plankCount; i++) {
    const z = -half + (i / (plankCount - 1)) * half * 2;
    const plank = new THREE.Mesh(
      new THREE.BoxGeometry(1.30, 0.07, 0.36), plankMat);
    plank.position.set(0, 0.30, z);
    plank.castShadow = true; plank.receiveShadow = true;
    g.add(plank);
  }
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.13, half * 2 + 0.2), darkWood);
    beam.position.set(sx * 0.52, 0.21, 0);
    beam.castShadow = true;
    g.add(beam);
  }
  // Posts in pairs, capped, with rope swags down one side.
  const postTops = [];
  const pairs = Math.max(2, Math.round(span / 0.9));
  for (let i = 0; i <= pairs; i++) {
    const z = -half + (i / pairs) * half * 2;
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.075, 1.25, 7), darkWood);
      post.position.set(sx * 0.62, 0.10, z);
      post.castShadow = true;
      g.add(post);
      const capTop = new THREE.Mesh(
        new THREE.ConeGeometry(0.10, 0.12, 7), plankMat);
      capTop.position.set(sx * 0.62, 0.78, z);
      g.add(capTop);
      if (sx > 0) postTops.push(V(0.62, 0.66, z));
    }
  }
  for (let i = 0; i < postTops.length - 1; i++) {
    const a = postTops[i], b = postTops[i + 1];
    let prev = a;
    for (let j = 1; j <= 6; j++) {
      const t = j / 6;
      const p = a.clone().lerp(b, t);
      p.y -= Math.sin(Math.PI * t) * 0.18;
      g.add(bar(prev, p, 0.014, ropeMat));
      prev = p;
    }
  }
  // Cleat at the water end. Its world position is kept so the
  // mooring line can be redrawn each frame while moored.
  const cleat = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.06, 0.09), darkWood);
  cleat.position.set(0.40, 0.38, half - 0.08);
  g.add(cleat);
  g.add(bar(V(0.40, 0.30, half - 0.08), V(0.40, 0.39, half - 0.08),
    0.025, darkWood));
  S.world.add(g);
  g.updateMatrixWorld(true);
  S.dockCleat = cleat.getWorldPosition(new THREE.Vector3());

  // Mooring line: 13 points, sagging curve, updated in placeBoat.
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(13 * 3), 3));
  S.mooringLine = new THREE.Line(lineGeo,
    new THREE.LineBasicMaterial({ color: '#C9B08A' }));
  S.scene.add(S.mooringLine);

  // Centre sits out in the water so the 2.58 hull clears
  // the dock and the shore it is tied to.
  boat.dir.copy(best)
      .addScaledVector(heading, angleForUnits(1.0)).normalize();
  boat.heading.copy(heading);
  boat.lastDeepDir = boat.dir.clone();
  placeBoat(0, 0);
}

// Heel from the turn: velocity across the heading rolls the boat.
// Pure, so the harness can check the sign without rendering.
export function heelFor(vel, heading, dir) {
  return THREE.MathUtils.clamp(
    vel.clone().cross(heading).dot(dir) * 0.10, -BOAT_HEEL_MAX, BOAT_HEEL_MAX);
}

export function placeBoat(dt, time) {
  const moored = !S.sailing;
  const bob = Math.sin(time * 0.0021) * (moored ? 0.055 : 0.040);
  const popScale = boat.pop > 0 ? 1 - boat.pop * 0.35 : 1;
  boat.group.position.copy(boat.dir)
    .multiplyScalar(R + SEA + 0.03 + bob);
  const y = boat.dir.clone();
  const z = boat.heading.clone();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  boat.group.quaternion.setFromRotationMatrix(m);
  // Heel into turns, eased so it does not snap frame to frame.
  // Moored, the boat just rocks and yaws gently on its line.
  const heelTarget = moored
    ? Math.sin(time * 0.0013) * 0.045
    : heelFor(boat.vel, boat.heading, boat.dir);
  boat.heel += (heelTarget - boat.heel) * (1 - Math.exp(-dt * BOAT_HEEL_RATE));
  boat.group.rotateZ(boat.heel + Math.sin(time * 0.0017) * 0.025);
  boat.group.rotateX(Math.sin(time * 0.0023) * 0.022);
  if (moored) boat.group.rotateY(Math.sin(time * 0.0009) * 0.05);
  // Sail and pennant move with wind and boat speed.
  const spd = boat.vel.length();
  if (boat.group.userData.sail) {
    boat.group.userData.sail.rotation.y =
      Math.sin(time * 0.0016) * (0.03 + spd * 0.02);
  }
  if (boat.group.userData.flag) {
    boat.group.userData.flag.rotation.y =
      Math.PI / 2 + Math.sin(time * 0.009) * 0.35;
  }
  // Bow foam grows with speed, gone when moored.
  const foam = THREE.MathUtils.clamp((spd - 0.5) / 2.4, 0, 1) * 0.5;
  for (const mat of boat.group.userData.bowFoamMats || []) {
    mat.opacity = foam;
  }
  boat.group.scale.set(BOAT_BASE_SCALE.x * popScale,
    BOAT_BASE_SCALE.y * popScale, BOAT_BASE_SCALE.z * popScale);
  if (boat.pop > 0) boat.pop = Math.max(0, boat.pop - dt / 0.14);
  updateMooringLine(moored);
}

// Sagging line from dock cleat to bow while moored. Hidden the
// moment you sail, because you cast off.
function updateMooringLine(moored) {
  if (!S.mooringLine) return;
  const show = moored && !!S.dockCleat && boat.group.visible &&
    boat.dir.angleTo(S.dockDir || boat.dir) < angleForUnits(2.0);
  S.mooringLine.visible = show;
  if (!show) return;
  const bow = V(0, 0.40 * BOAT_BASE_SCALE.y, 0.76 * BOAT_BASE_SCALE.z)
    .applyQuaternion(boat.group.quaternion)
    .add(boat.group.position);
  const attr = S.mooringLine.geometry.attributes.position;
  const sag = Math.min(0.3, S.dockCleat.distanceTo(bow) * 0.14);
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const p = S.dockCleat.clone().lerp(bow, t);
    p.addScaledVector(p.clone().normalize(),
      -Math.sin(Math.PI * t) * sag);
    attr.setXYZ(i, p.x, p.y, p.z);
  }
  attr.needsUpdate = true;
}

export function boardBoat(captionText) {
  S.sailing = true;
  S.suppressBoard = false;
  boat.dir.copy(char.dir);
  boat.heading.copy(char.heading);
  // Keep wading momentum so boarding does not stop you dead.
  boat.vel.copy(char.heading).multiplyScalar(1.2);
  boat.thrustDir.copy(char.heading);
  boat.pop = 1;
  boat.group.visible = true;
  boat.lastDeepDir = char.dir.clone();
  caption(captionText);
  blip(240, 0.16, 0.05, 'triangle');
  updateSailUI();
}

export function stepOff() {
  S.sailing = false;
  // Moor on the deeper side, never up on the beach.
  if (boat.lastDeepDir) boat.dir.copy(boat.lastDeepDir);
  boat.vel.set(0, 0, 0);
  char.dir.copy(boat.dir.clone()
    .addScaledVector(boat.heading, angleForUnits(1.4)).normalize());
  char.heading.copy(boat.heading);
  caption('Shore. The boat stays here.');
  blip(200, 0.12, 0.04, 'triangle');
  updateSailUI();
}

// Sail button, contextual: it only shows near the boat or
// wading (Step ashore while sailing). No permanent button.

// Nearest direction to `from` whose terrain height passes pred,
// searching rings outward. Deterministic, unlike random probes,
// so the Sail button always finds water or land if it exists
// within reach.
export function findNear(from, pred, maxAngle = angleForUnits(9)) {
  if (pred(heightAt(from), from)) return from.clone();
  const seed = Math.abs(from.y) < 0.9
    ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const u = seed.clone().addScaledVector(from, -seed.dot(from)).normalize();
  const w = from.clone().cross(u).normalize();
  for (let r = angleForUnits(0.4); r <= maxAngle;
      r += angleForUnits(0.4)) {
    const steps = Math.max(12, Math.round(r * 90));
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const dir = from.clone().multiplyScalar(Math.cos(r))
        .addScaledVector(u, Math.cos(t) * Math.sin(r))
        .addScaledVector(w, Math.sin(t) * Math.sin(r)).normalize();
      if (pred(heightAt(dir), dir)) return dir;
    }
  }
  return null;
}

export function toggleSail() {
  clearDesiredLock();
  if (S.sailing) {
    // Step ashore. Near the rock islet, land on the rocks and
    // suppress auto-boarding until clear of them, since the
    // terrain height there is deep water. Elsewhere search a
    // ring for gentle land, and stay sailing if there is none.
    const islet = S.colliders.find(c => c.kind === 'islet');
    if (islet && boat.dir.angleTo(islet.dir) < angleForUnits(2.4)) {
      char.dir.copy(islet.dir);
      char.heading.copy(boat.heading);
      char.vel.set(0, 0, 0);
      S.sailing = false;
      S.suppressBoard = true;
      boat.vel.set(0, 0, 0);
      if (boat.lastDeepDir) boat.dir.copy(boat.lastDeepDir);
      caption('The rock islet. Mind the stone.');
      updateSailUI();
      return;
    }
    const best = findNear(boat.dir,
      (h, dir) => h >= 0.06 && h <= 0.75 && slopeAt(dir) <= 0.65,
      angleForUnits(3.0));
    if (!best) {
      caption('No shore near here.');
      return;
    }
    char.dir.copy(best);
    char.heading.copy(boat.heading);
    char.vel.set(0, 0, 0);
    S.sailing = false;
    boat.vel.set(0, 0, 0);
    if (boat.lastDeepDir) boat.dir.copy(boat.lastDeepDir);
    caption('Ashore. The boat stays moored.');
    updateSailUI();
    return;
  }
  // Sail shows near the boat or wading, so board where the boat
  // is. Wading away from it, find the nearest deep water.
  if (boat.group && boat.group.visible &&
      boat.dir.angleTo(char.dir) < angleForUnits(2.0)) {
    char.dir.copy(boat.dir);
    boardBoat('Sailing. Steer with WASD or the stick.');
    return;
  }
  const best = findNear(char.dir, h => h < -0.35, 3.0);
  if (!best) {
    caption('No deep water near here.');
    return;
  }
  char.dir.copy(best);
  boardBoat('Sailing. Steer with WASD or the stick.');
}

// Sailing: velocity is a tangent vector with drag, so the boat
// drifts and turns slower than the character walks. Heading
// follows velocity. Ground height decides stepping off.
export function sailStep(dt, desired, strength) {
  const maxSpeed = SAIL_MAX_SPEED;
  if (desired) {
    // Thrust direction eases toward the input, so steering
    // swings the push round instead of snapping it.
    if (boat.thrustDir.lengthSq() < 0.001) boat.thrustDir.copy(desired);
    boat.thrustDir.lerp(desired, 1 - Math.exp(-dt * BOAT_THRUST_DIR_RATE));
    boat.thrustDir.addScaledVector(boat.dir,
      -boat.thrustDir.dot(boat.dir)).normalize();
    boat.vel.addScaledVector(boat.thrustDir,
      dt * BOAT_THRUST * strength);
  }
  boat.vel.multiplyScalar(Math.exp(-dt * BOAT_DRAG));
  if (boat.vel.length() > maxSpeed) boat.vel.setLength(maxSpeed);
  // Keep velocity tangent to the sphere at the boat.
  boat.vel.addScaledVector(boat.dir, -boat.vel.dot(boat.dir));
  let speed = boat.vel.length();
  if (speed > 0.05) {
    const travel = boat.vel.clone().normalize();
    const angle = (speed * dt) / R;
    const axis = boat.dir.clone().cross(travel).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    boat.dir.applyQuaternion(q).normalize();
    boat.vel.applyQuaternion(q);
    boat.thrustDir.applyQuaternion(q);
    transportDesired(q);
    boat.heading.applyQuaternion(q);
    boat.heading.addScaledVector(boat.dir, -boat.heading.dot(boat.dir)).normalize();
    const target = travel.clone()
      .addScaledVector(boat.dir, -travel.dot(boat.dir)).normalize();
    boat.heading.lerp(target,
      1 - Math.exp(-dt * BOAT_HEADING_RATE)).normalize();
    S.wakeTimer -= dt;
    if (S.wakeTimer <= 0 && speed > 0.7) { dropWake(); S.wakeTimer = 0.16; }
  }
  // The rock islet blocks the boat. Houses do not.
  applyBoatCollision(boat, S.colliders);
  speed = boat.vel.length();
  char.dir.copy(boat.dir);
  char.heading.copy(boat.heading);
  const h = heightAt(boat.dir);
  if (h < -0.28) boat.lastDeepDir = boat.dir.clone();
  if (h > SHORE_H && speed > 0.25) stepOff();
  return speed > 0.12;
}
