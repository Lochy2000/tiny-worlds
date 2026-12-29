// character.js: the character model, animation and walking.
// Position is direction plus heading, derived every frame.
// Sailing movement lives in boat.js; this file hands over to it.
//
// The traveller model and poses live in shared/traveller3d.js
// (stage 2 redesign, 26 Dec 2026, extracted 28 Dec 2026, this
// piece migrated to the shared builder the same day). This
// file is the adapter: sphere movement, jump, placement, and
// handing the shared pose maths the state it needs.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, COL } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, randomDir } from './planet.js';
import { readInput, desiredDir, transportDesired, clearDesiredLock } from './input.js';
import { blip } from './audio.js';
import { applyCollision } from './collision.js';
import { sailStep } from './boat.js';
import { stepWalkVelocity, easeAmount, MOVE_AMT_RATE,
  TURN_LEAN_MAX, moveTuning, stickSpeedFraction }
  from './movement.js';
import { buildTraveller, poseTargets, blendPose, blendedAngles,
  applyTravellerPose } from '../../../shared/traveller3d.js';
import { SCALE } from '../../../shared/scale.js';
export { poseTargets, blendPose, blinkScale, poseAngles,
  blendedAngles } from '../../../shared/traveller3d.js';

// The character is a direction (where on the sphere) plus a heading
// (a tangent vector). Position is derived, never stored, so gravity
// to the centre is automatic: up is always the direction itself.
export const char = {
  dir: new THREE.Vector3(0, 1, 0),
  heading: new THREE.Vector3(0, 0, -1),
  jumpH: 0, jumpV: 0, grounded: true,
  walkPhase: 0, squash: 0, idleTime: 0, hatLag: 0,
  vel: new THREE.Vector3(), moveAmt: 0, turnSm: 0,
  group: null, body: null, torso: null, head: null, hat: null,
  armL: null, armR: null, elbowL: null, elbowR: null,
  legL: null, legR: null, kneeL: null, kneeR: null,
  eyes: [], scarfSegs: [], pack: null,
  pose: { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 }
};

let trav = null;

export function buildCharacter() {
  // Frozen split scale, 28 Dec 2026: 0.88, height 1.29.
  trav = buildTraveller(THREE, { scale: SCALE.travellerScale });
  char.group = trav.group;
  char.body = trav.body;
  char.torso = trav.torso;
  char.head = trav.head;
  char.hat = trav.hat;
  char.armL = trav.armL; char.armR = trav.armR;
  char.elbowL = trav.elbowL; char.elbowR = trav.elbowR;
  char.legL = trav.legL; char.legR = trav.legR;
  char.kneeL = trav.kneeL; char.kneeR = trav.kneeR;
  char.eyes = trav.eyes;
  char.scarfSegs = trav.scarfSegs;
  char.pack = trav.pack;
  char.pose = trav.pose;
  S.scene.add(trav.group);
}

export function resetCharacter(buildDock, seatPlaced) {
  clearDesiredLock();
  // Spawn on the day side, on gentle land, S.flag beside the character.
  // Best candidate always wins. A -1 floor rejected every
  // candidate on crowded seeds and spawned him at (0,1,0),
  // sometimes in deep water. Seed sweep, 28 Dec 2026.
  let best = null, bestScore = -Infinity;
  for (let i = 0; i < 500; i++) {
    const dir = randomDir();
    const h = heightAt(dir);
    if (h < 0.18 || h > 0.6 || slopeAt(dir) > 0.4) continue;
    // Spawn clear of grown canopies and houses, or the
    // phone frame opens inside a tree. Penalty, not a hard
    // reject, so a crowded seed still spawns somewhere.
    let minTree = 9, minHouse = 9;
    for (const entry of S.instanced) {
      for (const item of entry.items) {
        if (item.cleared || item.scale < 1.4) continue;
        minTree = Math.min(minTree, dir.angleTo(item.dir));
      }
    }
    for (const house of S.houses) {
      minHouse = Math.min(minHouse, dir.angleTo(house.dir));
    }
    const score = dir.dot(SUN_DIR)
      - Math.max(0, 0.50 - minTree) * 6
      - Math.max(0, 0.62 - minHouse) * 8;
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  char.dir.copy(best || new THREE.Vector3(0, 1, 0));
  char.heading.set(0, 0, -1)
    .addScaledVector(char.dir, char.dir.z).normalize();
  if (char.heading.lengthSq() < 0.1) char.heading.set(1, 0, 0);
  char.jumpH = 0; char.jumpV = 0; char.grounded = true;
  char.vel.set(0, 0, 0); char.moveAmt = 0; char.turnSm = 0;

  if (S.flag) { S.world.remove(S.flag); S.placed = S.placed.filter(p => p !== S.flag); }
  S.flag = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 1.55, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  pole.position.y = 0.78; pole.castShadow = true;
  const cloth = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.40, 0.02),
    new THREE.MeshStandardMaterial({ color: COL.brick, roughness: 1 }));
  cloth.position.set(0.37, 1.30, 0);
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
  const tuning = moveTuning();
  if (S.sailing) {
    char.vel.set(0, 0, 0);
    char.moveAmt = easeAmount(char.moveAmt, 0, MOVE_AMT_RATE, dt);
    if (len < tuning.deadzone) {
      clearDesiredLock();
      char.idleTime += dt;
      return sailStep(dt, null, 0);
    }
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    const desired = desiredDir(nix, niz, char.dir);
    return sailStep(dt, desired, stickSpeedFraction(len, tuning));
  }

  // Tangent velocity eased toward the input target. One walk
  // speed, no run modifier, but starting and stopping take a
  // moment instead of snapping. No input still moves while the
  // velocity eases out.
  let target = new THREE.Vector3();
  let desired = null;
  if (len >= tuning.deadzone) {
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    desired = desiredDir(nix, niz, char.dir);
    target = desired.clone().multiplyScalar(
      tuning.topSpeed * stickSpeedFraction(len, tuning));
  } else {
    clearDesiredLock();
  }
  // Keep velocity tangent where the character stands now.
  char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
  stepWalkVelocity(char.vel, target, dt, tuning);
  const speed = char.vel.length();
  char.moveAmt = easeAmount(char.moveAmt,
    Math.min(1, speed / tuning.topSpeed), MOVE_AMT_RATE, dt);
  if (speed < 0.02) {
    char.vel.set(0, 0, 0);
    char.turnSm = easeAmount(char.turnSm, 0, MOVE_AMT_RATE, dt);
    char.idleTime += dt;
    // Standing still inside a trunk or wall (spawn, step
    // ashore, a tree planted on him) still pushes him out.
    // Without this he only escaped once he walked, and the
    // first walk step started deep inside the geometry.
    applyCollision(char.dir.clone());
    return false;
  }
  const travel = char.vel.clone().normalize();
  const angle = (speed * dt) / R;
  const axis = char.dir.clone().cross(travel).normalize();
  // Swept substeps: no single step moves more than 0.06 units,
  // and collision sees the position before each substep, so
  // entry side is known and walls, fences and trunks cannot
  // be tunnelled at any frame rate or speed. At the fixed
  // physics step this is one substep; a long frame splits.
  const substeps = Math.min(12,
    Math.max(1, Math.ceil((speed * dt) / 0.06)));
  const q = new THREE.Quaternion()
    .setFromAxisAngle(axis, angle / substeps);
  for (let i = 0; i < substeps; i++) {
    const prevDir = char.dir.clone();
    char.dir.applyQuaternion(q).normalize();
    char.heading.applyQuaternion(q);
    char.vel.applyQuaternion(q);
    transportDesired(q);
    char.heading.addScaledVector(char.dir, -char.heading.dot(char.dir)).normalize();
    char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
    applyCollision(prevDir);
  }
  const face = (desired || travel).clone()
    .addScaledVector(char.dir, -(desired || travel).dot(char.dir)).normalize();
  // Lean into the turn: signed angle from heading to face,
  // smoothed and clamped, read by placeCharacter as body roll.
  const signed = Math.atan2(
    char.heading.clone().cross(face).dot(char.dir),
    char.heading.dot(face));
  const leanTarget = Math.max(-TURN_LEAN_MAX,
    Math.min(TURN_LEAN_MAX, signed * 0.35));
  char.turnSm = easeAmount(char.turnSm, leanTarget, MOVE_AMT_RATE, dt);
  char.heading.lerp(face, 1 - Math.exp(-dt * tuning.heading)).normalize();
  // Stride rate rises as he shrinks, so feet match ground.
  char.walkPhase += dt * speed * 3.4 / SCALE.travellerScale;
  return speed > 0.12;
}

export function updateJump(dt) {
  if (char.grounded) return;
  // Radial gravity: jump height is distance above ground along up.
  char.jumpV -= 7.5 * dt;
  char.jumpH += char.jumpV * dt;
  if (char.jumpH <= 0) {
    char.jumpH = 0; char.jumpV = 0; char.grounded = true;
    // Landing keeps walk velocity. Zeroing it here killed
    // momentum mid-slide, read as sticking to whatever he
    // landed next to, and left him standing inside a fence
    // line with no velocity to carry him out of it. The next
    // move step resolves any overlap with the side he came
    // from, and idle depenetration covers a dead stop.
    char.squash = 1;
    blip(180, 0.08, 0.03);
  }
}

export function placeCharacter(dt, moving) {
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  // Bench top in the grown dinghy, less the sail pose drop.
  const seatLift = S.sailing ? 0.30 : 0;
  const pos = char.dir.clone().multiplyScalar(groundR + char.jumpH + seatLift);
  char.group.position.copy(pos);
  // Basis: Y is up (the direction), local +Z faces along heading.
  const y = char.dir.clone();
  const z = char.heading.clone();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  z.crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  char.group.quaternion.setFromRotationMatrix(m);

  const sitting = !S.sailing && !moving && char.moveAmt < 0.08 && char.idleTime > 9;
  const target = poseTargets({
    moving: moving || char.moveAmt > 0.08, sailing: S.sailing, sitting, grounded: char.grounded
  });
  blendPose(char.pose, target, Math.max(dt, 0.0001));
  const t = performance.now() * 0.001;
  const a = blendedAngles(char.pose, char.walkPhase, t);

  // Landing squash is set on char by updateJump; hand it to
  // the shared pose applier, which decays it.
  trav.squash = Math.max(trav.squash, char.squash);
  char.squash = 0;
  applyTravellerPose(trav, a, {
    dt, t, phase: char.walkPhase, jumpV: char.jumpV,
    turn: char.turnSm
  });
  char.hatLag = trav.hatLag;
}
