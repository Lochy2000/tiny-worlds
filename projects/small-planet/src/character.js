// character.js: the character model, animation and walking.
// Position is direction plus heading, derived every frame.
// Sailing movement lives in boat.js; this file hands over to it.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, COL, WALK_SPEED } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, randomDir } from './planet.js';
import { readInput, desiredDir, transportDesired, clearDesiredLock } from './input.js';
import { blip } from './audio.js';
import { applyCollision } from './collision.js';
import { sailStep } from './boat.js';

// The character is a direction (where on the sphere) plus a heading
// (a tangent vector). Position is derived, never stored, so gravity
// to the centre is automatic: up is always the direction itself.
export const char = {
  dir: new THREE.Vector3(0, 1, 0),
  heading: new THREE.Vector3(0, 0, -1),
  jumpH: 0, jumpV: 0, grounded: true,
  walkPhase: 0, squash: 0, idleTime: 0, group: null, body: null,
  legL: null, legR: null, armL: null, armR: null, head: null, scarfSegs: []
};

export function buildCharacter() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const coat = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.21, 0.34, 4, 10),
    new THREE.MeshStandardMaterial({ color: '#3E6B7E', roughness: 1 }));
  coat.position.y = 0.52; coat.castShadow = true; coat.receiveShadow = true;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.19, 16, 12),
    new THREE.MeshStandardMaterial({ color: '#E8C39A', roughness: 1 }));
  head.position.y = 0.98; head.castShadow = true; head.receiveShadow = true;
  const hat = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.34, 12),
    new THREE.MeshStandardMaterial({ color: COL.brick, flatShading: true, roughness: 1 }));
  hat.position.y = 1.2; hat.castShadow = true;
  // Face: eyes, cheeks, smile, hair under the hat.
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1A1714', roughness: 1 });
  for (const sx of [-0.07, 0.07]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), darkMat);
    eye.position.set(sx, 1.0, 0.175); body.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#D98A6B', roughness: 1 }));
    cheek.position.set(sx * 1.7, 0.93, 0.15); cheek.scale.z = 0.4; body.add(cheek);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.012, 6, 12, Math.PI), darkMat);
  smile.position.set(0, 0.945, 0.18); smile.rotation.z = Math.PI; body.add(smile);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10),
    new THREE.MeshStandardMaterial({ color: '#4A3421', roughness: 1 }));
  hair.position.set(0, 1.03, -0.035); hair.scale.set(1, 0.82, 1); body.add(hair);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 18),
    new THREE.MeshStandardMaterial({ color: '#6B4A2E', roughness: 1 }));
  belt.position.y = 0.42; belt.rotation.x = Math.PI / 2; body.add(belt);
  // Backpack: ochre pack, brick flap, cream bedroll on top, straps
  // over the shoulders. It sits clear of the scarf tail.
  const pack = new THREE.Group();
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.18),
    new THREE.MeshStandardMaterial({ color: '#C98A1B', flatShading: true, roughness: 1 }));
  packBody.castShadow = true;
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.2),
    new THREE.MeshStandardMaterial({ color: COL.brick, flatShading: true, roughness: 1 }));
  packFlap.position.y = 0.16;
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 10),
    new THREE.MeshStandardMaterial({ color: '#EFE6D4', roughness: 1 }));
  bedroll.rotation.z = Math.PI / 2; bedroll.position.y = 0.32; bedroll.castShadow = true;
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.05),
    new THREE.MeshStandardMaterial({ color: '#A63A2A', roughness: 1 }));
  pocket.position.set(0, -0.06, -0.11);
  pack.add(packBody, packFlap, bedroll, pocket);
  pack.position.set(0, 0.58, -0.27);
  body.add(pack);
  char.pack = pack;
  for (const sx of [-0.13, 0.13]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.03),
      new THREE.MeshStandardMaterial({ color: '#6B4A2E', roughness: 1 }));
    strap.position.set(sx, 0.62, 0.2); strap.rotation.x = 0.12;
    body.add(strap);
  }
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.15, 0.045, 8, 16),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  scarf.position.y = 0.84; scarf.rotation.x = Math.PI / 2;
  // Scarf tail: three segments chained behind the neck, waved in
  // the loop so it trails when walking and S.sailing.
  char.scarfSegs = [];
  let scarfParent = body, scarfY = 0.84, scarfZ = -0.14;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(scarfParent === body ? 0.13 : 0, scarfY, scarfZ);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.17),
      new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
    cloth.position.z = -0.085; cloth.castShadow = true;
    seg.add(cloth); scarfParent.add(seg);
    char.scarfSegs.push(seg);
    scarfParent = seg; scarfY = -0.02; scarfZ = -0.17;
  }
  // Arms with hands, pivoted at the shoulder.
  const armGeo = new THREE.CapsuleGeometry(0.06, 0.24, 3, 8);
  const armMat = new THREE.MeshStandardMaterial({ color: '#3E6B7E', roughness: 1 });
  const handMat = new THREE.MeshStandardMaterial({ color: '#E8C39A', roughness: 1 });
  function makeArm(sx) {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.24, 0.74, 0);
    const sleeve = new THREE.Mesh(armGeo, armMat);
    sleeve.position.y = -0.17; sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), handMat);
    hand.position.y = -0.36;
    arm.add(sleeve, hand); body.add(arm);
    return arm;
  }
  char.armL = makeArm(-1); char.armR = makeArm(1);
  const legGeo = new THREE.CapsuleGeometry(0.07, 0.2, 3, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: '#3A3630', roughness: 1 });
  const legL = new THREE.Mesh(legGeo, legMat);
  const legR = new THREE.Mesh(legGeo, legMat);
  legL.position.set(-0.1, 0.16, 0); legR.position.set(0.1, 0.16, 0);
  legL.castShadow = legR.castShadow = true;
  // Boots: small boxes at the feet, parented to each leg.
  for (const leg of [legL, legR]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.2),
      new THREE.MeshStandardMaterial({ color: '#4A3421', roughness: 1 }));
    boot.position.set(0, -0.15, 0.04); boot.castShadow = true;
    leg.add(boot);
  }
  body.add(coat, head, hat, scarf, legL, legR);
  g.add(body);
  char.group = g; char.body = body; char.legL = legL; char.legR = legR; char.head = head;
  S.scene.add(g);
}

export function resetCharacter(buildDock, seatPlaced) {
  clearDesiredLock();
  // Spawn on the day side, on gentle land, S.flag beside the character.
  let best = null, bestScore = -1;
  for (let i = 0; i < 500; i++) {
    const dir = randomDir();
    const h = heightAt(dir);
    if (h < 0.18 || h > 0.6 || slopeAt(dir) > 0.4) continue;
    const score = dir.dot(SUN_DIR);
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  char.dir.copy(best || new THREE.Vector3(0, 1, 0));
  char.heading.set(0, 0, -1)
    .addScaledVector(char.dir, char.dir.z).normalize();
  if (char.heading.lengthSq() < 0.1) char.heading.set(1, 0, 0);
  char.jumpH = 0; char.jumpV = 0; char.grounded = true;

  if (S.flag) { S.world.remove(S.flag); S.placed = S.placed.filter(p => p !== S.flag); }
  S.flag = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  pole.position.y = 0.55; pole.castShadow = true;
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.3, 0.02),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  cloth.position.set(0.27, 0.92, 0);
  S.flag.add(pole, cloth);
  const flagDir = char.dir.clone()
    .addScaledVector(char.heading, 0.09).normalize();
  S.flag.userData = { dir: flagDir, lift: 0, spin: 0 };
  S.placed.push(S.flag);
  S.world.add(S.flag);
  buildDock();
  seatPlaced();
}

export function moveCharacter(dt) {
  const { ix, iz, len } = readInput();
  if (len < 0.08) {
    clearDesiredLock();
    char.idleTime += dt;
    if (S.sailing) return sailStep(dt, null, 0);
    return false;
  }
  char.idleTime = 0;
  const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
  const desired = desiredDir(nix, niz, char.dir);
  if (S.sailing) return sailStep(dt, desired, Math.min(1, len));

  // One walk speed. There is no run modifier.
  const speed = WALK_SPEED * Math.min(1, len);
  const angle = (speed * dt) / R;
  const axis = char.dir.clone().cross(desired).normalize();
  const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  char.dir.applyQuaternion(q).normalize();
  char.heading.applyQuaternion(q);
  transportDesired(q);
  char.heading.addScaledVector(char.dir, -char.heading.dot(char.dir)).normalize();
  const target = desired.clone()
    .addScaledVector(char.dir, -desired.dot(char.dir)).normalize();
  char.heading.lerp(target, 1 - Math.exp(-dt * 10)).normalize();
  applyCollision();
  char.walkPhase += dt * speed * 3.4;
  return true;
}

export function updateJump(dt) {
  if (char.grounded) return;
  // Radial gravity: jump height is distance above ground along up.
  char.jumpV -= 7.5 * dt;
  char.jumpH += char.jumpV * dt;
  if (char.jumpH <= 0) {
    char.jumpH = 0; char.jumpV = 0; char.grounded = true;
    char.squash = 1;
    blip(180, 0.08, 0.03);
  }
}

export function placeCharacter(dt, moving) {
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  const seatLift = S.sailing ? 0.3 : 0;
  const pos = char.dir.clone().multiplyScalar(groundR + char.jumpH + seatLift);
  char.group.position.copy(pos);
  // Basis: Y is up (the direction), local +Z faces along heading.
  const y = char.dir.clone();
  const z = char.heading.clone();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  char.group.quaternion.setFromRotationMatrix(m);
  // Walk bob, leg and arm swing, landing squash. Sailing pose:
  // seated, legs bent forward, right hand back on the tiller.
  // Idle: look around, then sit down after about 9 seconds alone.
  const sitting = !S.sailing && !moving && char.idleTime > 9;
  const bob = moving && char.grounded && !S.sailing
    ? Math.abs(Math.sin(char.walkPhase)) * 0.07 : 0;
  char.squash = Math.max(0, char.squash - dt * 5);
  const sq = 1 - char.squash * 0.22;
  char.body.position.y = bob - (S.sailing ? 0.34 : sitting ? 0.3 : 0);
  char.body.scale.set(2 - sq > 1.12 ? 1.12 : 1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
  const swing = moving && !S.sailing ? Math.sin(char.walkPhase) * 0.7 : 0;
  char.legL.rotation.x = S.sailing || sitting ? -1.35 : swing;
  char.legR.rotation.x = S.sailing || sitting ? -1.35 : -swing;
  char.armL.rotation.x = S.sailing ? -0.5 : -swing * 0.8;
  char.armR.rotation.x = S.sailing ? 0.85 : swing * 0.8;
  const lookYaw = !moving && !S.sailing && !sitting
    ? Math.sin(performance.now() * 0.0006) * 0.55 : 0;
  char.head.rotation.y = lookYaw;
  // Scarf tail waves behind, stronger with speed.
  const t = performance.now() * 0.006;
  char.scarfSegs.forEach((seg, i) => {
    seg.rotation.x = -0.12 - (moving ? 0.22 : 0.04) + Math.sin(t + i * 1.1) * 0.09;
    seg.rotation.y = Math.sin(t * 0.8 + i) * 0.1;
  });
}
