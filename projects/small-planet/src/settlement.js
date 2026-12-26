// settlement.js: built things. Houses, paths, fences, lamps, stones,
// islet and bottle. Registers house/fence colliders as it builds.
// Does not move the character; collision.js enforces the colliders.
import * as THREE from 'three';
import { R, SEA, COL } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, groundPoint, randomDir, findLand, randomTangent, alignToNormal, slerpDir } from './planet.js';

export function makeHouse(dir) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.65, 0.8),
    new THREE.MeshStandardMaterial({ color: '#EDE8DE', roughness: 1 }));
  walls.position.y = 0.33; walls.castShadow = true; walls.receiveShadow = true;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(0.78, 0.5, 4),
    new THREE.MeshStandardMaterial({ color: COL.brick, flatShading: true, roughness: 1 }));
  roof.position.y = 0.9; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
  roof.receiveShadow = true;
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#3A3630', emissive: '#FFC46B', emissiveIntensity: 0 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.03), windowMat);
  win.position.set(0.18, 0.38, 0.41);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.4, 0.03),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  door.position.set(-0.2, 0.2, 0.41);
  const step = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.07, 0.2),
    new THREE.MeshStandardMaterial({ color: COL.stone, roughness: 1 }));
  step.position.set(-0.2, 0.035, 0.5);
  const flowerBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.3, 0.09, 0.1),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  flowerBox.position.set(0.18, 0.24, 0.46);
  const boxFlowers = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({ color: '#A63A2A', flatShading: true, roughness: 1 }));
  boxFlowers.position.set(0.18, 0.32, 0.46); boxFlowers.scale.y = 0.6;
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.35, 0.14),
    new THREE.MeshStandardMaterial({ color: COL.stone, roughness: 1 }));
  chimney.position.set(0.28, 1.05, -0.15);
  g.add(walls, roof, win, door, chimney, step, flowerBox, boxFlowers);
  // Smoke: a few soft spheres looping up the local Y axis.
  const smoke = [];
  const smokeMat = new THREE.MeshStandardMaterial({
    color: '#FBF7EE', transparent: true, opacity: 0.35, roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), smokeMat);
    puff.position.set(0.28, 1.3, -0.15);
    puff.userData.phase = i / 4;
    g.add(puff); smoke.push(puff);
  }
  g.userData = { dir, lift: -0.03, spin: S.rand() * Math.PI * 2 };
  S.houses.push({ windowMat, smoke, dir });
  // Houses block movement. Radius is an angle: house half-width
  // plus character radius, divided by planet radius.
  S.colliders.push({ dir: dir.clone(), radius: 0.068 });
  S.placed.push(g);
  return g;
}

// Dirt path, fence and S.lamps between two S.houses. The path is a row
// of flat discs following the great circle; the fence runs offset
// to one side and registers a collision segment.
export function buildPath(a, b) {
  const dist = a.angleTo(b);
  const steps = Math.max(6, Math.floor(dist / 0.045));
  const pathMat = new THREE.MeshStandardMaterial({ color: '#C9B08A', roughness: 1 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 });
  let fenceStart = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const dir = slerpDir(a, b, t);
    if (heightAt(dir) < SEA + 0.04) { fenceStart = null; continue; }
    if (i > 1 && i < steps - 1) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), pathMat);
      disc.position.copy(groundPoint(dir, 0.025));
      alignToNormal(disc, dir); disc.rotateX(-Math.PI / 2);
      S.world.add(disc);
    }
    // Fence offset to the left of travel, in stretches.
    const travel = slerpDir(a, b, Math.min(1, t + 0.02)).sub(dir).normalize();
    const side = dir.clone().cross(travel).normalize();
    const fenceDir = dir.clone().addScaledVector(side, 0.045).normalize();
    if (i % 2 === 0 && heightAt(fenceDir) > SEA + 0.04) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.05), fenceMat);
      post.position.copy(groundPoint(fenceDir, 0.17));
      alignToNormal(post, fenceDir); post.castShadow = true;
      S.world.add(post);
      if (!fenceStart) fenceStart = fenceDir.clone();
      if (i % 6 === 0 && i > 0) {
        S.fenceSegs.push({ a: fenceStart, b: fenceDir.clone() });
        fenceStart = fenceDir.clone();
      }
    }
    if (i % 9 === 4) {
      const lampDir = dir.clone().addScaledVector(side, -0.04).normalize();
      if (heightAt(lampDir) > SEA + 0.04) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.62, 6), fenceMat);
        pole.position.y = 0.31; pole.castShadow = true;
        const bulbMat = new THREE.MeshStandardMaterial({
          color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), bulbMat);
        bulb.position.y = 0.68;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.12, 8), fenceMat);
        cap.position.y = 0.8;
        g.add(pole, bulb, cap);
        g.userData = { dir: lampDir, lift: 0, spin: 0 };
        S.placed.push(g); S.world.add(g);
        S.lamps.push({ bulbMat, dir: lampDir });
      }
    }
  }
  if (fenceStart) S.fenceSegs.push({ a: fenceStart, b: b.clone() });
}

export function buildSettlement() {
// Houses cluster into a small village so paths make sense.
const village = findLand(0.22, 0.55, 0.32);
const houseDirs = [village];
for (let i = 0; i < 2; i++) {
  let dir = village, guard2 = 0;
  while (guard2++ < 600) {
    const cand = village.clone()
      .addScaledVector(randomTangent(village), 0.3 + S.rand() * 0.35).normalize();
    const h = heightAt(cand);
    if (h > 0.2 && h < 0.6 && slopeAt(cand) < 0.35 &&
        houseDirs.every(d => d.angleTo(cand) > 0.24)) { dir = cand; break; }
  }
  houseDirs.push(dir);
}
for (const dir of houseDirs) S.world.add(makeHouse(dir));
buildPath(houseDirs[0], houseDirs[1]);
buildPath(houseDirs[1], houseDirs[2]);
buildPath(houseDirs[2], houseDirs[0]);

// Five standing S.stones, spread out by rejecting near neighbours.
const stoneDirs = [];
let guard = 0;
while (stoneDirs.length < 4 && guard++ < 2000) {
  const dir = findLand(0.15, 0.9, 0.7, 60);
  if (stoneDirs.every(d => d.angleTo(dir) > 0.85)) stoneDirs.push(dir);
}
// Fifth stone sits on a rock-stack islet out at sea. You sail to it.
let isletDir = null;
for (let i = 0; i < 3000 && !isletDir; i++) {
  const dir = randomDir();
  if (heightAt(dir) < -0.55) isletDir = dir;
}
if (!isletDir) isletDir = findLand(0.15, 0.9, 0.7, 60);
stoneDirs.push(isletDir);
const islet = new THREE.Group();
const rockMat = new THREE.MeshStandardMaterial({
  color: COL.stone, flatShading: true, roughness: 1 });
[[0.75, -0.25], [0.52, 0.12], [0.34, 0.42]].forEach(([r, y]) => {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
  rock.position.y = y; rock.castShadow = true; islet.add(rock);
});
islet.userData = { dir: isletDir, lift: -heightAt(isletDir) - 0.55, spin: 0 };
S.placed.push(islet); S.world.add(islet);
S.colliders.push({ dir: isletDir.clone(), radius: 0.055 });
// Message S.bottle drifting near the islet.
S.bottle = new THREE.Group();
const glass = new THREE.Mesh(
  new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8),
  new THREE.MeshStandardMaterial({ color: '#3E7A5E', roughness: 0.3 }));
glass.rotation.z = Math.PI / 2.4;
const note = new THREE.Mesh(
  new THREE.CylinderGeometry(0.04, 0.04, 0.18, 6),
  new THREE.MeshStandardMaterial({ color: '#F3EFE6', roughness: 1 }));
note.rotation.z = Math.PI / 2.4;
S.bottle.add(glass, note);
S.bottle.userData = {
  dir: isletDir.clone().addScaledVector(randomTangent(isletDir), 0.16).normalize(),
  taken: false, phase: S.rand() * 9
};
S.world.add(S.bottle);
stoneDirs.forEach((dir, stoneIndex) => {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.38, 0.18, 7),
    new THREE.MeshStandardMaterial({ color: COL.stone, flatShading: true, roughness: 1 }));
  plinth.position.y = 0.09; plinth.castShadow = true;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({
      color: '#E8B54D', emissive: '#C98A1B', emissiveIntensity: 0.55,
      flatShading: true, roughness: 0.4 }));
  gem.position.y = 0.62; gem.castShadow = true;
  g.add(plinth, gem);
  const lift = stoneIndex === 4 ? -heightAt(dir) - 0.02 : 0;
  g.userData = { dir, lift, spin: S.rand() * Math.PI * 2 };
  S.placed.push(g);
  S.stones.push({ group: g, gem, dir, taken: false });
  S.world.add(g);
});

}
