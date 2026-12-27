// movement.js: pure movement maths from the declutter pass.
// Sun cycle, fixed-step accumulator, walk easing, camera spring,
// boat collision and small control rules. No DOM, no scene, so
// the Node harness can measure the exact values the preview used.
import * as THREE from 'three';

export const DAY_PERIOD = 300;        // seconds, one full sun cycle
export const PHYS_STEP = 1 / 120;     // fixed physics step
export const PHYS_MAX_STEPS = 12;     // per frame, then time is dropped
export const FRAME_DT_MAX = 0.1;      // clamp long frames and tab returns

export const WALK_ACCEL_RATE = 7;     // velocity ease toward target, /s
export const WALK_STOP_RATE = 9;      // velocity ease toward zero, /s
export const HEADING_RATE = 8;        // heading ease, /s
export const MOVE_AMT_RATE = 8;       // walk pose amount ease, /s
export const TURN_LEAN_MAX = 0.16;    // rad, body roll into a turn

export const CAMERA_K = 38;           // spring stiffness
export const CAMERA_C = 2 * Math.sqrt(38); // critical damping, 12.33
export const CAM_DIST_MIN = 2.6;      // zoom target limits
export const CAM_DIST_MAX = 13;
export const CAM_FROM_MIN = 2.0;      // actual distance from target limits
export const CAM_FROM_MAX = 14.5;
export const CAM_PITCH_MIN = 0.06;
export const CAM_PITCH_MAX = 1.25;

export const BOAT_THRUST = 2.4;
export const BOAT_THRUST_DIR_RATE = 2.5; // thrust direction ease, /s
export const BOAT_DRAG = 0.55;           // velocity decay, exp(-0.55 dt)
export const BOAT_HEADING_RATE = 2.2;
export const BOAT_HEEL_RATE = 3.5;
export const BOAT_HEEL_MAX = 0.18;

export const ISLET_BOAT_CLEARANCE = 0.035; // added to the rock radius
export const ISLET_STONE_RADIUS = 0.115;   // pickup angle at the islet
export const STONE_RADIUS = 0.075;         // pickup angle elsewhere
export const SAIL_NEAR_ANGLE = 0.16;       // Sail shows this close to boat
export const SAIL_WADE_H = 0.02;           // or wading shallower than this
export const RAISE_REBUILD_DELTA = 0.004;  // terrain rebuild throttle
export const PLANT_REPEAT_MS = 450;        // hold Plant to keep planting
export const RAIN_MS = 4200;

// Sun direction at a cycle time. The base direction is the spawn
// noon direction, so sunFace at the start point runs 1 at 0s, 0
// at 75s, -1 at 150s, 0 at 225s and back to 1 at 300s. The far
// side of the planet is at -1 when the cycle starts.
export function sunAxisFor(base) {
  return new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, 0))
    .normalize();
}
export function sunDirAt(elapsed, base, axis, out) {
  const angle = (elapsed / DAY_PERIOD) * Math.PI * 2;
  return out.copy(base).applyAxisAngle(axis, angle).normalize();
}
// Mutates sunDir in place. Shader uniforms hold a reference to
// the same vector, so they follow the cycle with no extra wiring.
export function updateSunCycle(elapsed, sunDir, base, axis) {
  if (!Number.isFinite(elapsed)) elapsed = 0;
  return sunDirAt(elapsed, base, axis, sunDir);
}

// Fixed-step accumulator. Frame time is clamped, NaN and
// negative frames count as zero, and at most PHYS_MAX_STEPS run
// per frame so a slow frame cannot spiral into more work.
export function advanceAccumulator(acc, frameDt) {
  let dt = Number.isFinite(frameDt) ? frameDt : 0;
  dt = Math.min(Math.max(dt, 0), FRAME_DT_MAX);
  let total = (Number.isFinite(acc) ? acc : 0) + dt;
  let steps = Math.floor(total / PHYS_STEP);
  if (steps > PHYS_MAX_STEPS) {
    steps = PHYS_MAX_STEPS;
    total = 0;
  } else {
    total -= steps * PHYS_STEP;
  }
  return { steps, acc: total };
}

// Tangent velocity eased toward the target. Exponential ease is
// frame-rate independent: 95 percent of walk speed in about
// 0.43s, and a stop from full speed to under 0.25 in about 0.28s.
export function stepWalkVelocity(vel, target, dt) {
  const rate = target.lengthSq() > 0.0001
    ? WALK_ACCEL_RATE : WALK_STOP_RATE;
  vel.lerp(target, 1 - Math.exp(-dt * rate));
  return vel;
}
export function easeAmount(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

// Critically damped camera spring, correct sign: acceleration
// pulls the camera toward the desired point and damping opposes
// its velocity. A flipped sign here is what sent the Parcel
// Island camera zooming away to black. Substeps at PHYS_STEP.
export function stepCameraSpring(pos, vel, desired, dt) {
  let frame = Number.isFinite(dt) ? dt : 0;
  frame = Math.min(Math.max(frame, 0), FRAME_DT_MAX);
  const steps = Math.max(1, Math.min(PHYS_MAX_STEPS,
    Math.ceil(frame / PHYS_STEP)));
  const h = frame / steps;
  const accel = new THREE.Vector3();
  for (let i = 0; i < steps; i++) {
    accel.copy(desired).sub(pos).multiplyScalar(CAMERA_K)
      .addScaledVector(vel, -CAMERA_C);
    vel.addScaledVector(accel, h);
    pos.addScaledVector(vel, h);
  }
  return pos;
}
export function isFiniteVec(v) {
  return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) &&
    Number.isFinite(v.z);
}

// Boat against the rock islet. Houses do not block the boat, the
// islet does: push the boat out to rock radius plus clearance,
// remove the velocity heading into the rock, and damp what is
// left a touch so a grazing pass slides round and a head-on hit
// stops instead of sailing through.
export function applyBoatCollision(boatLike, colliders) {
  for (const c of colliders) {
    if (c.kind !== 'islet') continue;
    const minAngle = c.radius + ISLET_BOAT_CLEARANCE;
    const dist = boatLike.dir.angleTo(c.dir);
    if (dist >= minAngle) continue;
    let away = boatLike.dir.clone()
      .addScaledVector(c.dir, -boatLike.dir.dot(c.dir));
    if (away.lengthSq() < 1e-8) {
      away = boatLike.heading.clone()
        .addScaledVector(c.dir, -boatLike.heading.dot(c.dir));
    }
    if (away.lengthSq() < 1e-8) continue;
    away.normalize();
    boatLike.dir.copy(c.dir.clone()
      .addScaledVector(away, Math.tan(minAngle)).normalize());
    const into = boatLike.vel.dot(away);
    if (into < 0) boatLike.vel.addScaledVector(away, -into);
    boatLike.vel.multiplyScalar(0.985);
    boatLike.vel.addScaledVector(boatLike.dir,
      -boatLike.vel.dot(boatLike.dir));
  }
  return boatLike;
}

// Sail is contextual: shown while sailing (as Step ashore), near
// the moored boat, or wading. Not a permanent button.
export function sailVisible({ sailing, boatAngle, height }) {
  return !!sailing || boatAngle < SAIL_NEAR_ANGLE || height < SAIL_WADE_H;
}
export function stonePickupRadius(stone) {
  return stone && stone.islet ? ISLET_STONE_RADIUS : STONE_RADIUS;
}
