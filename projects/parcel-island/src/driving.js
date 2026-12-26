// driving.js: pure arcade trike physics. No three.js, no DOM,
// so the harness measures acceleration, top speed, turning and
// drift directly. Heading 0 faces north (-z). Forward is
// (sin h, -cos h). A turns left, D turns right: at heading 0
// left is -x, so A decreases heading and D increases it.
//
// The model keeps a velocity vector. Engine force pushes along
// the nose, lateral grip bleeds sideways velocity. Handbrake
// drops the grip and raises yaw, which is the drift.

export const DRIVE = {
  accel: 15.5,       // units per second squared, tapering
  topSpeed: 26,      // units per second on road
  reverseTop: 8,
  yawLow: 2.05,      // radians per second at low speed
  yawTop: 1.22,      // radians per second at top speed
  grip: 8.5,         // lateral grip, per second
  driftGrip: 1.5,
  driftYaw: 1.6,
  brake: 22,
  drag: 0.08
};

export function newTrike(x, z, heading) {
  return {
    x, z, y: 0, heading, vx: 0, vz: 0, vy: 0,
    speed: 0, steer: 0, airborne: false, airTime: 0,
    driftAngle: 0, squash: 0
  };
}

export function forwardOf(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}

// input: {throttle -1..1, steer -1 left..1 right, handbrake}
// env: {gripMul, dragMul, topMul} from the surface under the trike.
export function stepTrike(t, input, dt, env = {}) {
  const gripMul = env.gripMul ?? 1;
  const top = DRIVE.topSpeed * (env.topMul ?? 1);
  const f = forwardOf(t.heading);
  const fwdSpeed = t.vx * f.x + t.vz * f.z;
  t.speed = fwdSpeed;

  // Steering only bites while rolling, and eases at speed.
  const roll = Math.min(1, Math.abs(fwdSpeed) / 4);
  const yaw = DRIVE.yawLow +
    (DRIVE.yawTop - DRIVE.yawLow) * Math.min(1, Math.abs(fwdSpeed) / top);
  const dir = fwdSpeed < -0.2 ? -1 : 1;
  t.heading += input.steer * yaw * roll * dir *
    (input.handbrake ? DRIVE.driftYaw : 1) * dt;
  t.steer += (input.steer - t.steer) * Math.min(1, dt * 10);

  const nf = forwardOf(t.heading);
  if (!t.airborne) {
    if (input.throttle > 0) {
      const taper = Math.max(0, 1 - Math.pow(fwdSpeed / top, 1.5));
      const a = DRIVE.accel * taper * input.throttle;
      t.vx += nf.x * a * dt; t.vz += nf.z * a * dt;
    } else if (input.throttle < 0) {
      if (fwdSpeed > 0.6) {
        // Brake first, then reverse.
        const a = Math.min(DRIVE.brake * dt, fwdSpeed);
        t.vx -= nf.x * a; t.vz -= nf.z * a;
      } else if (fwdSpeed > -DRIVE.reverseTop) {
        t.vx -= nf.x * DRIVE.accel * 0.55 * dt;
        t.vz -= nf.z * DRIVE.accel * 0.55 * dt;
      }
    }
    if (input.handbrake) {
      const a = Math.min(9 * dt, Math.abs(fwdSpeed));
      t.vx -= nf.x * a * Math.sign(fwdSpeed);
      t.vz -= nf.z * a * Math.sign(fwdSpeed);
    }
  }

  // Lateral grip: kill sideways velocity at the grip rate.
  const side = { x: -nf.z, z: nf.x };
  const lat = t.vx * side.x + t.vz * side.z;
  const grip = (input.handbrake ? DRIVE.driftGrip : DRIVE.grip) * gripMul;
  const kill = lat * Math.min(1, grip * dt);
  t.vx -= side.x * kill; t.vz -= side.z * kill;

  // Rolling drag, stronger in water and long grass (env).
  const drag = Math.exp(-DRIVE.drag * (env.dragMul ?? 1) * dt);
  t.vx *= drag; t.vz *= drag;

  t.x += t.vx * dt;
  t.z += t.vz * dt;
  t.speed = t.vx * nf.x + t.vz * nf.z;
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
