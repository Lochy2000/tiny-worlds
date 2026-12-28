// scatter.js: instanced nature. Trees, rocks, tufts, flowers, bushes.
// Owns seating instances on the ground after Raise. No collision:
// nature is walk-through on purpose.
import * as THREE from 'three';
import { COL, SEA } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, groundPoint, randomDir, findLand, randomTangent, alignToNormal, UP_Y } from './planet.js';
import { varyColour, hexColour } from './atmosphere.js';
import { SCALE } from '../../../shared/scale.js';

// Instancing: hundreds of trees in two draw calls. Each instance
// matrix is position on the sphere, rotation from local up to the
// surface normal, random spin and scale. Items are kept so Raise
// can re-seat them on the new ground height.
export function scatter(geometry, material, count, accept, scaleRange, lift = 0, tint = null) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const items = [];
  let placedCount = 0, guard = 0;
  while (placedCount < count && guard++ < count * 40) {
    const dir = randomDir();
    const h = heightAt(dir);
    if (!accept(h, slopeAt(dir))) continue;
    items.push({
      dir, lift,
      scale: scaleRange[0] + S.rand() * (scaleRange[1] - scaleRange[0]),
      rot: S.rand() * Math.PI * 2
    });
    placedCount++;
  }
  mesh.count = placedCount;
  if (tint) {
    // Per-instance colour so a field of trees is not one stamp.
    // Material colour is white where tint is used; the instance
    // colour carries the base, varied per item.
    const base = Array.isArray(tint) ? tint : hexColour(tint);
    const c = new THREE.Color();
    items.forEach((item, i) => {
      const v = varyColour(base, S.rand);
      c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  const entry = { mesh, items };
  S.instanced.push(entry);
  seatInstanced(entry);
  return entry;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
      _qs = new THREE.Quaternion(), _s = new THREE.Vector3();
export function seatInstanced(entry) {
  entry.items.forEach((item, i) => {
    const p = groundPoint(item.dir, item.lift * item.scale);
    _q.setFromUnitVectors(UP_Y, item.dir);
    _qs.setFromAxisAngle(UP_Y, item.rot);
    _q.multiply(_qs);
    _s.setScalar(item.cleared ? 0 : item.scale);
    _m.compose(p, _q, _s);
    entry.mesh.setMatrixAt(i, _m);
  });
  entry.mesh.instanceMatrix.needsUpdate = true;
}

export function seatPlaced() {
  for (const obj of S.placed) {
    obj.position.copy(groundPoint(obj.userData.dir, obj.userData.lift || 0));
    alignToNormal(obj, obj.userData.dir);
    if (obj.userData.spin) obj.rotateY(obj.userData.spin);
  }
}

// Grown trees are 3.20 tall with wide canopies. Clear big
// scatter round houses so a canopy does not swallow a roof
// or the door. Cleared items seat at scale zero.
export function clearScatterAround(dirs, radius) {
  for (const entry of S.instanced) {
    let changed = false;
    for (const item of entry.items) {
      if (item.scale < 1.4 || item.cleared) continue;
      if (dirs.some(d => d.angleTo(item.dir) < radius)) {
        item.cleared = true;
        changed = true;
      }
    }
    if (changed) seatInstanced(entry);
  }
}

export function makeTree(scale = SCALE.treeHeight / 1.42) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  trunk.position.y = 0.25; trunk.castShadow = true;
  const top = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: COL.grassA, flatShading: true, roughness: 1 }));
  top.position.y = 0.85; top.castShadow = true;
  // Second, smaller crown offset to one side. One ball on a
  // stick reads as a lollipop; two reads as a tree.
  const crown2 = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: COL.grassB, flatShading: true, roughness: 1 }));
  crown2.position.set(0.20, 1.14, 0.10); crown2.castShadow = true;
  g.add(trunk, top, crown2);
  g.scale.setScalar(scale);
  return g;
}

export function makeFlower() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.3, 5),
    new THREE.MeshStandardMaterial({ color: COL.grassA, roughness: 1 }));
  stem.position.y = 0.15;
  const head = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({
      color: ['#A63A2A', '#C98A1B', '#F3EFE6'][Math.floor(S.rand() * 3)],
      flatShading: true, roughness: 1 }));
  head.position.y = 0.34; head.castShadow = true;
  g.add(stem, head);
  return g;
}

export function makeBareTree() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#5A4632', roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 0.8, 6), mat);
  trunk.position.y = 0.4; trunk.castShadow = true; g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.035, 0.55, 5), mat);
    branch.position.y = 0.85;
    branch.rotation.z = 0.7 + S.rand() * 0.4;
    branch.rotation.y = i * Math.PI / 2 + S.rand();
    branch.translateY(0.22); branch.castShadow = true; g.add(branch);
  }
  return g;
}

export function scatterNature() {
// Scatter. Accept rules keep trees off beaches and cliffs.
const trunkGeo = new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6);
trunkGeo.translate(0, 0.25, 0);
const topGeo = new THREE.IcosahedronGeometry(0.42, 0);
topGeo.translate(0, 0.85, 0);
const treeRule = (h, s) => h > 0.16 && h < 0.85 && s < 0.6;
// Trunks and canopies share one placement list so they line up.
const trees = scatter(trunkGeo,
  new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }),
  130, treeRule, [1.8, 2.7]); // about 3.20 tall
const canopies = new THREE.InstancedMesh(topGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  trees.items.length);
canopies.castShadow = true;
canopies.receiveShadow = true;
{
  const c = new THREE.Color();
  trees.items.forEach((item, i) => {
    const v = varyColour(hexColour('#4A6B3F'), S.rand);
    c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
    canopies.setColorAt(i, c);
  });
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
}
const canopyEntry = { mesh: canopies, items: trees.items };
S.instanced.push(canopyEntry);
seatInstanced(canopyEntry);
// Second crown, same placements, smaller and offset in the
// geometry so the instancing stays one extra draw call.
const crown2Geo = new THREE.IcosahedronGeometry(0.28, 0);
crown2Geo.translate(0.20, 1.14, 0.10);
const crowns2 = new THREE.InstancedMesh(crown2Geo,
  new THREE.MeshStandardMaterial({
    color: '#FFFFFF', flatShading: true, roughness: 1 }),
  trees.items.length);
crowns2.castShadow = true;
crowns2.receiveShadow = true;
{
  const c = new THREE.Color();
  trees.items.forEach((item, i) => {
    const v = varyColour(hexColour('#71915A'), S.rand);
    c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
    crowns2.setColorAt(i, c);
  });
  if (crowns2.instanceColor) crowns2.instanceColor.needsUpdate = true;
}
const crown2Entry = { mesh: crowns2, items: trees.items };
S.instanced.push(crown2Entry);
seatInstanced(crown2Entry);
S.world.add(trees.mesh, canopies, crowns2);

const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
rockGeo.translate(0, 0.1, 0);
S.world.add(scatter(rockGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  70, (h, s) => h > 0.05 && h < 1.15, [0.7, 2.0], 0, '#8A8178').mesh);

const tuftGeo = new THREE.ConeGeometry(0.09, 0.3, 5);
tuftGeo.translate(0, 0.15, 0);
S.world.add(scatter(tuftGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  320, (h, s) => h > 0.12 && h < 0.8 && s < 0.7, [0.9, 1.8], 0, '#71915A').mesh);

const flowerGeo = new THREE.IcosahedronGeometry(0.08, 0);
flowerGeo.translate(0, 0.22, 0);
S.world.add(scatter(flowerGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  90, (h, s) => h > 0.14 && h < 0.7 && s < 0.5, [1.0, 1.7], 0, '#C98A1B').mesh);

// Bushes and mossy rocks, S.instanced like the trees.
const bushGeo = new THREE.IcosahedronGeometry(0.3, 0);
bushGeo.translate(0, 0.2, 0); bushGeo.scale(1, 0.75, 1);
S.world.add(scatter(bushGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  80, (h, s) => h > 0.14 && h < 0.8 && s < 0.6, [0.9, 1.9], 0, '#55703F').mesh);
const mossGeo = new THREE.DodecahedronGeometry(0.24, 0);
mossGeo.translate(0, 0.1, 0);
S.world.add(scatter(mossGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  45, (h, s) => h > 0.1 && h < 1.0, [0.8, 1.9], 0, '#6E7A5E').mesh);
// Flower patches: clustered, not evenly spread.
for (let patch = 0; patch < 14; patch++) {
  const centre = findLand(0.16, 0.65, 0.45, 120);
  for (let i = 0; i < 7; i++) {
    const dir = centre.clone()
      .addScaledVector(randomTangent(centre), S.rand() * 0.05).normalize();
    if (heightAt(dir) < SEA + 0.05) continue;
    const f = makeFlower(); f.scale.setScalar(1.35);
    f.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
    S.placed.push(f); S.world.add(f);
  }
}
// Bare trees as individual groups; there are only a few.
for (let i = 0; i < 16; i++) {
  const dir = findLand(0.2, 0.95, 0.65, 160);
  const t = makeBareTree();
  t.scale.setScalar(2.0 + S.rand() * 0.8);
  t.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
  S.placed.push(t); S.world.add(t);
}

}
