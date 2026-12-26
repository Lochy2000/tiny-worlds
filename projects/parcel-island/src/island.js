// island.js: terrain, roads, sea, sky, clouds, trees, fences,
// lamps, ramps, harbour decks, knockable props, gulls, beacon
// and chevron. Heights all come from terrain.js so the mesh
// and the driving agree. Trees keep off roads, pads and secret
// spots. Lamps stand on verges, never in the road.
import * as THREE from 'three';
import { COL, RING_R, ROAD_W, SPURS, RAMPS, BOTTLE, GOLDEN,
  DEPOT, POST_OFFICE, CHURCH, HOUSES, LIGHTHOUSE } from './config.js';
import { heightAt, surfaceAt, isRoad, rng, QUAY, DOCK } from './terrain.js';
import { colliders } from './buildings.js';
import { S } from './state.js';

export const knockables = [];
export const lampHalos = [];
export const islandDyn = {
  beacon: null, beaconParcel: null, chevron: null,
  gulls: [], gullMode: 'circle', gullTimer: 0,
  bottle: null, golden: null, cloudShadows: []
};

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

function terrainColour(h, slope, jitter) {
  const c = new THREE.Color();
  const grass = new THREE.Color(COL.grass)
    .lerp(new THREE.Color(COL.grassB), jitter);
  const sand = new THREE.Color(COL.sand);
  const rock = new THREE.Color('#7A6F63');
  const seabed = new THREE.Color('#3E7E8C');
  if (h < 0.25) c.copy(sand).lerp(seabed, Math.min(1, (0.25 - h) / 2.4));
  else if (h < 0.85) c.copy(sand).lerp(grass, (h - 0.25) / 0.6);
  else c.copy(grass);
  if (slope > 0.55) c.lerp(rock, Math.min(1, (slope - 0.55) * 1.6));
  if (h > 7.5) c.lerp(new THREE.Color('#9AA08E'), Math.min(1, (h - 7.5) / 3));
  return c;
}

function buildTerrain() {
  const size = 190, seg = 150;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const rand = rng(481516);
  const jitter = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) jitter[i] = rand();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const slope = 1 - nor.getY(i);
    const c = terrainColour(pos.getY(i), slope * 2.2, jitter[i]);
    colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(
    { vertexColors: true, roughness: 1, flatShading: true }));
  ground.receiveShadow = true;
  S.scene.add(ground);
}

function ribbon(points, width, colour, lift = 0.07) {
  // Flat strip following the terrain through the given points.
  const verts = [], idx = [];
  points.forEach((p, i) => {
    const q = points[Math.min(points.length - 1, i + 1)];
    const o = points[Math.max(0, i - 1)];
    let dx = q.x - o.x, dz = q.z - o.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    for (const s of [-1, 1]) {
      const x = p.x - dz * width / 2 * s;
      const z = p.z + dx * width / 2 * s;
      verts.push(x, heightAt(x, z) + lift, z);
    }
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat('road' + colour, colour));
  m.receiveShadow = true;
  S.scene.add(m);
  return m;
}

function buildRoads() {
  const ring = [];
  for (let i = 0; i <= 96; i++) {
    const a = i / 96 * Math.PI * 2;
    ring.push({ x: Math.cos(a) * RING_R, z: Math.sin(a) * RING_R });
  }
  ribbon(ring, ROAD_W, '#8A7A68');
  // Pale centre dashes.
  for (let i = 0; i < 48; i += 2) {
    const a = i / 48 * Math.PI * 2;
    const x = Math.cos(a) * RING_R, z = Math.sin(a) * RING_R;
    const dash = box(0.28, 0.04, 1.7, mat('dash', '#EFE6D4'),
      x, heightAt(x, z) + 0.12, z);
    dash.rotation.y = -a;
    dash.castShadow = false;
    S.scene.add(dash);
  }
  for (const s of SPURS) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      pts.push({ x: s.x1 + (s.x2 - s.x1) * i / 12,
        z: s.z1 + (s.z2 - s.z1) * i / 12 });
    }
    ribbon(pts, 5.6, '#8A7A68');
  }
  // Depot yard: terrain-conforming disc, not a slab.
  const yard = [];
  for (let i = 0; i <= 24; i++) {
    const a = i / 24 * Math.PI * 2;
    yard.push({ x: DEPOT.doorX + Math.cos(a) * 5.5,
      z: DEPOT.doorZ + Math.sin(a) * 5.5 });
  }
  const yardGeo = new THREE.CircleGeometry(5.5, 24);
  yardGeo.rotateX(-Math.PI / 2);
  const yp = yardGeo.attributes.position;
  for (let i = 0; i < yp.count; i++) {
    const x = yp.getX(i) + DEPOT.doorX, z = yp.getZ(i) + DEPOT.doorZ;
    yp.setY(i, heightAt(x, z) + 0.06);
    yp.setX(i, x); yp.setZ(i, z);
  }
  yardGeo.computeVertexNormals();
  const yardMesh = new THREE.Mesh(yardGeo, mat('yard', '#9A8A74'));
  yardMesh.receiveShadow = true;
  S.scene.add(yardMesh);
}

function buildSeaAndSky() {
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(220, 48),
    new THREE.MeshStandardMaterial({
      color: '#2E7E96', roughness: 0.25, metalness: 0.1,
      transparent: true, opacity: 0.92
    }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.02;
  water.receiveShadow = true;
  S.scene.add(water);
  S.water = water;

  // Gradient sky dome, shader colours from sky.js state.
  S.skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#7FB2D9') },
      uHorizon: { value: new THREE.Color('#F2E3C2') },
      uSunDir: { value: new THREE.Vector3(0.5, 0.62, -0.4).normalize() },
      uDusk: { value: 0 }
    },
    vertexShader: `varying vec3 vDir;
      void main(){ vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vDir;
      uniform vec3 uZenith; uniform vec3 uHorizon;
      uniform vec3 uSunDir; uniform float uDusk;
      void main(){
        float h = clamp(vDir.y, -0.12, 1.0);
        vec3 c = mix(uHorizon, uZenith, pow(max(h,0.0), 0.62));
        float glow = pow(max(dot(normalize(vec3(vDir.x,0.0,vDir.z)),
          normalize(vec3(uSunDir.x,0.0,uSunDir.z))), 0.0), 3.0)
          * (1.0 - abs(vDir.y)) * uDusk;
        c += vec3(0.95, 0.45, 0.18) * glow * 0.55;
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 16), S.skyMat);
  S.scene.add(dome);

  // Stars, sun and moon discs.
  const starGeo = new THREE.BufferGeometry();
  const rand = rng(1234);
  const sp = [];
  for (let i = 0; i < 700; i++) {
    const a = rand() * Math.PI * 2, y = rand() * 0.95 + 0.05;
    const r = Math.sqrt(1 - y * y) * 300;
    sp.push(Math.cos(a) * r, y * 300, Math.sin(a) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  S.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: '#F3EFE6', size: 1.6, sizeAttenuation: false,
    transparent: true, opacity: 0, fog: false, depthWrite: false
  }));
  S.scene.add(S.stars);
  S.sunDisc = mesh(new THREE.CircleGeometry(13, 24),
    new THREE.MeshBasicMaterial({ color: '#FFF1D6', fog: false,
      transparent: true }), 150, 185, -120);
  S.sunDisc.castShadow = false;
  S.scene.add(S.sunDisc);
  S.moonDisc = mesh(new THREE.CircleGeometry(9, 24),
    new THREE.MeshBasicMaterial({ color: '#E8EDF5', fog: false,
      transparent: true, opacity: 0 }), -140, 170, 110);
  S.moonDisc.castShadow = false;
  S.scene.add(S.moonDisc);

  // Puffy clouds: clusters of flattened spheres, shaded below.
  const rand2 = rng(777);
  for (let i = 0; i < 11; i++) {
    const cloud = new THREE.Group();
    const puffs = 4 + Math.floor(rand2() * 3);
    for (let j = 0; j < puffs; j++) {
      const r = 2.6 + rand2() * 3.4;
      const top = mesh(new THREE.SphereGeometry(r, 12, 10),
        mat('cloudTop', '#FBF7EE'), (j - puffs / 2) * 3.1,
        rand2() * 1.2, (rand2() - 0.5) * 3.4);
      top.scale.y = 0.55;
      top.castShadow = false;
      const under = mesh(new THREE.SphereGeometry(r * 0.92, 12, 10),
        mat('cloudLow', '#B9C6CF'), top.position.x, -0.9, top.position.z);
      under.scale.y = 0.4;
      under.castShadow = false;
      cloud.add(top, under);
    }
    const a = rand2() * Math.PI * 2, rr = 30 + rand2() * 85;
    cloud.position.set(Math.cos(a) * rr, 34 + rand2() * 16, Math.sin(a) * rr);
    cloud.userData.speed = 0.55 + rand2() * 0.7;
    S.scene.add(cloud);
    S.clouds.push(cloud);
    // Soft blob shadow that drifts with the cloud.
    const blob = new THREE.Mesh(new THREE.CircleGeometry(9, 20),
      new THREE.MeshBasicMaterial({ color: '#1A2A1E', transparent: true,
        opacity: 0.13, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.14;
    S.scene.add(blob);
    islandDyn.cloudShadows.push(blob);
  }
}

function buildHarbour() {
  // Quay deck on posts, dock planks with gaps.
  const quay = box(QUAY.x2 - QUAY.x1, 0.5, QUAY.z2 - QUAY.z1,
    mat('quayStone', '#8A8074'),
    (QUAY.x1 + QUAY.x2) / 2, QUAY.h - 0.25, (QUAY.z1 + QUAY.z2) / 2);
  S.scene.add(quay);
  for (let z = DOCK.z1 + 0.6; z < DOCK.z2; z += 1.15) {
    S.scene.add(box(DOCK.x2 - DOCK.x1, 0.16, 0.95,
      mat('dockWood', '#7A5A3E'), 0, DOCK.h - 0.08, z));
  }
  for (const [x, z] of [[-2, 58], [2, 58], [-2, 63], [2, 63], [-2, 65.6], [2, 65.6],
    [-7.6, 56.6], [7.6, 56.6]]) {
    S.scene.add(mesh(new THREE.CylinderGeometry(0.17, 0.2, 2.6, 8),
      mat('wood', COL.wood), x, 0.5, z));
  }
  // Moored dinghy beside the dock.
  const boat = new THREE.Group();
  boat.position.set(5.6, 0.18, 61);
  boat.rotation.y = 0.25;
  const hull = mesh(new THREE.CylinderGeometry(1.05, 0.55, 3.6, 8),
    mat('hull', '#7A4A2E'), 0, 0.35, 0);
  hull.rotation.x = Math.PI / 2;
  hull.scale.set(1, 1, 0.62);
  boat.add(hull);
  boat.add(box(1.7, 0.12, 0.5, mat('dockWood', '#7A5A3E'), 0, 0.62, -0.6));
  boat.add(box(1.7, 0.12, 0.5, mat('dockWood', '#7A5A3E'), 0, 0.62, 0.7));
  const mast = mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8),
    mat('wood', COL.wood), 0, 2.2, 0.2);
  boat.add(mast);
  S.scene.add(boat);
  islandDyn.boat = boat;
  // Crates and barrels on the quay (knockable).
  addKnockable('crate', -5.5, 49);
  addKnockable('crate', -4.6, 49.4);
  addKnockable('barrel', 5.8, 48);
  addKnockable('barrel', 6.6, 49.2);
}

function addKnockable(kind, x, z) {
  const g = new THREE.Group();
  const y = surfaceAt(x, z).h;
  if (kind === 'crate') {
    g.add(box(0.95, 0.95, 0.95, mat('crate', '#A87E52'), 0, 0.48, 0));
    g.add(box(1.0, 0.14, 1.0, mat('wood', COL.wood), 0, 0.9, 0));
    g.add(box(1.0, 0.14, 1.0, mat('wood', COL.wood), 0, 0.1, 0));
  } else if (kind === 'barrel') {
    g.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 1.05, 12),
      mat('barrel', '#7A5A3E'), 0, 0.53, 0));
    for (const yy of [0.18, 0.88]) {
      const hoop = mesh(new THREE.TorusGeometry(0.47, 0.035, 6, 16),
        mat('ink', COL.ink), 0, yy, 0);
      hoop.rotation.x = Math.PI / 2;
      g.add(hoop);
    }
  } else { // cone
    g.add(box(0.62, 0.09, 0.62, mat('cone', '#D96A2E'), 0, 0.05, 0));
    g.add(mesh(new THREE.ConeGeometry(0.34, 0.85, 12),
      mat('cone', '#D96A2E'), 0, 0.5, 0));
    const band = mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.2, 12),
      mat('cream', COL.cream), 0, 0.52, 0);
    g.add(band);
  }
  g.position.set(x, y, z);
  S.scene.add(g);
  knockables.push({
    kind, group: g, x, z, y, vx: 0, vz: 0,
    tip: 0, tipDir: 1, down: false, home: { x, z }
  });
}

function buildProps() {
  // Cones round the ring: the full set for the secret.
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.26;
    addKnockable('cone', Math.cos(a) * (RING_R - 2.4),
      Math.sin(a) * (RING_R - 2.4));
  }
  addKnockable('crate', 14, -30);
  addKnockable('barrel', -18, 27);
  addKnockable('crate', 28, 18);

  // Ramps: wedge slab with skirts so they sit on slopes.
  for (const r of RAMPS) {
    const g = new THREE.Group();
    const y = heightAt(r.x, r.z);
    g.position.set(r.x, y, r.z);
    g.rotation.y = -r.heading;
    const slab = box(3.4, 0.22, 5.2, mat('ramp', '#9A6A44'), 0, 0.75, 0.4);
    slab.rotation.x = -0.30;
    g.add(slab);
    for (const sx of [-1, 1]) {
      const skirt = box(0.18, 1.7, 5.0, mat('wood', COL.wood),
        sx * 1.62, 0.1, 0.4);
      skirt.rotation.x = -0.12;
      g.add(skirt);
    }
    g.add(box(3.4, 0.5, 0.3, mat('brick', COL.brick), 0, 1.62, -2.05));
    S.scene.add(g);
  }

  // Lamps on verges, alternating sides, halos for night.
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.13;
    const rr = RING_R + (i % 2 ? 5.4 : -5.4);
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const y = heightAt(x, z);
    const lamp = new THREE.Group();
    lamp.position.set(x, y, z);
    lamp.add(mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.4, 8),
      mat('ink', COL.ink), 0, 1.7, 0));
    lamp.add(box(0.52, 0.1, 0.52, mat('ink', COL.ink), 0, 3.62, 0));
    const bulb = mesh(new THREE.SphereGeometry(0.21, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#FFF3D0',
        emissive: '#FFC978', emissiveIntensity: 0 }), 0, 3.38, 0);
    lamp.add(bulb);
    lampHalos.push(bulb.material);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      color: '#FFD9A0', transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.set(3.2, 3.2, 1);
    halo.position.y = 3.38;
    lamp.add(halo);
    lampHalos.push(halo.material);
    S.scene.add(lamp);
    colliders.push({ x, z, r: 0.35 });
  }

  // Fences along the inside of the ring, per-bay rails that
  // follow the slope, with gaps at the spurs and church.
  const rand = rng(99);
  for (let i = 0; i < 64; i++) {
    const a0 = i / 64 * Math.PI * 2, a1 = (i + 1) / 64 * Math.PI * 2;
    const mid = (a0 + a1) / 2;
    if (Math.abs(Math.sin(mid)) > 0.985 && Math.cos(mid) > -0.2) continue;
    if (rand() < 0.3) continue;
    const rr = RING_R - 5.6;
    const p0 = { x: Math.cos(a0) * rr, z: Math.sin(a0) * rr };
    const p1 = { x: Math.cos(a1) * rr, z: Math.sin(a1) * rr };
    const y0 = heightAt(p0.x, p0.z), y1 = heightAt(p1.x, p1.z);
    for (const p of [p0]) {
      S.scene.add(box(0.14, 1.05, 0.14, mat('wood', COL.wood),
        p.x, heightAt(p.x, p.z) + 0.5, p.z));
    }
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    for (const hy of [0.45, 0.85]) {
      const rail = box(0.08, 0.11, len, mat('fence', '#8A6A4A'),
        (p0.x + p1.x) / 2, (y0 + y1) / 2 + hy, (p0.z + p1.z) / 2);
      rail.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z);
      rail.rotation.x = Math.atan2(y0 - y1, len);
      S.scene.add(rail);
    }
    colliders.push({ x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2, r: 0.5 });
  }
}

function buildTrees() {
  const rand = rng(2026);
  const keepOut = [DEPOT, POST_OFFICE, CHURCH, ...HOUSES,
    LIGHTHOUSE, GOLDEN, BOTTLE];
  let placed = 0, guard = 0;
  while (placed < 110 && guard++ < 3000) {
    const a = rand() * Math.PI * 2;
    const rr = 8 + rand() * 46;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const h = heightAt(x, z);
    if (h < 0.7 || isRoad(x, z)) continue;
    if (x > -11 && x < 11 && z > 42) continue; // harbour
    if (keepOut.some(p => Math.hypot(x - p.x, z - p.z) < 8.5)) continue;
    const tree = new THREE.Group();
    const s = 0.8 + rand() * 0.7;
    tree.add(mesh(new THREE.CylinderGeometry(0.16, 0.26, 1.7, 7),
      mat('trunk', '#5E4630'), 0, 0.85, 0));
    const greens = ['#4A6B3F', '#5C7F4A', '#71915A', '#3E5E38'];
    const gm = mat('leaf' + Math.floor(rand() * 4),
      greens[Math.floor(rand() * 4)], { flatShading: true });
    if (rand() < 0.45) { // pine
      tree.add(mesh(new THREE.ConeGeometry(1.25, 2.6, 8), gm, 0, 2.7, 0));
      tree.add(mesh(new THREE.ConeGeometry(0.9, 2.0, 8), gm, 0, 3.9, 0));
    } else { // round tree, second crown
      const c1 = mesh(new THREE.IcosahedronGeometry(1.45, 0), gm, 0, 2.9, 0);
      const c2 = mesh(new THREE.IcosahedronGeometry(1.0, 0), gm,
        0.85, 3.7, 0.3);
      tree.add(c1, c2);
    }
    tree.position.set(x, h - 0.05, z);
    tree.scale.setScalar(s);
    tree.rotation.y = rand() * Math.PI * 2;
    S.scene.add(tree);
    placed++;
  }
  // Rocks on the shore and hills.
  for (let i = 0; i < 34; i++) {
    const a = rand() * Math.PI * 2, rr = 30 + rand() * 26;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const h = heightAt(x, z);
    if (h < -0.6 || isRoad(x, z)) continue;
    const rock = mesh(new THREE.IcosahedronGeometry(0.5 + rand() * 0.9, 0),
      mat('rock', '#7A6F63', { flatShading: true }), x, h + 0.15, z);
    rock.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    S.scene.add(rock);
  }
}

function buildMarkers() {
  // Beacon: grounded parcel in a ring, slim pillar of light.
  const beacon = new THREE.Group();
  const ring = mesh(new THREE.TorusGeometry(2.1, 0.09, 8, 36),
    mat('beaconRing', COL.ochre, { emissive: '#C98A1B',
      emissiveIntensity: 0.55 }), 0, 0.12, 0);
  ring.rotation.x = Math.PI / 2;
  beacon.add(ring);
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.85, 13, 14, 1, true),
    new THREE.MeshBasicMaterial({ color: '#FFD9A0', transparent: true,
      opacity: 0.20, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide }));
  pillar.position.y = 6.5;
  beacon.add(pillar);
  const parcel = new THREE.Group();
  parcel.add(box(0.95, 0.7, 0.95, mat('parcel', '#C9A876'), 0, 0, 0));
  parcel.add(box(0.98, 0.1, 0.2, mat('tape', COL.brick), 0, 0.36, 0));
  parcel.position.y = 0.55;
  beacon.add(parcel);
  S.scene.add(beacon);
  islandDyn.beacon = beacon;
  islandDyn.beaconParcel = parcel;

  // Flat chevron on the road ahead, pointing at the target.
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.15); shape.lineTo(0.85, -0.55);
  shape.lineTo(0.3, -0.55); shape.lineTo(0.3, -1.05);
  shape.lineTo(-0.3, -1.05); shape.lineTo(-0.3, -0.55);
  shape.lineTo(-0.85, -0.55); shape.closePath();
  const chev = new THREE.Mesh(new THREE.ShapeGeometry(shape),
    new THREE.MeshBasicMaterial({ color: '#C98A1B', transparent: true,
      opacity: 0.9, depthWrite: false }));
  chev.rotation.x = -Math.PI / 2;
  S.scene.add(chev);
  islandDyn.chevron = chev;

  // Message bottle on the beach.
  const bottle = new THREE.Group();
  const glass = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.75, 10),
    mat('bottle', '#3E7E6E', { transparent: true, opacity: 0.85 }), 0, 0.2, 0);
  glass.rotation.z = Math.PI / 2 - 0.15;
  bottle.add(glass);
  bottle.add(box(0.3, 0.1, 0.3, mat('cream', COL.cream), 0, 0.24, 0));
  bottle.position.set(BOTTLE.x, heightAt(BOTTLE.x, BOTTLE.z) + 0.1, BOTTLE.z);
  S.scene.add(bottle);
  islandDyn.bottle = bottle;

  // Golden parcel on the north-east hilltop.
  const golden = new THREE.Group();
  golden.add(box(1.0, 0.75, 1.0,
    mat('gold', '#E3B341', { metalness: 0.65, roughness: 0.3 }), 0, 0.4, 0));
  golden.add(box(1.04, 0.12, 0.22, mat('brick', COL.brick), 0, 0.8, 0));
  golden.position.set(GOLDEN.x, heightAt(GOLDEN.x, GOLDEN.z), GOLDEN.z);
  S.scene.add(golden);
  islandDyn.golden = golden;

  // Gulls over the harbour.
  for (let i = 0; i < 7; i++) {
    const gull = new THREE.Group();
    gull.add(mesh(new THREE.CapsuleGeometry(0.16, 0.42, 3, 8),
      mat('gull', '#F3EFE6'), 0, 0, 0));
    const wings = [];
    for (const s of [-1, 1]) {
      const wing = new THREE.Group();
      const w = box(0.95, 0.04, 0.34, mat('gullWing', '#D8DEE4'),
        s * 0.5, 0, 0);
      wing.add(w);
      gull.add(wing);
      wings.push(wing);
    }
    gull.userData = { wings, phase: i * 1.7, radius: 9 + i * 1.6,
      height: 9 + (i % 3) * 2.2, speed: 0.32 + i * 0.03 };
    S.scene.add(gull);
    islandDyn.gulls.push(gull);
  }
}

export function buildIsland() {
  buildTerrain();
  buildRoads();
  buildSeaAndSky();
  buildHarbour();
  buildProps();
  buildTrees();
  buildMarkers();
}

export function updateIsland(dt, t, sky) {
  for (const cloud of S.clouds) {
    cloud.position.x += cloud.userData.speed * dt;
    if (cloud.position.x > 130) cloud.position.x = -130;
  }
  S.clouds.forEach((cloud, i) => {
    const blob = islandDyn.cloudShadows[i];
    blob.position.x = cloud.position.x + 6;
    blob.position.z = cloud.position.z + 4;
    blob.position.y = Math.max(0.14,
      heightAt(blob.position.x, blob.position.z) + 0.14);
    blob.material.opacity = 0.13 * sky.day;
  });
  if (islandDyn.boat) {
    islandDyn.boat.position.y = 0.18 + Math.sin(t * 1.3) * 0.07;
    islandDyn.boat.rotation.z = Math.sin(t * 0.9) * 0.04;
  }
  if (islandDyn.beaconParcel) {
    islandDyn.beaconParcel.position.y = 0.55 + Math.sin(t * 2.4) * 0.09;
    islandDyn.beaconParcel.rotation.y = t * 0.9;
  }
  if (islandDyn.golden) islandDyn.golden.rotation.y = t * 0.7;
  // Gulls circle the harbour, scatter wide when the bell rings,
  // gather low when fed.
  islandDyn.gullTimer = Math.max(0, islandDyn.gullTimer - dt);
  if (islandDyn.gullTimer === 0) islandDyn.gullMode = 'circle';
  for (const gull of islandDyn.gulls) {
    const u = gull.userData;
    const scatter = islandDyn.gullMode === 'scatter' ? 2.1 : 1;
    const gather = islandDyn.gullMode === 'gather' ? 0.35 : 1;
    const a = t * u.speed + u.phase;
    const r = u.radius * scatter * gather;
    const cx = islandDyn.gullMode === 'gather' ? 0 : 2;
    const cz = islandDyn.gullMode === 'gather' ? 51 : 56;
    gull.position.set(cx + Math.cos(a) * r,
      (islandDyn.gullMode === 'gather' ? 3.2 : u.height) +
        Math.sin(t * 1.7 + u.phase) * 0.7,
      cz + Math.sin(a) * r);
    gull.rotation.y = -a;
    const flap = Math.sin(t * 9 + u.phase) * 0.65;
    u.wings[0].rotation.z = flap;
    u.wings[1].rotation.z = -flap;
  }
  // Lamp bulbs and halos follow the window glow curve.
  for (const m of lampHalos) {
    if ('emissiveIntensity' in m) m.emissiveIntensity = sky.windowGlow * 1.8;
    else m.opacity = sky.windowGlow * 0.4;
  }
  // Sky materials.
  const set = (u, c) => u.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
  set(S.skyMat.uniforms.uZenith.value, sky.zenith);
  set(S.skyMat.uniforms.uHorizon.value, sky.horizon);
  S.skyMat.uniforms.uDusk.value = sky.dusk;
  S.stars.material.opacity = sky.starOpacity;
  S.sunDisc.material.opacity = Math.max(0, Math.min(1, sky.day + sky.dusk));
  S.sunDisc.lookAt(S.camera.position);
  S.moonDisc.material.opacity = sky.night * 0.95;
  S.moonDisc.lookAt(S.camera.position);
  mat('cloudTop').color.setRGB(...sky.cloud, THREE.SRGBColorSpace);
  mat('cloudLow').color.setRGB(...sky.cloudLow, THREE.SRGBColorSpace);
}
