// movement.js: pure movement maths shared by the camera and
// the rider. No three.js, no DOM, so the harness can run the
// exact springs the game ships. Everything here is clamped:
// a bad frame time or a NaN must never send the camera away
// from the trike. That happened once, from a flipped spring
// sign, and the screen went black. The sign below is the
// corrected one and the harness proves the camera stays put.

// Frame times are clamped hard. A tab switch or a slow phone
// frame counts as 50 ms at most, never as a leap.
export function clampDt(dt) {
  if (!Number.isFinite(dt) || dt < 0) return 0;
  return Math.min(dt, 0.05);
}

// Critically damped spring toward a target, one value.
// Acceleration pulls toward the target and damps velocity:
//   a = w*w*(target - x) - 2*w*v
// The minus signs are the whole point. Flip either one and
// the error grows every frame instead of shrinking.
export function springStep(state, target, omega, dt) {
  const h = clampDt(dt);
  if (!Number.isFinite(state.x) || !Number.isFinite(state.v) ||
      !Number.isFinite(target)) {
    state.x = Number.isFinite(target) ? target : 0;
    state.v = 0;
    return state.x;
  }
  const a = omega * omega * (target - state.x) - 2 * omega * state.v;
  state.v += a * h;
  state.x += state.v * h;
  return state.x;
}

/* ---------- chase camera ---------- */

export const CAM = {
  idleDist: 12.5,   // metres behind the trike at rest
  maxDist: 20,      // hard cap at speed, and a hard clamp
  minDist: 6,
  pitch: 0.42,
  omega: 4.5,       // spring rate, critically damped
  maxLookahead: 2.2,
  baseFov: 46,
  maxFov: 62        // under the 66 ceiling at any speed
};

function desiredCamera(target, yaw, pitch) {
  const heading = target.heading + yaw;
  const speed = Math.abs(target.speed || 0);
  const dist = Math.min(CAM.maxDist,
    CAM.idleDist + speed * 0.32);
  const horiz = Math.cos(pitch) * dist;
  return {
    dist,
    pos: {
      x: target.x - Math.sin(heading) * horiz,
      y: target.y + 1.2 + Math.sin(pitch) * dist,
      z: target.z + Math.cos(heading) * horiz
    }
  };
}

function lookTarget(target) {
  // Look a little way along the velocity, capped, so corners
  // read early without the view swinging.
  let lx = (target.vx || 0) * 0.09;
  let lz = (target.vz || 0) * 0.09;
  const len = Math.hypot(lx, lz);
  if (len > CAM.maxLookahead) {
    lx *= CAM.maxLookahead / len;
    lz *= CAM.maxLookahead / len;
  }
  return {
    x: target.x + lx, y: target.y + 1.7, z: target.z + lz,
    lookahead: Math.min(len, CAM.maxLookahead)
  };
}

// Camera state starts framed behind the trike at spawn, so
// the first frame is already the right shot.
export function newCamera(target, yaw = 0, pitch = CAM.pitch) {
  const d = desiredCamera(target, yaw, pitch);
  return {
    pos: { ...d.pos }, vel: { x: 0, y: 0, z: 0 },
    fov: CAM.baseFov, dist: d.dist,
    look: lookTarget(target)
  };
}

function finiteTarget(t) {
  return t && [t.x, t.y, t.z, t.heading].every(Number.isFinite);
}

// One camera step. opts: {yaw, pitch, groundY} where groundY
// is the terrain height under the desired spot, if known.
export function stepCamera(cam, target, dt, opts = {}) {
  const yaw = Number.isFinite(opts.yaw) ? opts.yaw : 0;
  const pitch = Number.isFinite(opts.pitch) ? opts.pitch : CAM.pitch;
  if (!finiteTarget(target) ||
      ![cam.pos.x, cam.pos.y, cam.pos.z,
        cam.vel.x, cam.vel.y, cam.vel.z].every(Number.isFinite)) {
    // Corrupt state re-snaps to spawn framing instead of
    // drifting off to black.
    const safe = finiteTarget(target) ? target
      : { x: 0, y: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0 };
    const fresh = newCamera(safe, yaw, pitch);
    cam.pos = fresh.pos; cam.vel = fresh.vel;
    cam.fov = fresh.fov; cam.dist = fresh.dist; cam.look = fresh.look;
    return cam;
  }
  const h = clampDt(dt);
  const d = desiredCamera(target, yaw, pitch);
  if (Number.isFinite(opts.groundY)) {
    d.pos.y = Math.max(d.pos.y, opts.groundY + 1.7);
  }
  for (const axis of ['x', 'y', 'z']) {
    const a = CAM.omega * CAM.omega * (d.pos[axis] - cam.pos[axis])
      - 2 * CAM.omega * cam.vel[axis];
    cam.vel[axis] += a * h;
    cam.pos[axis] += cam.vel[axis] * h;
  }
  // Hard clamp on distance from the trike, whatever the
  // spring did. This is the belt to the corrected sign.
  let dx = cam.pos.x - target.x;
  let dy = cam.pos.y - (target.y + 1.2);
  let dz = cam.pos.z - target.z;
  let dist = Math.hypot(dx, dy, dz);
  if (dist > CAM.maxDist || dist < CAM.minDist) {
    const want = Math.max(CAM.minDist, Math.min(CAM.maxDist, dist));
    const scale = dist > 0 ? want / dist : 0;
    if (dist > 0) {
      cam.pos.x = target.x + dx * scale;
      cam.pos.y = target.y + 1.2 + dy * scale;
      cam.pos.z = target.z + dz * scale;
      dist = want;
    } else {
      const fresh = newCamera(target, yaw, pitch);
      cam.pos = fresh.pos; cam.vel = { x: 0, y: 0, z: 0 };
      dist = fresh.dist;
    }
  }
  cam.dist = dist;
  cam.look = lookTarget(target);
  const speed = Math.abs(target.speed || 0);
  const targetFov = Math.min(CAM.maxFov,
    CAM.baseFov + speed * 0.65);
  const fovState = { x: cam.fov, v: cam.fovVel || 0 };
  springStep(fovState, targetFov, 3, h);
  cam.fov = Math.min(CAM.maxFov, fovState.x);
  cam.fovVel = fovState.v;
  return cam;
}

/* ---------- rider legs, two-bone IK ---------- */

// Geometry in trike space: y up, z back, front is -z. The
// hip sits over the saddle, the crank centre ahead and below
// it. Feet stay planted on the pedals; the knee is solved,
// not posed, so the boot never leaves the pedal.
export const RIDER = {
  hipY: 1.14, hipZ: 0.64,
  crankY: 0.62, crankZ: 0.32, crankR: 0.20,
  thigh: 0.46, shin: 0.44
};

export function pedalAt(phase, side) {
  const p = phase + (side < 0 ? 0 : Math.PI);
  return {
    y: RIDER.crankY + Math.sin(p) * RIDER.crankR,
    z: RIDER.crankZ + Math.cos(p) * RIDER.crankR
  };
}

// Solve one leg for a pedal spot. Returns hip and knee
// rotation.x values for the trike meshes (rotation.x tips a
// downward limb toward the front, -z) and the knee flex in
// degrees, 0 straight. Over a full pedal turn the flex runs
// about 52 to 126 degrees with this geometry.
export function solveLeg(pedal) {
  const hip = { y: RIDER.hipY, z: RIDER.hipZ };
  const dz = pedal.z - hip.z;
  const dy = pedal.y - hip.y;
  const d = Math.min(RIDER.thigh + RIDER.shin - 0.001,
    Math.max(0.05, Math.hypot(dz, dy)));
  const uz = dz / Math.hypot(dz, dy);
  const uy = dy / Math.hypot(dz, dy);
  const a = (RIDER.thigh ** 2 - RIDER.shin ** 2 + d ** 2) / (2 * d);
  const h = Math.sqrt(Math.max(0, RIDER.thigh ** 2 - a ** 2));
  // Perpendicular pointing forward and up: the knee leads.
  const knee = {
    z: hip.z + uz * a + uy * h,
    y: hip.y + uy * a - uz * h
  };
  const hipRot = Math.atan2(-(knee.z - hip.z), -(knee.y - hip.y));
  const shinRot = Math.atan2(-(pedal.z - knee.z), -(pedal.y - knee.y));
  const cosI = (RIDER.thigh ** 2 + RIDER.shin ** 2 - d ** 2) /
    (2 * RIDER.thigh * RIDER.shin);
  const flexDeg = 180 - Math.acos(
    Math.max(-1, Math.min(1, cosI))) * 180 / Math.PI;
  return { hipRot, kneeRot: shinRot - hipRot, flexDeg, knee };
}
