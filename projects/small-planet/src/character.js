// character.js: the character model, animation and walking.
// Position is direction plus heading, derived every frame.
// Sailing movement lives in boat.js; this file hands over to it.
//
// Redesign stage 2 (26 Dec 2026): the traveller rebuilt with a
// bigger head, tapered lathed coat, jointed arms and legs, a
// soft backpack and a scarf that trails clear of it. Poses are
// blended weights (walk, idle, sit, sail, jump) eased every
// frame, so no pose ever snaps on.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, COL, WALK_SPEED } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, randomDir } from './planet.js';
import { readInput, desiredDir, transportDesired, clearDesiredLock } from './input.js';
import { blip } from './audio.js';
import { applyCollision } from './collision.js';
import { sailStep } from './boat.js';
import { stepWalkVelocity, easeAmount, HEADING_RATE, MOVE_AMT_RATE,
  TURN_LEAN_MAX } from './movement.js';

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

const MAT = {};
function mat(name, colour, opts = {}) {
  if (!MAT[name]) {
    MAT[name] = new THREE.MeshStandardMaterial(
      { color: colour, roughness: 1, ...opts });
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

export function buildCharacter() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const coatMat = mat('coat', '#3E6B7E');
  const skinMat = mat('skin', '#E8C39A');
  const darkMat = mat('dark', '#1A1714');
  const brownMat = mat('brown', '#6B4A2E');
  const brickMat = mat('brick', COL.brick);
  const ochreMat = mat('ochre', '#C98A1B');
  const creamMat = mat('cream', '#EFE6D4');

  /* ----- legs: hip, knee, shin, toed boot ----- */
  function makeLeg(sx) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.11, 0.46, 0);
    const thigh = mesh(new THREE.CapsuleGeometry(0.075, 0.13, 3, 10),
      mat('trousers', '#4A4238'), 0, -0.11, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.21;
    const shin = mesh(new THREE.CapsuleGeometry(0.062, 0.12, 3, 10),
      mat('trousers', '#4A4238'), 0, -0.1, 0);
    const boot = new THREE.Group();
    boot.position.y = -0.2;
    const bootBody = mesh(new THREE.CapsuleGeometry(0.062, 0.1, 3, 10),
      mat('boot', '#4A3421'), 0, -0.015, 0.035);
    bootBody.rotation.x = Math.PI / 2;
    bootBody.scale.set(1, 1, 0.78);
    const toe = mesh(new THREE.SphereGeometry(0.062, 10, 8),
      mat('boot', '#4A3421'), 0, -0.025, 0.13);
    toe.scale.set(1, 0.72, 1);
    const sole = mesh(new THREE.BoxGeometry(0.125, 0.03, 0.24),
      darkMat, 0, -0.055, 0.045);
    boot.add(bootBody, toe, sole);
    knee.add(shin, boot);
    hip.add(thigh, knee);
    body.add(hip);
    return { hip, knee };
  }
  const legL = makeLeg(-1), legR = makeLeg(1);
  char.legL = legL.hip; char.kneeL = legL.knee;
  char.legR = legR.hip; char.kneeR = legR.knee;

  /* ----- torso: tapered lathed coat ----- */
  const torso = new THREE.Group();
  torso.position.y = 0.45;
  body.add(torso);
  char.torso = torso;
  // Lathe profile, hem to neck. Radius against height, so the
  // coat flares at the hem, pinches at the waist and rounds
  // over the shoulders instead of reading as a cylinder.
  const profile = [
    [0.02, -0.13], [0.24, -0.12], [0.27, -0.06], [0.235, 0.04],
    [0.205, 0.13], [0.215, 0.24], [0.235, 0.32], [0.2, 0.4],
    [0.13, 0.45], [0.085, 0.47]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const coat = mesh(new THREE.LatheGeometry(profile, 20), coatMat);
  coat.scale.z = 0.88;
  torso.add(coat);
  // Placket down the front, with buttons.
  const placket = mesh(new THREE.BoxGeometry(0.045, 0.42, 0.02),
    mat('coatDark', '#33586A'), 0, 0.16, 0.2);
  placket.rotation.x = 0.06;
  torso.add(placket);
  for (let i = 0; i < 3; i++) {
    torso.add(mesh(new THREE.SphereGeometry(0.018, 8, 8),
      ochreMat, 0, 0.3 - i * 0.13, 0.215 - i * 0.008));
  }
  // Belt and buckle.
  const belt = mesh(new THREE.TorusGeometry(0.21, 0.033, 8, 22),
    brownMat, 0, 0.11, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.88, 1);
  torso.add(belt);
  torso.add(mesh(new THREE.BoxGeometry(0.07, 0.05, 0.025),
    ochreMat, 0, 0.11, 0.2));
  // Coat pockets at the hips, angled.
  for (const sx of [-1, 1]) {
    const pocket = mesh(new THREE.CapsuleGeometry(0.055, 0.07, 3, 8),
      mat('coatDark', '#33586A'), sx * 0.17, -0.02, 0.15);
    pocket.rotation.z = sx * 0.25;
    pocket.scale.z = 0.45;
    torso.add(pocket);
  }

  /* ----- backpack: soft pack, straps, bedroll, canteen ----- */
  const pack = new THREE.Group();
  pack.position.set(0, 0.18, -0.26);
  const packBody = mesh(new THREE.SphereGeometry(0.24, 16, 12), ochreMat);
  packBody.scale.set(0.78, 1.02, 0.5);
  const flap = mesh(new THREE.SphereGeometry(0.2, 14, 10), brickMat,
    0, 0.15, -0.03);
  flap.scale.set(0.85, 0.55, 0.55);
  const packPocket = mesh(new THREE.CapsuleGeometry(0.085, 0.09, 3, 10),
    brickMat, 0, -0.08, -0.12);
  packPocket.scale.z = 0.45;
  pack.add(packBody, flap, packPocket);
  // Buckles where the flap straps meet the pocket.
  for (const sx of [-0.09, 0.09]) {
    pack.add(mesh(new THREE.BoxGeometry(0.045, 0.16, 0.02),
      brownMat, sx, 0.02, -0.135));
    pack.add(mesh(new THREE.BoxGeometry(0.055, 0.04, 0.025),
      creamMat, sx, -0.04, -0.14));
  }
  // Bedroll on top, spiral ends: three shrinking rings a side.
  const bedroll = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.38, 12),
    creamMat, 0, 0.3, 0);
  bedroll.rotation.z = Math.PI / 2;
  pack.add(bedroll);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const ring = mesh(
        new THREE.TorusGeometry(0.062 - i * 0.02, 0.011, 6, 14),
        mat('bedrollShade', '#D8C9A8'), sx * 0.192, 0.3, 0);
      ring.rotation.y = Math.PI / 2;
      pack.add(ring);
    }
    const tie = mesh(new THREE.TorusGeometry(0.088, 0.014, 6, 14),
      brownMat, sx * 0.12, 0.3, 0);
    tie.rotation.y = Math.PI / 2;
    pack.add(tie);
  }
  // Canteen hanging on the side.
  const canteen = new THREE.Group();
  canteen.position.set(0.21, -0.1, -0.02);
  const flask = mesh(new THREE.CapsuleGeometry(0.055, 0.07, 3, 10),
    mat('canteen', '#2E6E7E'));
  flask.scale.z = 0.65;
  const cap = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 8),
    brownMat, 0, 0.1, 0);
  canteen.add(flask, cap);
  pack.add(canteen);
  torso.add(pack);
  char.pack = pack;
  // Shoulder straps over the coat front, joined by a chest strap.
  for (const sx of [-1, 1]) {
    const strap = mesh(new THREE.BoxGeometry(0.065, 0.36, 0.025),
      brownMat, sx * 0.13, 0.22, 0.185);
    strap.rotation.x = 0.1;
    strap.rotation.z = -sx * 0.06;
    torso.add(strap);
  }
  const chest = mesh(new THREE.BoxGeometry(0.27, 0.04, 0.025),
    brownMat, 0, 0.27, 0.21);
  torso.add(chest);
  torso.add(mesh(new THREE.BoxGeometry(0.055, 0.05, 0.03),
    ochreMat, 0, 0.27, 0.22));

  /* ----- arms: shoulder, elbow, cuff, mitten hand ----- */
  function makeArm(sx) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.245, 0.35, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.066, 0.13, 3, 10),
      coatMat, 0, -0.11, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -0.22;
    const forearm = mesh(new THREE.CapsuleGeometry(0.056, 0.11, 3, 10),
      coatMat, 0, -0.1, 0);
    const cuff = mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.055, 10),
      creamMat, 0, -0.185, 0);
    const hand = mesh(new THREE.SphereGeometry(0.062, 10, 8),
      skinMat, 0, -0.26, 0.01);
    hand.scale.set(0.9, 1.12, 0.95);
    const thumb = mesh(new THREE.CapsuleGeometry(0.02, 0.035, 3, 8),
      skinMat, -sx * 0.05, -0.24, 0.045);
    thumb.rotation.z = sx * 0.7;
    elbow.add(forearm, cuff, hand, thumb);
    shoulder.add(upper, elbow);
    torso.add(shoulder);
    return { shoulder, elbow };
  }
  const armL = makeArm(-1), armR = makeArm(1);
  char.armL = armL.shoulder; char.elbowL = armL.elbow;
  char.armR = armR.shoulder; char.elbowR = armR.elbow;

  /* ----- head, face, hair, hat ----- */
  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10),
    skinMat, 0, 0.44, 0);
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.58;
  torso.add(head);
  char.head = head;
  const skull = mesh(new THREE.SphereGeometry(0.22, 20, 16), skinMat);
  skull.scale.set(0.96, 1.02, 0.98);
  head.add(skull);
  const hair = mesh(new THREE.SphereGeometry(0.228, 18, 14),
    mat('hair', '#4A3421'), 0, 0.045, -0.045);
  hair.scale.set(0.98, 0.9, 0.98);
  head.add(hair);
  // Fringe tuft under the brim.
  const fringe = mesh(new THREE.SphereGeometry(0.1, 10, 8),
    mat('hair', '#4A3421'), 0.05, 0.13, 0.15);
  fringe.scale.set(1.5, 0.45, 0.7);
  head.add(fringe);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.045, 8, 8),
      skinMat, sx * 0.21, -0.02, 0);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.026, 10, 8),
      darkMat, sx * 0.078, 0.015, 0.2);
    eye.scale.set(0.85, 1.25, 0.55);
    head.add(eye);
    char.eyes.push(eye);
    const brow = mesh(new THREE.BoxGeometry(0.07, 0.016, 0.016),
      mat('hair', '#4A3421'), sx * 0.08, 0.085, 0.205);
    brow.rotation.z = -sx * 0.18;
    head.add(brow);
    const cheek = mesh(new THREE.SphereGeometry(0.042, 10, 8),
      mat('cheek', '#D98A6B'), sx * 0.13, -0.06, 0.165);
    cheek.scale.set(1, 0.8, 0.4);
    head.add(cheek);
  }
  const nose = mesh(new THREE.SphereGeometry(0.028, 8, 8),
    mat('nose', '#D9A878'), 0, -0.035, 0.215);
  head.add(nose);
  const smile = mesh(new THREE.TorusGeometry(0.058, 0.013, 6, 14, Math.PI),
    darkMat, 0, -0.075, 0.2);
  smile.rotation.z = Math.PI;
  head.add(smile);
  // Brimmed hat, tilted, ochre band. Lags behind jumps.
  const hat = new THREE.Group();
  hat.position.set(0, 0.14, -0.01);
  hat.rotation.z = 0.09;
  hat.rotation.x = -0.06;
  const brim = mesh(new THREE.CylinderGeometry(0.31, 0.325, 0.035, 20),
    brickMat);
  brim.scale.z = 0.92;
  const crown = mesh(new THREE.CylinderGeometry(0.155, 0.2, 0.2, 16),
    brickMat, 0, 0.11, 0);
  const crownTop = mesh(new THREE.SphereGeometry(0.155, 16, 10),
    brickMat, 0, 0.21, 0);
  crownTop.scale.y = 0.45;
  const band = mesh(new THREE.CylinderGeometry(0.205, 0.212, 0.055, 16),
    ochreMat, 0, 0.035, 0);
  hat.add(brim, crown, crownTop, band);
  head.add(hat);
  char.hat = hat;

  /* ----- scarf: wrap, knot, trailing tail ----- */
  const wrap = mesh(new THREE.TorusGeometry(0.145, 0.055, 10, 18),
    brickMat, 0, 0.42, 0);
  wrap.rotation.x = Math.PI / 2 - 0.12;
  torso.add(wrap);
  const knot = mesh(new THREE.SphereGeometry(0.06, 10, 8),
    brickMat, 0.13, 0.38, 0.11);
  knot.scale.set(1, 0.85, 0.9);
  torso.add(knot);
  // Tail chained behind the neck, offset to the side so it
  // streams clear of the backpack instead of clipping it.
  char.scarfSegs = [];
  let parent = torso, px = 0.16, py = 0.42, pz = -0.1;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.set(px, py, pz);
    const cloth = mesh(
      new THREE.CapsuleGeometry(0.045 - i * 0.005, 0.1, 3, 8),
      brickMat, 0, -0.01, -0.075);
    cloth.rotation.x = Math.PI / 2;
    cloth.scale.set(1.25, 1, 0.42);
    seg.add(cloth);
    parent.add(seg);
    char.scarfSegs.push(seg);
    parent = seg; px = 0.012; py = -0.015; pz = -0.145;
  }

  g.add(body);
  char.group = g;
  char.body = body;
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
  char.vel.set(0, 0, 0); char.moveAmt = 0; char.turnSm = 0;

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
  if (S.sailing) {
    char.vel.set(0, 0, 0);
    char.moveAmt = easeAmount(char.moveAmt, 0, MOVE_AMT_RATE, dt);
    if (len < 0.08) {
      clearDesiredLock();
      char.idleTime += dt;
      return sailStep(dt, null, 0);
    }
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    const desired = desiredDir(nix, niz, char.dir);
    return sailStep(dt, desired, Math.min(1, len));
  }

  // Tangent velocity eased toward the input target. One walk
  // speed, no run modifier, but starting and stopping take a
  // moment instead of snapping. No input still moves while the
  // velocity eases out.
  let target = new THREE.Vector3();
  let desired = null;
  if (len >= 0.08) {
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    desired = desiredDir(nix, niz, char.dir);
    target = desired.clone()
      .multiplyScalar(WALK_SPEED * Math.min(1, len));
  } else {
    clearDesiredLock();
  }
  // Keep velocity tangent where the character stands now.
  char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
  stepWalkVelocity(char.vel, target, dt);
  const speed = char.vel.length();
  char.moveAmt = easeAmount(char.moveAmt,
    Math.min(1, speed / WALK_SPEED), MOVE_AMT_RATE, dt);
  if (speed < 0.02) {
    char.vel.set(0, 0, 0);
    char.turnSm = easeAmount(char.turnSm, 0, MOVE_AMT_RATE, dt);
    char.idleTime += dt;
    return false;
  }
  const travel = char.vel.clone().normalize();
  const angle = (speed * dt) / R;
  const axis = char.dir.clone().cross(travel).normalize();
  const q = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  char.dir.applyQuaternion(q).normalize();
  char.heading.applyQuaternion(q);
  char.vel.applyQuaternion(q);
  transportDesired(q);
  char.heading.addScaledVector(char.dir, -char.heading.dot(char.dir)).normalize();
  char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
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
  char.heading.lerp(face, 1 - Math.exp(-dt * HEADING_RATE)).normalize();
  applyCollision();
  char.walkPhase += dt * speed * 3.4;
  return speed > 0.12;
}

export function updateJump(dt) {
  if (char.grounded) return;
  // Radial gravity: jump height is distance above ground along up.
  char.jumpV -= 7.5 * dt;
  char.jumpH += char.jumpV * dt;
  if (char.jumpH <= 0) {
    char.jumpH = 0; char.jumpV = 0; char.grounded = true;
  char.vel.set(0, 0, 0); char.moveAmt = 0; char.turnSm = 0;
    char.squash = 1;
    blip(180, 0.08, 0.03);
  }
}

/* ---------- poses ---------- */

// One weight per pose, always summing to 1. Targets come from
// play state; weights ease toward them, so walk melts into idle
// and sitting down takes a moment instead of snapping.
export function poseTargets({ moving, sailing, sitting, grounded }) {
  if (sailing) return { walk: 0, idle: 0, sit: 0, sail: 1, jump: 0 };
  if (!grounded) return { walk: 0, idle: 0, sit: 0, sail: 0, jump: 1 };
  if (sitting) return { walk: 0, idle: 0, sit: 1, sail: 0, jump: 0 };
  if (moving) return { walk: 1, idle: 0, sit: 0, sail: 0, jump: 0 };
  return { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 };
}

export function blendPose(pose, target, dt) {
  const k = 1 - Math.exp(-dt * 7);
  for (const key of Object.keys(pose)) {
    pose[key] += (target[key] - pose[key]) * k;
  }
  return pose;
}

// Blink: eyes shut for a blink every few seconds.
export function blinkScale(tSeconds) {
  const cycle = tSeconds % 3.4;
  if (cycle > 0.14) return 1;
  return Math.max(0.08, Math.abs(cycle - 0.07) / 0.07);
}

// Joint angles for one pose. Sign convention: local +Z is
// forward, so positive rotation.x swings a limb backward.
// Knees bend positive, elbows bend negative (forearm forward).
const ANGLE_KEYS = [
  'legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR',
  'elbowL', 'elbowR', 'flareL', 'flareR', 'bob', 'drop',
  'lean', 'twist', 'headYaw', 'headPitch', 'breathe'
];
function blankAngles() {
  const a = {};
  for (const key of ANGLE_KEYS) a[key] = 0;
  a.flareL = -0.13; a.flareR = 0.13;
  a.elbowL = -0.28; a.elbowR = -0.28;
  return a;
}

export function poseAngles(name, phase, tSeconds) {
  const a = blankAngles();
  if (name === 'walk') {
    const s = Math.sin(phase), c = Math.cos(phase);
    a.legL = s * 0.72; a.legR = -s * 0.72;
    // Knee bends most while that leg swings through.
    a.kneeL = 0.18 + Math.max(0, -c) * 0.85;
    a.kneeR = 0.18 + Math.max(0, c) * 0.85;
    a.armL = -s * 0.62; a.armR = s * 0.62;
    a.elbowL = -0.45 - Math.max(0, s) * 0.4;
    a.elbowR = -0.45 - Math.max(0, -s) * 0.4;
    a.bob = Math.abs(Math.sin(phase)) * 0.055;
    a.lean = 0.09;
    a.twist = s * 0.09;
    a.headYaw = -s * 0.07;
    a.flareL = -0.18; a.flareR = 0.18;
  } else if (name === 'idle') {
    const sway = Math.sin(tSeconds * 1.25);
    a.armL = sway * 0.055; a.armR = -sway * 0.055;
    a.breathe = Math.sin(tSeconds * 1.7) * 0.5 + 0.5;
    a.headYaw = Math.sin(tSeconds * 0.55) * 0.55;
    a.headPitch = Math.sin(tSeconds * 0.4 + 1) * 0.07;
    a.twist = Math.sin(tSeconds * 0.55) * 0.05;
  } else if (name === 'sit') {
    a.legL = -1.32; a.legR = -1.32;
    a.kneeL = 1.22; a.kneeR = 1.22;
    a.armL = 0.32; a.armR = 0.32;
    a.elbowL = -0.18; a.elbowR = -0.18;
    a.flareL = -0.3; a.flareR = 0.3;
    a.drop = 0.3;
    a.lean = -0.04;
    a.headPitch = 0.1;
    a.breathe = Math.sin(tSeconds * 1.4) * 0.5 + 0.5;
  } else if (name === 'sail') {
    a.legL = -1.22; a.legR = -1.22;
    a.kneeL = 1.05; a.kneeR = 1.05;
    // Left hand forward on the gunwale, right hand back
    // on the tiller.
    a.armL = -0.52; a.elbowL = -0.35; a.flareL = -0.34;
    a.armR = 0.88; a.elbowR = -0.22; a.flareR = 0.3;
    a.drop = 0.34;
    a.lean = 0.06;
    a.headYaw = Math.sin(tSeconds * 0.45) * 0.3;
    a.breathe = Math.sin(tSeconds * 1.5) * 0.5 + 0.5;
  } else if (name === 'jump') {
    a.legL = -0.58; a.legR = 0.46;
    a.kneeL = 0.78; a.kneeR = 0.95;
    a.armL = -0.65; a.armR = -0.45;
    a.elbowL = -0.5; a.elbowR = -0.65;
    a.flareL = -0.88; a.flareR = 0.88;
    a.lean = 0.12;
    a.headPitch = -0.16;
  }
  return a;
}

export function blendedAngles(pose, phase, tSeconds) {
  const out = blankAngles();
  for (const key of ANGLE_KEYS) out[key] = 0;
  for (const name of Object.keys(pose)) {
    if (pose[name] <= 0.0001) continue;
    const a = poseAngles(name, phase, tSeconds);
    for (const key of ANGLE_KEYS) out[key] += a[key] * pose[name];
  }
  return out;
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

  const sitting = !S.sailing && !moving && char.moveAmt < 0.08 && char.idleTime > 9;
  const target = poseTargets({
    moving: moving || char.moveAmt > 0.08, sailing: S.sailing, sitting, grounded: char.grounded
  });
  blendPose(char.pose, target, Math.max(dt, 0.0001));
  const t = performance.now() * 0.001;
  const a = blendedAngles(char.pose, char.walkPhase, t);

  char.squash = Math.max(0, char.squash - dt * 5);
  const sq = 1 - char.squash * 0.22;
  const stretch = 1 + char.pose.jump * 0.05;
  char.body.position.y = a.bob - a.drop;
  char.body.scale.set(
    Math.min(1.12, 1 / Math.sqrt(sq)), sq * stretch, 1 / Math.sqrt(sq));
  char.body.rotation.x = a.lean;
  char.body.rotation.y = a.twist;
  char.body.rotation.z = char.turnSm;
  // Breathing lifts the torso a touch, idle and seated.
  char.torso.position.y = 0.45 + a.breathe * 0.012;
  char.torso.scale.setScalar(1 + a.breathe * 0.012);

  char.legL.rotation.x = a.legL;
  char.legR.rotation.x = a.legR;
  char.kneeL.rotation.x = a.kneeL;
  char.kneeR.rotation.x = a.kneeR;
  char.armL.rotation.x = a.armL;
  char.armR.rotation.x = a.armR;
  char.armL.rotation.z = a.flareL;
  char.armR.rotation.z = a.flareR;
  char.elbowL.rotation.x = a.elbowL;
  char.elbowR.rotation.x = a.elbowR;
  char.head.rotation.y = a.headYaw;
  char.head.rotation.x = a.headPitch;
  const blink = blinkScale(t);
  for (const eye of char.eyes) eye.scale.y = 1.25 * blink;
  // Hat lags behind vertical motion, then settles.
  const lagTarget = THREE.MathUtils.clamp(-char.jumpV * 0.055, -0.3, 0.3)
    + char.pose.walk * Math.sin(char.walkPhase * 2) * 0.03;
  char.hatLag += (lagTarget - char.hatLag) * (1 - Math.exp(-dt * 9));
  char.hat.rotation.x = -0.06 + char.hatLag;
  // Scarf tail waves behind, stronger with speed.
  const speedWave = char.pose.walk + char.pose.sail * 0.8;
  char.scarfSegs.forEach((seg, i) => {
    seg.rotation.x = -0.1 - speedWave * 0.3
      + Math.sin(t * 5.2 + i * 1.15) * (0.06 + speedWave * 0.07);
    seg.rotation.y = Math.sin(t * 4.1 + i * 0.9) * 0.1;
  });
}
