// boat.js: boat model, dock, boarding, sailing and mooring.
// Boarding is a terrain-height threshold checked in main.js each frame.
import * as THREE from 'three';
import { R, SEA, COL, BOARD_H, SHORE_H, SAIL_MAX_SPEED } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, slerpDir, randomTangent } from './planet.js';
import { char } from './character.js';
import { caption, setHint, WALK_HINT, SAIL_HINT } from './ui.js';
import { blip } from './audio.js';

/* ---------- boat and dock ---------- */

// Boat state. The boat is a direction plus heading, same as the
// character. Boarding is a S.terrain-height threshold checked every
// frame in the loop: once the ground under the character is below
// BOARD_H, the boat is under them that same frame. No timer, no
// fade. That is what makes it feel instant.
export const boat = {
  group: null, dir: new THREE.Vector3(0, 1, 0),
  heading: new THREE.Vector3(0, 0, -1),
  vel: new THREE.Vector3(), pop: 0, lastDeepDir: null
};

export function buildBoat() {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#8A5A33', roughness: 1 });
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.16, 1.55, 8), hullMat);
  hull.rotation.x = Math.PI / 2; hull.scale.set(1, 1, 0.62);
  hull.position.y = 0.1; hull.castShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.045, 6, 14),
    new THREE.MeshStandardMaterial({ color: '#6B4A2E', roughness: 1 }));
  rim.rotation.x = Math.PI / 2; rim.scale.set(1, 2.2, 1); rim.position.y = 0.24;
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.22), hullMat);
  bench.position.set(0, 0.2, -0.35);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.25, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  mast.position.set(0, 0.8, 0.18); mast.castShadow = true;
  // Sail: a flat triangle, cream, slight belly via two segments.
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0); sailShape.lineTo(0, 1.05); sailShape.lineTo(0.62, 0.12);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
    new THREE.MeshStandardMaterial({
      color: '#F3EFE6', roughness: 1, side: THREE.DoubleSide }));
  sail.position.set(0.02, 0.32, 0.18); sail.rotation.y = Math.PI / 2;
  sail.castShadow = true;
  const flagCloth = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.14, 0.3),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  flagCloth.position.set(0, 1.45, 0.02);
  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  tiller.position.set(0, 0.34, -0.62); tiller.rotation.x = 1.1;
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), lanternMat);
  lantern.position.set(0, 0.48, -0.72);
  g.add(hull, rim, bench, mast, sail, flagCloth, tiller, lantern);
  g.userData.lanternMat = lanternMat;
  g.userData.sail = sail;
  boat.group = g;
  S.scene.add(g);
}

// Wake: a fading ribbon of flat quads dropped behind the boat.
export const wake = [];
export function dropWake() {
  const quad = new THREE.Mesh(new THREE.CircleGeometry(0.3, 10),
    new THREE.MeshBasicMaterial({
      color: '#F3EFE6', transparent: true, opacity: 0.4, depthWrite: false }));
  quad.geometry.rotateX(-Math.PI / 2);
  quad.position.copy(boat.dir).multiplyScalar(R + SEA + 0.05);
  alignToNormal(quad, boat.dir);
  S.scene.add(quad);
  wake.push({ quad, life: 1 });
  if (wake.length > 40) {
    const old = wake.shift();
    S.scene.remove(old.quad); old.quad.geometry.dispose(); old.quad.material.dispose();
  }
}

// Dock near spawn: planks from the shore into the water, boat tied
// up at the end. Search outward from spawn for the nearest water.
export function buildDock() {
  S.dockDir = null;
  let best = null, bestDist = 1e9;
  for (let i = 0; i < 4000; i++) {
    const dir = char.dir.clone()
      .addScaledVector(randomTangent(char.dir), S.rand() * 0.55).normalize();
    if (heightAt(dir) < -0.3 && char.dir.angleTo(dir) < bestDist) {
      bestDist = char.dir.angleTo(dir); best = dir;
    }
  }
  S.sailing = false;
  boat.vel.set(0, 0, 0);
  document.getElementById('hint').textContent =
    'WASD to walk. Space to jump. E to use a S.tool. Wade in to sail.';
  if (!best) { boat.dir.copy(char.dir); boat.group.visible = false; return; }
  boat.group.visible = true;
  S.dockDir = best;
  const shoreDir = slerpDir(char.dir, best, 0.72);
  const g = new THREE.Group();
  const plankMat = new THREE.MeshStandardMaterial({ color: '#8A5A33', roughness: 1 });
  for (let i = 0; i < 7; i++) {
    const dir = slerpDir(shoreDir, best, i / 6);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.34), plankMat);
    plank.position.copy(dir).multiplyScalar(R + SEA + 0.22);
    alignToNormal(plank, dir);
    plank.lookAt(best.clone().multiplyScalar(R + SEA + 0.22));
    plank.rotateX(Math.PI / 2);
    plank.castShadow = true;
    g.add(plank);
    if (i % 3 === 0) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6), plankMat);
      post.position.copy(dir).multiplyScalar(R + SEA - 0.05);
      alignToNormal(post, dir);
      g.add(post);
    }
  }
  S.world.add(g);
  boat.dir.copy(best);
  boat.heading.copy(best.clone().sub(char.dir)
    .addScaledVector(best, -best.clone().sub(char.dir).dot(best)).normalize());
  boat.lastDeepDir = best.clone();
  placeBoat(0, 0);
}

export function placeBoat(dt, time) {
  const bob = Math.sin(time * 0.0021) * 0.045;
  const popScale = boat.pop > 0 ? 1 - boat.pop * 0.35 : 1;
  boat.group.position.copy(boat.dir)
    .multiplyScalar(R + SEA + 0.03 + bob);
  const y = boat.dir.clone();
  const z = boat.heading.clone();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  boat.group.quaternion.setFromRotationMatrix(m);
  // Heel into turns, pitch with the bob.
  const heel = THREE.MathUtils.clamp(
    boat.vel.clone().cross(boat.heading).dot(boat.dir) * 0.06, -0.16, 0.16);
  boat.group.rotateZ(heel + Math.sin(time * 0.0017) * 0.03);
  boat.group.rotateX(Math.sin(time * 0.0023) * 0.025);
  boat.group.scale.setScalar(popScale);
  if (boat.pop > 0) boat.pop = Math.max(0, boat.pop - dt / 0.14);
}

export function boardBoat(captionText) {
  S.sailing = true;
  S.raiseHeld = false;
  boat.dir.copy(char.dir);
  boat.heading.copy(char.heading);
  // Keep wading momentum so boarding does not stop you dead.
  boat.vel.copy(char.heading).multiplyScalar(1.2);
  boat.pop = 1;
  boat.group.visible = true;
  boat.lastDeepDir = char.dir.clone();
  caption(captionText);
  blip(240, 0.16, 0.05, 'triangle');
  setHint(SAIL_HINT);
}

export function stepOff() {
  S.sailing = false;
  // Moor on the deeper side, never up on the beach.
  if (boat.lastDeepDir) boat.dir.copy(boat.lastDeepDir);
  boat.vel.set(0, 0, 0);
  char.dir.copy(boat.dir.clone()
    .addScaledVector(boat.heading, 0.055).normalize());
  char.heading.copy(boat.heading);
  caption('Shore. The boat stays here.');
  blip(200, 0.12, 0.04, 'triangle');
  document.getElementById('hint').textContent =
    'WASD to walk. Space to jump. E to use a S.tool. Wade in to sail.';
}

// Sailing: velocity is a tangent vector with drag, so the boat
// drifts and turns slower than the character walks. Heading
// follows velocity. Ground height decides stepping off.
export function sailStep(dt, desired, strength) {
  const maxSpeed = SAIL_MAX_SPEED;
  if (desired) {
    boat.vel.addScaledVector(desired, dt * 2.4 * strength);
  }
  boat.vel.multiplyScalar(Math.max(0, 1 - dt * 0.55));
  if (boat.vel.length() > maxSpeed) boat.vel.setLength(maxSpeed);
  // Keep velocity tangent to the sphere at the boat.
  boat.vel.addScaledVector(boat.dir, -boat.vel.dot(boat.dir));
  const speed = boat.vel.length();
  if (speed > 0.05) {
    const travel = boat.vel.clone().normalize();
    const angle = (speed * dt) / R;
    const axis = boat.dir.clone().cross(travel).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
    boat.dir.applyQuaternion(q).normalize();
    boat.vel.applyQuaternion(q);
    boat.heading.applyQuaternion(q);
    boat.heading.addScaledVector(boat.dir, -boat.heading.dot(boat.dir)).normalize();
    const target = travel.clone()
      .addScaledVector(boat.dir, -travel.dot(boat.dir)).normalize();
    boat.heading.lerp(target, Math.min(1, dt * 2.2)).normalize();
    S.wakeTimer -= dt;
    if (S.wakeTimer <= 0 && speed > 0.7) { dropWake(); S.wakeTimer = 0.16; }
  }
  char.dir.copy(boat.dir);
  char.heading.copy(boat.heading);
  const h = heightAt(boat.dir);
  if (h < -0.28) boat.lastDeepDir = boat.dir.clone();
  if (h > SHORE_H && speed > 0.25) stepOff();
  return speed > 0.12;
}
