// buildings.js: depot, post office, church, ten houses,
// lighthouse and keeper. Tile roofs with ridge caps, framed
// windows on every side (no blank backs), foundations, door
// frames. Window panes share materials in litMats so main.js
// can light them all at night. Colliders are circles the
// driving physics slides round.
import * as THREE from 'three';
import { COL, DEPOT, POST_OFFICE, CHURCH, HOUSES,
  LIGHTHOUSE, KEEPER } from './config.js';
import { heightAt } from './terrain.js';
import { S } from './state.js';

export const colliders = [];
export const litMats = [];
export const dynamic = { bell: null, keeperArm: null, beam: null, beamPivot: null };

const MAT = {};
function mat(name, colour, opts = {}) {
  if (!MAT[name]) {
    MAT[name] = new THREE.MeshStandardMaterial(
      { color: colour, roughness: 0.95, ...opts });
  }
  return MAT[name];
}
function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function box(w, h, d, material, x, y, z) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

// One shared pane material per building so windows light
// together but houses do not all switch at the same instant
// in main.js (it staggers by index).
function paneMat() {
  const m = new THREE.MeshStandardMaterial({
    color: '#33424E', roughness: 0.4,
    emissive: '#FFB85C', emissiveIntensity: 0
  });
  litMats.push(m);
  return m;
}

function windowUnit(pane, w = 0.72, h = 0.92) {
  const g = new THREE.Group();
  g.add(box(w + 0.16, h + 0.16, 0.07, mat('cream', COL.cream), 0, 0, 0));
  const p = mesh(new THREE.PlaneGeometry(w, h), pane, 0, 0, 0.045);
  p.castShadow = false;
  g.add(p);
  g.add(box(0.05, h, 0.03, mat('cream', COL.cream), 0, 0, 0.06));
  g.add(box(w, 0.05, 0.03, mat('cream', COL.cream), 0, 0, 0.06));
  g.add(box(w + 0.26, 0.09, 0.16, mat('cream', COL.cream), 0, -h / 2 - 0.1, 0.04));
  return g;
}

// Roof from two sloped slabs plus gable triangles. Slabs have
// correct outward normals by construction, and thin battens
// across them read as tile rows.
function roof(w, d, rise, colour) {
  const g = new THREE.Group();
  const slope = Math.hypot(d / 2 + 0.45, rise);
  const ang = Math.atan2(rise, d / 2 + 0.45);
  for (const s of [-1, 1]) {
    const slab = box(w + 0.7, 0.14, slope, mat('roof' + colour, colour),
      0, rise / 2, s * (d / 4 + 0.1));
    slab.rotation.x = s * ang;
    g.add(slab);
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const batten = box(w + 0.72, 0.05, 0.09,
        mat('roofDark', '#6E3A2C'),
        0, rise * (1 - t) + 0.09, s * (d / 2 + 0.45) * t);
      batten.rotation.x = s * ang;
      g.add(batten);
    }
    // Gable triangle at each end.
    for (const e of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(-d / 2, 0); shape.lineTo(d / 2, 0);
      shape.lineTo(0, rise); shape.closePath();
      const tri = mesh(new THREE.ShapeGeometry(shape),
        mat('gable', '#E8DCC4'), e * (w / 2 - 0.01), 0, 0);
      tri.rotation.y = e * Math.PI / 2;
      tri.material = tri.material.clone();
      tri.material.side = THREE.DoubleSide;
      g.add(tri);
    }
  }
  const ridge = mesh(new THREE.CylinderGeometry(0.13, 0.13, w + 0.75, 8),
    mat('roofDark', '#6E3A2C'), 0, rise + 0.05, 0);
  ridge.rotation.z = Math.PI / 2;
  g.add(ridge);
  return g;
}

function house(place, opts = {}) {
  const w = opts.w || 5.2, d = opts.d || 4.6, h = opts.h || 3.1;
  const g = new THREE.Group();
  const pane = paneMat();
  g.add(box(w + 0.5, 0.55, d + 0.5, mat('stone', '#8A8074'), 0, 0.24, 0));
  g.add(box(w, h, d, mat('wall' + place.colour, place.colour), 0, h / 2 + 0.45, 0));
  const rf = roof(w, d, opts.rise || 1.9, opts.roofColour || COL.roof);
  rf.position.y = h + 0.45;
  g.add(rf);
  // Door on the road side (+z local), framed, with a step.
  const door = new THREE.Group();
  door.add(box(1.06, 2.06, 0.1, mat('cream', COL.cream), 0, 1.03, 0));
  door.add(box(0.88, 1.9, 0.12, mat('door', opts.doorColour || COL.teal), 0, 0.95, 0.02));
  door.add(mesh(new THREE.SphereGeometry(0.06, 8, 8),
    mat('ochre', COL.ochre), 0.3, 0.95, 0.12));
  door.position.set(opts.doorX || 0, 0.45, d / 2 + 0.03);
  g.add(door);
  g.add(box(1.5, 0.18, 0.8, mat('stone', '#8A8074'),
    opts.doorX || 0, 0.42, d / 2 + 0.45));
  // Windows: front pair, back pair, one each side. No blank walls.
  const wy = 2.15;
  for (const sx of [-1, 1]) {
    const wf = windowUnit(pane);
    wf.position.set(sx * w * 0.3, wy, d / 2 + 0.04);
    if (Math.abs(sx * w * 0.3 - (opts.doorX || 0)) > 0.9) g.add(wf);
    const wb = windowUnit(pane);
    wb.position.set(sx * w * 0.28, wy, -d / 2 - 0.04);
    wb.rotation.y = Math.PI;
    g.add(wb);
    const ws = windowUnit(pane, 0.62, 0.8);
    ws.position.set(sx * (w / 2 + 0.04), wy, 0);
    ws.rotation.y = sx * Math.PI / 2;
    g.add(ws);
  }
  if (opts.chimney !== false) {
    const ch = box(0.55, 1.5, 0.55, mat('brick', '#9A5A48'),
      w * 0.28, h + 1.55, 0);
    g.add(ch);
    g.add(box(0.7, 0.18, 0.7, mat('stone', '#8A8074'), w * 0.28, h + 2.32, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.4, 8),
      mat('brick', '#9A5A48'), w * 0.28, h + 2.55, 0));
  }
  placeGroup(g, place);
  colliders.push({ x: place.x, z: place.z, r: Math.max(w, d) * 0.56 });
  return g;
}

function placeGroup(g, place) {
  g.position.set(place.x, heightAt(place.x, place.z) - 0.08, place.z);
  const dirX = Math.cos(place.face), dirZ = Math.sin(place.face);
  g.rotation.y = Math.atan2(dirX, dirZ);
  S.scene.add(g);
}

function parcelStack(x, z, n, parent) {
  for (let i = 0; i < n; i++) {
    const s = 0.55 + (i % 3) * 0.14;
    const p = box(s, s * 0.72, s, mat('parcel', '#C9A876'),
      x + (i % 2) * 0.5, 0.3 + Math.floor(i / 2) * 0.48, z);
    p.rotation.y = i * 0.4;
    parent.add(p);
    parent.add(box(s + 0.02, 0.07, 0.12, mat('tape', COL.brick),
      p.position.x, p.position.y + s * 0.37, z));
  }
}

export function buildBuildings() {
  for (const h of HOUSES) house(h);

  // Depot: wider, canopy over the yard, parcels stacked ready.
  const depot = house(DEPOT, { w: 8.4, d: 5.6, h: 3.8, rise: 2.2,
    doorColour: COL.brick, doorX: -2.2 });
  const canopy = box(7.6, 0.14, 2.6, mat('roofDark', '#6E3A2C'), 0.6, 3.1, 4.0);
  canopy.rotation.x = 0.16;
  depot.add(canopy);
  for (const sx of [-3, 0.6, 4.2]) {
    depot.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.0, 8),
      mat('wood', COL.wood), sx, 1.5, 5.1));
  }
  const sign = box(3.4, 0.8, 0.12, mat('cream', COL.cream), 0.6, 4.35, 2.95);
  depot.add(sign);
  parcelStack(2.6, 3.6, 5, depot);
  parcelStack(-3.4, 3.4, 3, depot);

  // Post office with a red post box by the door.
  const post = house(POST_OFFICE, { doorColour: COL.brick });
  const postbox = mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.15, 12),
    mat('postRed', '#B03030'), 1.9, 1.0, 3.1);
  post.add(postbox);
  post.add(mesh(new THREE.SphereGeometry(0.34, 12, 8),
    mat('postRed', '#B03030'), 1.9, 1.58, 3.1));
  post.add(box(0.4, 0.07, 0.06, mat('ink', COL.ink), 1.9, 1.42, 3.44));

  // Church: nave, tower, swinging bell, rope by the door.
  const church = new THREE.Group();
  const pane = paneMat();
  church.add(box(5.6, 0.55, 9.6, mat('stone', '#8A8074'), 0, 0.24, 0));
  church.add(box(5.0, 3.6, 9.0, mat('churchWall', '#D8CDB4'), 0, 2.25, -0.6));
  const naveRoof = roof(9.0, 5.0, 2.4, '#5E6E7E');
  naveRoof.rotation.y = Math.PI / 2;
  naveRoof.position.set(0, 4.05, -0.6);
  church.add(naveRoof);
  for (const sx of [-1, 1]) {
    for (const zz of [-3.2, -0.6, 2.0]) {
      const w = windowUnit(pane, 0.66, 1.7);
      w.position.set(sx * 2.54, 2.5, zz);
      w.rotation.y = sx * Math.PI / 2;
      church.add(w);
    }
  }
  const tower = new THREE.Group();
  tower.position.set(0, 0, 4.6);
  tower.add(box(3.0, 7.6, 3.0, mat('churchWall', '#D8CDB4'), 0, 3.8, 0));
  tower.add(box(3.5, 0.4, 3.5, mat('stone', '#8A8074'), 0, 7.75, 0));
  const spire = mesh(new THREE.ConeGeometry(2.15, 3.0, 4),
    mat('spire', '#5E6E7E'), 0, 9.45, 0);
  spire.rotation.y = Math.PI / 4;
  tower.add(spire);
  // Belfry opening with the bell on a pivot.
  tower.add(box(1.5, 1.9, 0.2, mat('ink', COL.ink), 0, 6.55, 1.46));
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 7.35, 1.55);
  const bell = mesh(new THREE.CylinderGeometry(0.22, 0.52, 0.85, 12),
    mat('bellMetal', '#C9A84C', { metalness: 0.55, roughness: 0.4 }),
    0, -0.55, 0);
  bellPivot.add(bell);
  tower.add(bellPivot);
  dynamic.bell = bellPivot;
  // Door and rope.
  tower.add(box(1.15, 2.3, 0.12, mat('door', COL.wood), 0, 1.6, 1.53));
  const rope = mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6),
    mat('rope', '#A8906A'), 0.95, 1.9, 1.62);
  tower.add(rope);
  tower.add(mesh(new THREE.SphereGeometry(0.11, 8, 8),
    mat('wood', COL.wood), 0.95, 0.62, 1.62));
  church.add(tower);
  placeGroup(church, CHURCH);
  colliders.push({ x: CHURCH.x, z: CHURCH.z, r: 4.4 });

  buildLighthouse();
}

function buildLighthouse() {
  const g = new THREE.Group();
  const baseY = heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z);
  g.position.set(LIGHTHOUSE.x, baseY - 0.1, LIGHTHOUSE.z);
  g.add(mesh(new THREE.CylinderGeometry(2.5, 2.9, 0.7, 14),
    mat('stone', '#8A8074'), 0, 0.3, 0));
  // Striped tower: stacked bands, brick and cream.
  const bands = 5, bandH = 1.85;
  for (let i = 0; i < bands; i++) {
    const r0 = 1.75 - i * 0.13, r1 = 1.75 - (i + 1) * 0.13;
    g.add(mesh(new THREE.CylinderGeometry(r1, r0, bandH, 16),
      mat(i % 2 ? 'cream' : 'brickStripe', i % 2 ? COL.cream : COL.brick),
      0, 0.65 + bandH * (i + 0.5), 0));
  }
  const topY = 0.65 + bands * bandH;
  g.add(mesh(new THREE.CylinderGeometry(1.45, 1.45, 0.3, 16),
    mat('ink', COL.ink), 0, topY + 0.15, 0));
  const pane = paneMat();
  const lampRoom = mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.25, 10),
    pane, 0, topY + 0.95, 0);
  g.add(lampRoom);
  g.add(mesh(new THREE.ConeGeometry(1.35, 1.1, 12),
    mat('ink', COL.ink), 0, topY + 2.1, 0));
  g.add(box(0.85, 1.8, 0.14, mat('door', COL.teal), 0, 1.5, 1.78));
  // Rotating beam, visible after dark.
  const pivot = new THREE.Group();
  pivot.position.y = topY + 0.95;
  const beamMat = new THREE.MeshBasicMaterial({
    color: '#FFE9B0', transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, fog: false
  });
  for (const s of [-1, 1]) {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(3.4, 34, 18, 1, true), beamMat);
    cone.rotation.z = s * Math.PI / 2;
    cone.position.x = s * 17;
    pivot.add(cone);
  }
  g.add(pivot);
  dynamic.beam = beamMat;
  dynamic.beamPivot = pivot;
  S.scene.add(g);
  colliders.push({ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, r: 2.9 });

  // The keeper, waving by the path.
  const keeper = new THREE.Group();
  keeper.position.set(KEEPER.x, heightAt(KEEPER.x, KEEPER.z), KEEPER.z);
  keeper.rotation.y = Math.PI * 0.75;
  keeper.add(mesh(new THREE.CapsuleGeometry(0.3, 0.62, 4, 10),
    mat('keeperCoat', '#7A4A2E'), 0, 0.85, 0));
  keeper.add(mesh(new THREE.SphereGeometry(0.27, 14, 12),
    mat('skin', '#E8C39A'), 0, 1.62, 0));
  keeper.add(mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.1, 14),
    mat('keeperHat', '#33424E'), 0, 1.84, 0));
  keeper.add(mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.26, 14),
    mat('keeperHat', '#33424E'), 0, 1.98, 0));
  keeper.add(mesh(new THREE.SphereGeometry(0.16, 10, 8),
    mat('cream', COL.cream), 0, 1.42, 0.2)); // beard
  const arm = new THREE.Group();
  arm.position.set(0.34, 1.28, 0);
  arm.add(mesh(new THREE.CapsuleGeometry(0.09, 0.42, 3, 8),
    mat('keeperCoat', '#7A4A2E'), 0, 0.3, 0));
  arm.add(mesh(new THREE.SphereGeometry(0.11, 8, 8),
    mat('skin', '#E8C39A'), 0, 0.62, 0));
  arm.rotation.z = -2.5;
  keeper.add(arm);
  dynamic.keeperArm = arm;
  S.scene.add(keeper);
}

let bellSwing = 0;
export function ringBell() { bellSwing = 1; }

export function updateBuildings(dt, t, sky) {
  if (dynamic.bell) {
    bellSwing = Math.max(0, bellSwing - dt * 0.16);
    dynamic.bell.rotation.z =
      Math.sin(t * 4.4) * 0.55 * bellSwing +
      Math.sin(t * 0.7) * 0.03;
  }
  if (dynamic.keeperArm) {
    dynamic.keeperArm.rotation.z = -2.5 + Math.sin(t * 5) * 0.35;
  }
  if (dynamic.beamPivot) {
    dynamic.beamPivot.rotation.y = t * 0.45;
    dynamic.beam.opacity = sky.beamOpacity;
  }
  // Windows light with a slight stagger per building.
  litMats.forEach((m, i) => {
    const local = Math.max(0, Math.min(1, sky.windowGlow * 1.25 - i * 0.018));
    m.emissiveIntensity = local * 1.5;
  });
}
