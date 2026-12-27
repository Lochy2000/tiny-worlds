// settlement.js: built things. Houses, paths, fences, lamps, stones,
// islet and bottle. Registers house/fence colliders as it builds.
// Does not move the character; collision.js enforces the colliders.
import * as THREE from 'three';
import { R, SEA, COL } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, groundPoint, randomDir, findLand, randomTangent, alignToNormal, slerpDir } from './planet.js';

export function makeHouse(dir) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#EDE8DE', roughness: 1 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: COL.trunk, roughness: 1 });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: COL.stone, flatShading: true, roughness: 1 });
  // Stone foundation, slightly wider than the walls.
  const foundation = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.16, 0.9), stoneMat);
  foundation.position.y = 0.05;
  foundation.castShadow = true; foundation.receiveShadow = true;
  const walls = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.65, 0.8), wallMat);
  walls.position.y = 0.42; walls.castShadow = true;
  walls.receiveShadow = true;
  g.add(foundation, walls);
  // Layered tile roof: three shrinking pyramid tiers with a
  // ridge cap, so the roof reads as tiles, not one cone.
  const roofMat = new THREE.MeshStandardMaterial({
    color: COL.brick, flatShading: true, roughness: 1 });
  const tiers = [
    [0.86, 0.30, 0.86], [0.68, 0.28, 1.03], [0.48, 0.26, 1.19]
  ];
  for (const [r, h, y] of tiers) {
    const tier = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), roofMat);
    tier.position.y = y; tier.rotation.y = Math.PI / 4;
    tier.castShadow = true; tier.receiveShadow = true;
    g.add(tier);
  }
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.07, 0.12), trimMat);
  ridge.position.y = 1.34; ridge.castShadow = true;
  g.add(ridge);
  // Windows with frames and mullions, front and side. One shared
  // emissive material so planet.js lights them all at night.
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#3A3630', emissive: '#FFC46B', emissiveIntensity: 0 });
  function windowUnit(x, y, z, rotY) {
    const u = new THREE.Group();
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.27, 0.27, 0.035), trimMat);
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.21, 0.21, 0.045), windowMat);
    const mullV = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, 0.21, 0.05), trimMat);
    const mullH = new THREE.Mesh(
      new THREE.BoxGeometry(0.21, 0.025, 0.05), trimMat);
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.04, 0.08), stoneMat);
    sill.position.set(0, -0.16, 0.02);
    u.add(frame, glass, mullV, mullH, sill);
    u.position.set(x, y, z); u.rotation.y = rotY;
    return u;
  }
  g.add(windowUnit(0.20, 0.50, 0.405, 0));
  g.add(windowUnit(0.455, 0.50, -0.05, Math.PI / 2));
  // Door with frame, lintel, knob and stone step.
  const doorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.50, 0.04), trimMat);
  doorFrame.position.set(-0.20, 0.37, 0.405);
  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.21, 0.44, 0.05),
    new THREE.MeshStandardMaterial({ color: '#7A4A2E', roughness: 1 }));
  door.position.set(-0.20, 0.35, 0.41);
  const lintel = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.06, 0.09), stoneMat);
  lintel.position.set(-0.20, 0.65, 0.42);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.025, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#C98A1B', roughness: 0.5 }));
  knob.position.set(-0.13, 0.35, 0.45);
  const step = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.08, 0.24), stoneMat);
  step.position.set(-0.20, 0.04, 0.52); step.receiveShadow = true;
  g.add(doorFrame, door, lintel, knob, step);
  const flowerBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.10, 0.11), trimMat);
  flowerBox.position.set(0.20, 0.30, 0.46);
  const boxFlowers = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.12, 0),
    new THREE.MeshStandardMaterial({
      color: '#A63A2A', flatShading: true, roughness: 1 }));
  boxFlowers.position.set(0.20, 0.38, 0.46); boxFlowers.scale.y = 0.6;
  g.add(flowerBox, boxFlowers);
  // Chimney with a pot on top. Smoke starts above the pot.
  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.42, 0.16), stoneMat);
  chimney.position.set(0.28, 1.18, -0.15); chimney.castShadow = true;
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.07, 0.14, 8),
    new THREE.MeshStandardMaterial({
      color: COL.brick, flatShading: true, roughness: 1 }));
  pot.position.set(0.28, 1.45, -0.15); pot.castShadow = true;
  g.add(chimney, pot);
  // Smoke: a few soft spheres looping up the local Y axis.
  const smoke = [];
  const smokeMat = new THREE.MeshStandardMaterial({
    color: '#FBF7EE', transparent: true, opacity: 0.35, roughness: 1 });
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 0), smokeMat);
    puff.position.set(0.28, 1.58, -0.15);
    puff.userData.phase = i / 4;
    g.add(puff); smoke.push(puff);
  }
  g.userData = { dir, lift: -0.03, spin: S.rand() * Math.PI * 2 };
  S.houses.push({ windowMat, smoke, dir });
  // Houses block movement. Radius is an angle: house half-width
  // plus character radius, divided by planet radius.
  S.colliders.push({ dir: dir.clone(), radius: 0.068, kind: 'house' });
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
  let lastPost = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const dir = slerpDir(a, b, t);
    if (heightAt(dir) < SEA + 0.04) { fenceStart = null; lastPost = null; continue; }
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
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), fenceMat);
      post.position.copy(groundPoint(fenceDir, 0.19));
      alignToNormal(post, fenceDir); post.castShadow = true;
      S.world.add(post);
      const capTop = new THREE.Mesh(
        new THREE.ConeGeometry(0.065, 0.08, 4), fenceMat);
      capTop.position.copy(groundPoint(fenceDir, 0.42));
      alignToNormal(capTop, fenceDir); capTop.rotateY(Math.PI / 4);
      capTop.castShadow = true;
      S.world.add(capTop);
      // Two rails to the previous post, following the ground.
      if (lastPost && lastPost.dir.angleTo(fenceDir) < 0.09) {
        for (const lift of [0.30, 0.16]) {
          const a = groundPoint(lastPost.dir, lift);
          const b = groundPoint(fenceDir, lift);
          const len = a.distanceTo(b);
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.035, 0.05, len), fenceMat);
          rail.position.copy(a).lerp(b, 0.5);
          alignToNormal(rail, fenceDir);
          rail.lookAt(b); rail.rotateX(Math.PI / 2);
          rail.castShadow = true;
          S.world.add(rail);
        }
      }
      lastPost = { dir: fenceDir.clone() };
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
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.62, 6), fenceMat);
        pole.position.y = 0.31; pole.castShadow = true;
        const lampBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.11, 0.08, 8), fenceMat);
        lampBase.position.y = 0.04;
        const bulbMat = new THREE.MeshStandardMaterial({
          color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), bulbMat);
        bulb.position.y = 0.70;
        const haloMat = new THREE.MeshBasicMaterial({
          color: '#FFC46B', transparent: true, opacity: 0,
          depthWrite: false });
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 10), haloMat);
        halo.position.y = 0.70;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.13, 8), fenceMat);
        cap.position.y = 0.85; cap.castShadow = true;
        const tray = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.09, 0.035, 8), fenceMat);
        tray.position.y = 0.58;
        g.add(pole, lampBase, bulb, halo, cap, tray);
        // Cage bars round the bulb.
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + 0.4;
          const barMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.008, 0.008, 0.22, 5), fenceMat);
          barMesh.position.set(Math.cos(a) * 0.105, 0.70, Math.sin(a) * 0.105);
          g.add(barMesh);
        }
        g.userData = { dir: lampDir, lift: 0, spin: 0 };
        S.placed.push(g); S.world.add(g);
        S.lamps.push({ bulbMat, haloMat, dir: lampDir });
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
// Kind matters: the boat collides with the islet, not houses.
S.colliders.push({ dir: isletDir.clone(), radius: 0.055, kind: 'islet' });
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
  S.stones.push({ group: g, gem, dir, taken: false, islet: stoneIndex === 4 });
  S.world.add(g);
});

}
