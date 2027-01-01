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
import { heightAt, slopeAt, randomDir, terrainNormal } from './planet.js';
import { readInput, desiredDir, clearDesiredLock } from './input.js';
import { blip } from './audio.js';
import { applyCollision } from './collision.js';
import { sailStep } from './boat.js';
import { stepWalkVelocity, easeAmount, MOVE_AMT_RATE,
  TURN_LEAN_MAX, moveTuning, stickSpeedFraction,
  turnTowardTangent, nextInputActive, stripIntoTarget,
  gaitPhasePerUnit, gaitAmpFor, slerpUnit,
  GROUND_SMOOTH_RATE, NORMAL_ALIGN, ROUND_MOVEMENT,
  surfaceAngleStep, surfaceDisplacement }
  from './movement.js';
import { buildTraveller, poseTargets, blendPose, blendedAngles,
  poseAngles, applyTravellerPose } from '../../../shared/traveller3d.js';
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
  // Movement smoothness state, 31 Dec 2026. actualSpeed is
  // post-collision ground speed; inputForward and speedFrac
  // feed the camera gate; contactAways are last tick's wall
  // normals; prev*/render* are the render interpolation pair.
  actualSpeed: 0, gaitAmp: 0, inputActive: false,
  inputForward: 0, speedFrac: 0, contactAways: [],
  prevDir: new THREE.Vector3(0, 1, 0),
  prevHeading: new THREE.Vector3(0, 0, -1),
  prevRadius: R, renderDir: new THREE.Vector3(0, 1, 0),
  renderHeading: new THREE.Vector3(0, 0, -1),
  renderGroundR: R, visualGroundR: null, visualUp: null,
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
        minTree = Math.min(minTree, dir.angleTo(item.dir) * R);
      }
    }
    for (const house of S.houses) {
      minHouse = Math.min(minHouse, dir.angleTo(house.dir) * R);
    }
    // Spawn clear of landmarks too, or a place is found
    // before he has taken a step. Discovery radius is
    // about 5 units; keep spawn outside it.
    let minLandmark = 99;
    for (const place of S.landmarks || []) {
      minLandmark = Math.min(minLandmark,
        dir.angleTo(place.dir) * R);
    }
    const score = dir.dot(SUN_DIR)
      - Math.max(0, 5.0 - minTree) * 0.6
      - Math.max(0, 6.2 - minHouse) * 0.8
      - Math.max(0, 7.0 - minLandmark) * 1.2;
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  char.dir.copy(best || new THREE.Vector3(0, 1, 0));
  char.heading.set(0, 0, -1)
    .addScaledVector(char.dir, char.dir.z).normalize();
  if (char.heading.lengthSq() < 0.1) char.heading.set(1, 0, 0);
  char.jumpH = 0; char.jumpV = 0; char.grounded = true;
  char.vel.set(0, 0, 0); char.moveAmt = 0; char.turnSm = 0;
  char.actualSpeed = 0; char.gaitAmp = 0; char.inputActive = false;
  char.inputForward = 0; char.speedFrac = 0; char.contactAways = [];
  resetRenderState();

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
    .addScaledVector(char.heading, 0.9 / R).normalize();
  S.flag.userData = { dir: flagDir, lift: 0, spin: 0 };
  S.placed.push(S.flag);
  S.world.add(S.flag);
  buildDock();
  seatPlaced();
}


/* ---------- render interpolation ---------- */
// Physics runs at 120Hz, the screen does not. Rendering the
// latest physics state quantises motion to physics steps: at
// 144Hz some frames move a full step and some move nothing,
// which the rigid camera transmitted as jitter. Instead main.js
// snapshots prev before each physics step and passes the
// accumulator remainder as alpha; placeCharacter renders
// between prev and current. One physics step of lag, no steps
// in the picture.
export function snapshotPrev() {
  char.prevDir.copy(char.dir);
  char.prevHeading.copy(char.heading);
  char.prevRadius = currentRadius();
}
export function resetRenderState() {
  char.prevDir.copy(char.dir);
  char.prevHeading.copy(char.heading);
  char.renderDir.copy(char.dir);
  char.renderHeading.copy(char.heading);
  char.prevRadius = currentRadius();
  char.visualGroundR = null;
  char.visualUp = null;
}
function currentRadius() {
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  return groundR + char.jumpH + (S.sailing ? 0.30 : 0);
}
// Parallel transport the camera heading and the wish anchor
// with the same rotation that moved the traveller, so both
// keep their bearing on the surface instead of twisting as
// he walks round the planet. The anchor is what keeps a
// held input straight while the camera swings behind him.
function transportCamHeading(q) {
  for (const key of ['camHeading', 'inputHeading']) {
    const v = S[key];
    if (!v) continue;
    v.applyQuaternion(q);
    v.addScaledVector(char.dir, -v.dot(char.dir));
    if (v.lengthSq() < 1e-10) {
      v.copy(char.heading);
    } else v.normalize();
  }
}

export function moveCharacter(dt) {
  const { ix, iz, len } = readInput();
  const tuning = moveTuning();
  char.inputActive = nextInputActive(char.inputActive, len);
  const active = char.inputActive && len > tuning.deadzone;
  // Released input drops the wish anchor, so the next press
  // is relative to wherever the camera looks then.
  if (!active) clearDesiredLock();
  char.inputForward = active ? iz / Math.max(1, len) : 0;
  if (S.sailing) {
    char.vel.set(0, 0, 0);
    char.moveAmt = easeAmount(char.moveAmt, 0, MOVE_AMT_RATE, dt);
    char.actualSpeed = 0; char.speedFrac = 0;
    if (!active) {
      char.idleTime += dt;
      return sailStep(dt, null, 0);
    }
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    // Sailing steers relative to the camera each tick, no
    // wish anchor and no auto-follow: the boat framing has
    // its own yaw offset and the hull turns slowly.
    const desired = desiredDir(nix, niz, char.dir, char.heading,
      { lock: false });
    const prevDir = char.dir.clone();
    const moving = sailStep(dt, desired,
      stickSpeedFraction(len, tuning));
    // Boat moved him: transport the camera frame with him.
    if (prevDir.angleTo(char.dir) > 1e-9) {
      transportCamHeading(new THREE.Quaternion()
        .setFromUnitVectors(prevDir, char.dir));
    }
    char.speedFrac = Math.min(1,
      (prevDir.angleTo(char.dir) * R / Math.max(dt, 1e-6)) /
      tuning.topSpeed);
    return moving;
  }

  // Kinematic tangent controller: wish direction from the
  // camera frame this tick, velocity eased toward it, position
  // integrated on the sphere, collision projected after.
  // Facing is separate from velocity (below), so turning the
  // body never steers the feet.
  let target = new THREE.Vector3();
  let desired = null;
  if (active) {
    char.idleTime = 0;
    const nix = ix / Math.max(1, len), niz = iz / Math.max(1, len);
    desired = desiredDir(nix, niz, char.dir, char.heading);
    target = desired.clone().multiplyScalar(
      tuning.topSpeed * stickSpeedFraction(len, tuning));
    // Do not re-accelerate into last tick's wall.
    stripIntoTarget(target, char.contactAways, char.dir);
  }
  char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
  stepWalkVelocity(char.vel, target, dt, tuning);
  const speed = char.vel.length();
  if (speed < 0.02 && !desired) {
    char.vel.set(0, 0, 0);
    char.turnSm = easeAmount(char.turnSm, 0, MOVE_AMT_RATE, dt);
    char.idleTime += dt;
    char.actualSpeed = 0; char.speedFrac = 0;
    char.gaitAmp = easeAmount(char.gaitAmp, 0, MOVE_AMT_RATE, dt);
    char.moveAmt = easeAmount(char.moveAmt, 0, MOVE_AMT_RATE, dt);
    // Standing still inside a trunk or wall (spawn, step
    // ashore, a tree planted on him) still pushes him out.
    const res = applyCollision(char.dir.clone());
    char.contactAways = (res.contacts || []).map(c => c.away);
    return false;
  }
  const startDir = char.dir.clone();
  const travel = speed > 1e-6
    ? char.vel.clone().normalize() : (desired || char.heading);
  // Constant surface speed round the ball: angle from the
  // ground radius here and the slope along travel, not the
  // bare planet radius. High ground and hills no longer
  // change how fast he covers ground.
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  let slopeAlong = 0;
  if (ROUND_MOVEMENT) {
    const e = 0.02;
    const ahead = char.dir.clone().multiplyScalar(Math.cos(e))
      .addScaledVector(travel, Math.sin(e)).normalize();
    const behind = char.dir.clone().multiplyScalar(Math.cos(e))
      .addScaledVector(travel, -Math.sin(e)).normalize();
    slopeAlong = (Math.max(heightAt(ahead), SEA) -
      Math.max(heightAt(behind), SEA)) / (2 * e * groundR);
  }
  const angle = ROUND_MOVEMENT
    ? surfaceAngleStep(speed, dt, groundR, slopeAlong)
    : (speed * dt) / R;
  const axis = char.dir.clone().cross(travel);
  if (axis.lengthSq() < 1e-12) axis.copy(char.heading);
  axis.normalize();
  // Swept substeps: no single step moves more than 0.06 units,
  // and collision sees the position before each substep, so
  // entry side is known and walls, fences and trunks cannot
  // be tunnelled at any frame rate or speed. At the fixed
  // physics step this is one substep; a long frame splits.
  const substeps = Math.min(12,
    Math.max(1, Math.ceil((speed * dt) / 0.06)));
  const q = new THREE.Quaternion()
    .setFromAxisAngle(axis, angle / substeps);
  const contacts = [];
  for (let i = 0; i < substeps; i++) {
    const prevDir = char.dir.clone();
    char.dir.applyQuaternion(q).normalize();
    char.heading.applyQuaternion(q);
    char.vel.applyQuaternion(q);
    transportCamHeading(q);
    char.heading.addScaledVector(char.dir,
      -char.heading.dot(char.dir)).normalize();
    char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
    const res = applyCollision(prevDir);
    if (res.contacts) contacts.push(...res.contacts);
  }
  char.contactAways = contacts.map(c => c.away);
  // Actual ground covered, after collision. Animation, pose
  // amount and the camera gate all read this, not the
  // pre-collision velocity, so running at a wall no longer
  // animates a full-speed run on the spot.
  const displacement = ROUND_MOVEMENT
    ? surfaceDisplacement(startDir.angleTo(char.dir),
        groundR, slopeAlong)
    : startDir.angleTo(char.dir) * R;
  char.actualSpeed = dt > 0 ? displacement / dt : 0;
  char.speedFrac = Math.min(1, char.actualSpeed / tuning.topSpeed);
  char.moveAmt = easeAmount(char.moveAmt, char.speedFrac,
    MOVE_AMT_RATE, dt);
  char.gaitAmp = easeAmount(char.gaitAmp,
    gaitAmpFor(char.speedFrac), MOVE_AMT_RATE, dt);
  // Facing: follow actual travel while moving at any real
  // speed, the wish while nearly stopped. Facing the wish at
  // full speed was the moonwalk: body turned, feet kept going
  // the old way. Angle turn with a cap, never nlerp.
  const postSpeed = char.vel.length();
  const opposing = desired && postSpeed > 0.02 &&
    desired.dot(char.vel) < 0;
  const face = (postSpeed > 0.4 && !opposing
    ? char.vel.clone().normalize()
    : (desired || (postSpeed > 0.02
      ? char.vel.clone().normalize() : char.heading)));
  const signed = Math.atan2(
    char.heading.clone().cross(face).dot(char.dir),
    char.heading.dot(face));
  const leanTarget = Math.max(-TURN_LEAN_MAX,
    Math.min(TURN_LEAN_MAX, signed * 0.35));
  char.turnSm = easeAmount(char.turnSm, leanTarget,
    MOVE_AMT_RATE, dt);
  turnTowardTangent(char.heading, face, char.dir, dt,
    tuning.heading, tuning.turnCap);
  // Gait phase from ground actually covered. Feet match the
  // ground at full swing and at a stroll; a wall stops the
  // phase with the feet.
  if (char.grounded) {
    char.walkPhase += displacement *
      gaitPhasePerUnit(Math.max(char.gaitAmp, 0.45));
  }
  return char.actualSpeed > 0.12;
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

export function placeCharacter(dt, moving, alpha = 1) {
  // Sailing stays glued to the boat group, which is not
  // interpolated; walking interpolates between physics steps.
  const a01 = S.sailing ? 1 : (Number.isFinite(alpha)
    ? Math.min(1, Math.max(0, alpha)) : 1);
  // Teleports (board, step ashore, new planet) snap instead of
  // sliding across the planet through the interpolation.
  if (char.prevDir.angleTo(char.dir) > 0.5 / R) resetRenderState();
  slerpUnit(char.prevDir, char.dir, a01, char.renderDir);
  slerpUnit(char.prevHeading, char.heading, a01,
    char.renderHeading);
  char.renderHeading.addScaledVector(char.renderDir,
    -char.renderHeading.dot(char.renderDir));
  if (char.renderHeading.lengthSq() < 1e-10) {
    char.renderHeading.copy(char.heading);
  } else char.renderHeading.normalize();
  // Terrain height, smoothed. heightAt is exact and bumpy;
  // snapping the feet and camera target to it every frame
  // transmits every bump. The visual radius eases toward the
  // true radius, and the render radius interpolates between
  // physics steps on the same clock.
  const trueGroundR = R +
    Math.max(heightAt(char.renderDir), SEA);
  if (char.visualGroundR === null || !(dt > 0) ||
      ROUND_MOVEMENT) {
    // Exact radius on the interpolated direction: the ease
    // lagged every slope by a boot height, so feet sank and
    // floated depending on which way the hill ran.
    char.visualGroundR = trueGroundR;
  } else {
    char.visualGroundR = easeAmount(char.visualGroundR,
      trueGroundR, GROUND_SMOOTH_RATE, dt);
    // Never float or sink more than a boot height for long:
    // a cliff edge or step ashore catches up at once.
    char.visualGroundR = Math.min(trueGroundR + 0.16,
      Math.max(trueGroundR - 0.16, char.visualGroundR));
  }
  char.renderGroundR = char.visualGroundR;
  const interpRadius = char.prevRadius +
    (currentRadius() - char.prevRadius) * a01;
  // Lift above ground (jump, boat seat) interpolates between
  // physics steps; the ground itself is the smoothed radius.
  const lift = interpRadius -
    (R + Math.max(heightAt(char.dir), SEA));
  const pos = char.renderDir.clone().multiplyScalar(
    char.visualGroundR + lift);
  char.group.position.copy(pos);
  // Partial terrain-normal alignment: body up leans 45 percent
  // toward the slope normal, smoothed, so hills tilt him
  // without the full normal making him look glued sideways.
  // Body up is radial up, exactly, in the round frame. The
  // old 45 percent terrain-normal lean, smoothed, tilted him
  // by different amounts on different slopes, so the same
  // walk looked and felt different round the planet.
  const wantUp = ROUND_MOVEMENT
    ? char.renderDir.clone()
    : slerpUnit(char.renderDir, terrainNormal(char.renderDir),
        NORMAL_ALIGN, new THREE.Vector3());
  if (!char.visualUp || !(dt > 0) || ROUND_MOVEMENT) {
    char.visualUp = wantUp;
  } else {
    slerpUnit(char.visualUp, wantUp,
      1 - Math.exp(-dt * 8), char.visualUp);
  }
  const y = char.visualUp.clone().normalize();
  const z = char.renderHeading.clone()
    .addScaledVector(y, -char.renderHeading.dot(y));
  if (z.lengthSq() < 1e-10) z.copy(char.renderHeading);
  z.normalize();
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
  // Swing amplitude scales with actual speed, and bob peaks at
  // mid-stance (leg vertical, phase 0 and pi), not at leg
  // extremes. The shared pose has fixed amplitude and
  // abs(sin) bob; correct only the walk contribution here so
  // other pieces keep their shared pose.
  if (char.pose.walk > 0.001) {
    const walk = poseAngles('walk', char.walkPhase, t);
    const amp = Math.max(0.45, char.gaitAmp);
    for (const key of ['legL', 'legR', 'armL', 'armR',
      'twist', 'headYaw']) {
      a[key] += walk[key] * char.pose.walk * (amp - 1);
    }
    a.bob = char.pose.walk * amp * 0.028 *
      (1 + Math.cos(2 * char.walkPhase));
  }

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
