// driving.js: pure arcade trike physics. No three.js, no DOM,
// so the harness measures acceleration, top speed, turning and
// drift directly. Heading 0 faces north (-z). Forward is
// (sin h, -cos h). A turns left, D turns right: at heading 0
// left is -x, so A decreases heading and D increases it.
//
// The model keeps a velocity vector. Engine force pushes along
// the nose, lateral grip bleeds sideways velocity. Handbrake
// drops the grip and raises yaw, which is the drift.
//
// Inputs are spring-eased, not snapped: steering, throttle,
// brake and handbrake each chase the key through a critically
// damped spring, and engine force is jerk-limited so pull-away
// builds instead of kicking. main.js steps this at a fixed
// 120 Hz, so the feel is the same at any frame rate.
import { springStep, clampDt } from './movement.js';

export const DRIVE = {
  accel: 11,       // units per second squared, tapering
  topSpeed: 25,      // taper ceiling; drag settles near 24.4
  reverseTop: 8,
  yawLow: 2.05,      // radians per second at low speed
  yawTop: 1.22,      // radians per second at top speed
  grip: 8.5,         // lateral grip, per second
  driftGrip: 1.5,
  driftYaw: 1.6,
  brake: 22,
  drag: 0.025,
  steerOmega: 13,    // steering spring: 90% in about 0.3 s
  throttleOmega: 10,
  brakeOmega: 12,
  handbrakeOmega: 14,
  jerk: 20           // accel change limit, units per second cubed
};

export function newTrike(x, z, heading) {
  return {
    x, z, y: 0, heading, vx: 0, vz: 0, vy: 0,
    speed: 0, steer: 0, airborne: false, airTime: 0,
    driftAngle: 0, squash: 0,
    // Eased inputs and their spring velocities.
    steerState: { x: 0, v: 0 },
    throttleState: { x: 0, v: 0 },
    brakeState: { x: 0, v: 0 },
    handbrakeState: { x: 0, v: 0 },
    gripBlend: 0,    // 0 full grip, 1 full drift, eased
    accelNow: 0,     // jerk-limited engine force this step
    accel: 0         // measured forward acceleration, for lean
  };
}

export function forwardOf(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}

// input: {throttle -1..1, steer -1 left..1 right, handbrake}
// env: {gripMul, dragMul, topMul} from the surface under the trike.
export function stepTrike(t, input, dt, env = {}) {
  const h = clampDt(dt);
  if (h === 0) return t;
  const gripMul = env.gripMul ?? 1;
  const top = DRIVE.topSpeed * (env.topMul ?? 1);
  const f = forwardOf(t.heading);
  const fwdSpeed = t.vx * f.x + t.vz * f.z;
  const prevSpeed = fwdSpeed;
  t.speed = fwdSpeed;

  // Ease every input through its spring first. Keys snap,
  // the trike should not.
  springStep(t.steerState, input.steer || 0, DRIVE.steerOmega, h);
  springStep(t.throttleState, Math.max(0, input.throttle || 0),
    DRIVE.throttleOmega, h);
  springStep(t.brakeState, Math.max(0, -(input.throttle || 0)),
    DRIVE.brakeOmega, h);
  springStep(t.handbrakeState, input.handbrake ? 1 : 0,
    DRIVE.handbrakeOmega, h);
  const steer = t.steerState.x;
  const throttle = t.throttleState.x;
  const brakeIn = t.brakeState.x;
  const handbrake = t.handbrakeState.x;
  t.steer = steer;
  // Grip blends toward drift instead of switching.
  t.gripBlend += (handbrake - t.gripBlend) *
    (1 - Math.exp(-6 * h));

  // Steering only bites while rolling, and eases at speed.
  const roll = Math.min(1, Math.abs(fwdSpeed) / 4);
  const yaw = DRIVE.yawLow +
    (DRIVE.yawTop - DRIVE.yawLow) * Math.min(1, Math.abs(fwdSpeed) / top);
  const dir = fwdSpeed < -0.2 ? -1 : 1;
  const yawMul = 1 + (DRIVE.driftYaw - 1) * t.gripBlend;
  t.heading += steer * yaw * roll * dir * yawMul * h;

  const nf = forwardOf(t.heading);
  if (!t.airborne) {
    // Desired engine force, then jerk-limit the change so
    // acceleration ramps in and out smoothly.
    let want = 0;
    if (throttle > 0.001) {
      const taper = Math.max(0, 1 - Math.pow(Math.max(0, fwdSpeed) / top, 2.5));
      want = DRIVE.accel * taper * throttle;
    }
    const maxDelta = DRIVE.jerk * h;
    t.accelNow += Math.max(-maxDelta,
      Math.min(maxDelta, want - t.accelNow));
    t.vx += nf.x * t.accelNow * h;
    t.vz += nf.z * t.accelNow * h;
    if (brakeIn > 0.001) {
      if (fwdSpeed > 0.6) {
        // Brake first, then reverse.
        const a = Math.min(DRIVE.brake * brakeIn * h, fwdSpeed);
        t.vx -= nf.x * a; t.vz -= nf.z * a;
      } else if (fwdSpeed > -DRIVE.reverseTop) {
        t.vx -= nf.x * DRIVE.accel * 0.55 * brakeIn * h;
        t.vz -= nf.z * DRIVE.accel * 0.55 * brakeIn * h;
      }
    }
    if (handbrake > 0.001) {
      const a = Math.min(9 * handbrake * h, Math.abs(fwdSpeed));
      t.vx -= nf.x * a * Math.sign(fwdSpeed);
      t.vz -= nf.z * a * Math.sign(fwdSpeed);
    }
  } else {
    t.accelNow = 0;
  }

  // Lateral grip: kill sideways velocity at the grip rate,
  // blended between road grip and drift grip.
  const side = { x: -nf.z, z: nf.x };
  const lat = t.vx * side.x + t.vz * side.z;
  const grip = (DRIVE.grip +
    (DRIVE.driftGrip - DRIVE.grip) * t.gripBlend) * gripMul;
  const kill = lat * Math.min(1, grip * h);
  t.vx -= side.x * kill; t.vz -= side.z * kill;

  // Rolling drag, stronger in water and long grass (env).
  const drag = Math.exp(-DRIVE.drag * (env.dragMul ?? 1) * h);
  t.vx *= drag; t.vz *= drag;

  t.x += t.vx * h;
  t.z += t.vz * h;
  t.speed = t.vx * nf.x + t.vz * nf.z;
  t.accel = (t.speed - prevSpeed) / h;
  const latNow = t.vx * side.x + t.vz * side.z;
  t.driftAngle = Math.atan2(latNow, Math.max(0.001, Math.abs(t.speed)));
  return t;
}

// Circle colliders for buildings and fences. Push the trike out
// and remove the into-wall part of velocity, which leaves the
// along-wall part: sliding, not sticking. Skipped airborne so
// a jump can clear a fence.
export function resolveCollisions(t, colliders) {
  if (t.airborne) return 0;
  let hits = 0;
  for (const c of colliders) {
    const dx = t.x - c.x, dz = t.z - c.z;
    const d = Math.hypot(dx, dz);
    const min = c.r + 0.85;
    if (d >= min || d === 0) continue;
    const nx = dx / d, nz = dz / d;
    t.x = c.x + nx * min;
    t.z = c.z + nz * min;
    const into = t.vx * nx + t.vz * nz;
    if (into < 0) { t.vx -= nx * into; t.vz -= nz * into; }
    hits++;
  }
  return hits;
}
