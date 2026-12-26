// boat.js: boat model, dock, boarding, sailing and mooring.
// Boarding is a terrain-height threshold checked in main.js each frame.
import * as THREE from 'three';
import { R, SEA, COL, BOARD_H, SHORE_H, SAIL_MAX_SPEED } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, slerpDir, randomTangent } from './planet.js';
import { char } from './character.js';
import { caption, setHint, WALK_HINT, SAIL_HINT } from './ui.js';
import { transportDesired } from './input.js';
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
  const hullMat = new THREE.MeshStandardMaterial({
    color: '#9A6A3C', flatShading: true, roughness: 1 });
  const darkWood = new THREE.MeshStandardMaterial({
    color: '#6B4A2E', flatShading: true, roughness: 1 });
  // Hull: a stretched, flattened octahedron gives a pointed bow
  // and stern with a clean low-poly read. Deck board on top hides
  // the upper point, so it reads as a small open boat, not a blob.
  const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), hullMat);
  hull.scale.set(0.62, 0.42, 1.55);
  hull.position.y = 0.08; hull.castShadow = true; hull.receiveShadow = true;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 1.05),
    new THREE.MeshStandardMaterial({ color: '#C9A876', roughness: 1 }));
  deck.position.y = 0.24; deck.receiveShadow = true;
  // Gunwale rails along both sides, angled in at the ends.
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 1.15), darkWood);
    rail.position.set(sx * 0.26, 0.28, 0); rail.castShadow = true;
    g.add(rail);
  }
  const bench = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.2), darkWood);
  bench.position.set(0, 0.28, -0.32);
  const bowPost = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.34, 6), darkWood);
  bowPost.position.set(0, 0.34, 0.68); bowPost.rotation.x = -0.35;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.032, 1.2, 6), darkWood);
  mast.position.set(0, 0.82, 0.16); mast.castShadow = true;
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.66, 6), darkWood);
  boom.position.set(0, 0.42, -0.14); boom.rotation.x = Math.PI / 2;
  // Sail: cream triangle with a brick stripe, hung from the mast.
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 0); sailShape.lineTo(0, 0.98); sailShape.lineTo(0.58, 0.04);
  sailShape.closePath();
  const sail = new THREE.Mesh(new THREE.ShapeGeometry(sailShape),
    new THREE.MeshStandardMaterial({
      color: '#F3EFE6', roughness: 1, side: THREE.DoubleSide }));
  sail.position.set(0.015, 0.44, 0.16); sail.rotation.y = Math.PI / 2;
  sail.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.4),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  stripe.position.set(0, 0.62, -0.02); stripe.rotation.x = 0.12;
  const flagCloth = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.11, 0.26),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  flagCloth.position.set(0, 1.46, 0.04);
  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.44, 6), darkWood);
  tiller.position.set(0, 0.36, -0.58); tiller.rotation.x = 1.15;
  // Stern lantern: small caged lamp, not a glowing ball. The point
  // light is what makes the boat and character read at night.
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), lanternMat);
  lantern.position.set(0, 0.52, -0.66);
  const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.08, 8), darkWood);
  lanternCap.position.set(0, 0.62, -0.66);
  const lanternPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.3, 6), darkWood);
  lanternPost.position.set(0, 0.38, -0.66);
  const lanternLight = new THREE.PointLight('#FFC46B', 0, 4.5, 1.6);
  lanternLight.position.copy(lantern.position);
  g.add(hull, deck, bench, bowPost, mast, boom, sail, stripe,
    flagCloth, tiller, lantern, lanternCap, lanternPost, lanternLight);
  g.userData.lanternMat = lanternMat;
  g.userData.lanternLight = lanternLight;
  g.userData.sail = sail;
  g.userData.flag = flagCloth;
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
  setHint(WALK_HINT);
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
  // Heel into turns, eased so it does not snap frame to frame.
  const heelTarget = THREE.MathUtils.clamp(
    boat.vel.clone().cross(boat.heading).dot(boat.dir) * 0.06, -0.16, 0.16);
  boat.heel = (boat.heel || 0) +
    (heelTarget - (boat.heel || 0)) * (1 - Math.exp(-dt * 3.5));
  boat.group.rotateZ(boat.heel + Math.sin(time * 0.0017) * 0.03);
  boat.group.rotateX(Math.sin(time * 0.0023) * 0.025);
  // Sail and flag move with the wind and boat speed.
  const spd = boat.vel.length();
  if (boat.group.userData.sail) {
    boat.group.userData.sail.rotation.y =
      Math.PI / 2 + Math.sin(time * 0.0016) * (0.05 + spd * 0.03);
  }
  if (boat.group.userData.flag) {
    boat.group.userData.flag.rotation.y = Math.sin(time * 0.009) * 0.35;
  }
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
  setHint(WALK_HINT);
}

// Sailing: velocity is a tangent vector with drag, so the boat
// drifts and turns slower than the character walks. Heading
// follows velocity. Ground height decides stepping off.
export function sailStep(dt, desired, strength) {
  const maxSpeed = SAIL_MAX_SPEED;
  if (desired) {
    boat.vel.addScaledVector(desired, dt * 2.4 * strength);
  }
  boat.vel.multiplyScalar(Math.exp(-dt * 0.55));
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
    transportDesired(q);
    boat.heading.applyQuaternion(q);
    boat.heading.addScaledVector(boat.dir, -boat.heading.dot(boat.dir)).normalize();
    const target = travel.clone()
      .addScaledVector(boat.dir, -travel.dot(boat.dir)).normalize();
    boat.heading.lerp(target, 1 - Math.exp(-dt * 2.2)).normalize();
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
