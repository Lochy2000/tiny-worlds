// movement.js: walking, heading and jumping on the heightfield.
// Pure state stepping, no three.js, so tests can hold W for ten
// seconds and measure the path.
//
// The circling lesson from Small Planet: if the desired direction
// is recomputed from the camera every frame while the camera
// follows the heading, the target rotates with the character and
// they run in circles. Here the camera yaw only changes when the
// player drags it, never from the heading, so the target direction
// is recomputed from the held input every step: sweeping a held
// stick round turns the target with it, no release needed, and
// dragging the camera while holding steers by the drag amount
// because the yaw itself moved. The walked direction eases toward
// the target, so turns arc instead of snapping.
//
// The old code captured one direction and only recaptured when the
// input jumped more than 0.35 between two steps. Keys jump, a
// thumb sweeping a stick does not, so on the phone the direction
// stayed locked until the stick went back to centre and started
// again (Lochlann, 28 Dec 2026).
import { WALK_SPEED, TURN_RATE, JUMP_V, GRAVITY, WATER_Y, PHYS_STEP, CAM_MIN, CAM_MAX } from './config.js';

export function createMover(x = 0, z = 0) {
  return {
    x, z, y: 0, vy: 0, grounded: true,
    heading: Math.PI,        // facing -z at spawn (towards the view)
    speed: 0,                // current ground speed, eased
    dirX: 0, dirZ: -1,       // walked direction, eased
    tDirX: 0, tDirZ: -1,     // target direction from held input
    distance: 0, idleTime: 0, moving: false, landed: 0
  };
}

// Camera basis on the ground. camYaw 0 puts the camera at +z
// looking towards -z, so forward is (0,-1) and right is (+1,0).
// A is left, D is right.
export function inputDirection(ix, iz, camYaw) {
  const s = Math.sin(camYaw), c = Math.cos(camYaw);
  const fx = -s, fz = -c;        // forward, away from camera
  const rx = c, rz = -s;         // right
  let dx = fx * iz + rx * ix;
  let dz = fz * iz + rz * ix;
  const len = Math.hypot(dx, dz) || 1;
  return [dx / len, dz / len];
}

const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// input: { ix, iz } with iz +1 for W, ix +1 for D, already
// normalised-ish. camYawDelta is kept for the caller's sake but no
// longer needed: camYaw already includes the drag, so recomputing
// the target from it steers by exactly the drag amount.
export function stepMover(m, input, camYaw, camYawDelta, dt, heightAt) {
  const mag = Math.hypot(input.ix, input.iz);
  const active = mag > 0.12;                 // stick deadzone
  m.moving = active;
  m.landed = 0;

  if (active) {
    // Target follows the held input continuously, every step.
    [m.tDirX, m.tDirZ] = inputDirection(input.ix, input.iz, camYaw);
    // Eased steering: the walked direction turns toward the
    // target instead of snapping, so a swept stick arcs round.
    // Frame-rate independent, runs in the fixed step. From rest
    // there is nothing to arc from, so start straight at the
    // target (spawn direction is fixed, camera yaw is not).
    if (m.speed < 0.25) { m.dirX = m.tDirX; m.dirZ = m.tDirZ; }
    const cur = Math.atan2(m.dirX, m.dirZ);
    const wantDir = Math.atan2(m.tDirX, m.tDirZ);
    const turned = cur + wrapAngle(wantDir - cur) * (1 - Math.exp(-9 * dt));
    m.dirX = Math.sin(turned); m.dirZ = Math.cos(turned);
    m.idleTime = 0;
  } else {
    m.idleTime += dt;
  }

  // Speed eases in and out, proportional to stick deflection past
  // the deadzone: centre stops, half stick is about half speed,
  // full stick (or any key) is WALK_SPEED. Wading slows you down.
  const groundH = heightAt(m.x, m.z);
  const wading = groundH < WATER_Y - 0.05;
  const deflect = Math.min(1, Math.max(0, (mag - 0.12) / 0.88));
  const target = active ? WALK_SPEED * deflect * (wading ? 0.55 : 1) : 0;
  const ease = 1 - Math.exp(-8 * dt);          // frame-rate independent
  m.speed += (target - m.speed) * ease;
  if (!active && m.speed < 0.02) m.speed = 0;

  if (m.speed > 0) {
    const step = m.speed * dt;
    m.x += m.dirX * step;
    m.z += m.dirZ * step;
    m.distance += step;
    // Heading turns towards the walked direction, shortest way.
    const want = Math.atan2(m.dirX, m.dirZ);
    m.heading += wrapAngle(want - m.heading) * (1 - Math.exp(-TURN_RATE * dt));
  }

  // Vertical: stand on the heightfield, jump with plain gravity.
  const floor = heightAt(m.x, m.z);
  if (!m.grounded) {
    m.vy -= GRAVITY * dt;
    m.y += m.vy * dt;
    if (m.y <= floor) {
      m.landed = Math.min(1, Math.abs(m.vy) / 7);
      m.y = floor; m.vy = 0; m.grounded = true;
    }
  } else {
    m.y = floor;
  }
  return m;
}

export function jump(m) {
  if (!m.grounded) return false;
  m.grounded = false;
  m.vy = JUMP_V;
  m.idleTime = 0;
  return true;
}

// Fixed-step accumulator: physics always steps at PHYS_STEP, so
// 30, 60 and 120 fps walk the same distance. Frame time is
// clamped and the step count capped, so a hitch cannot spiral.
export function createStepper() { return { acc: 0 }; }
export function advanceStepper(s, frameDt, stepFn) {
  if (!Number.isFinite(frameDt) || frameDt < 0) frameDt = 0;
  s.acc += Math.min(frameDt, 0.1);
  let steps = 0;
  while (s.acc >= PHYS_STEP && steps < 12) {
    stepFn(PHYS_STEP);
    s.acc -= PHYS_STEP;
    steps++;
  }
  if (steps === 12) s.acc = 0;
  return steps;
}

// Camera spring, plain numbers so Node can measure it. Critically
// damped: accel = (desired - pos) * k - vel * c. The sign matters:
// flipped, the camera pushes itself away until the world is gone
// (the Parcel Island black screen). Distance from the look target
// is hard-clamped, height and look offset too, and a non-finite
// state re-snaps to the desired framing.
export function createCameraSpring(x, y, z) {
  return { x, y, z, vx: 0, vy: 0, vz: 0 };
}
export function stepCameraSpring(cam, desired, target, dt) {
  const k = 38, c = 2 * Math.sqrt(k);
  const finite = [cam.x, cam.y, cam.z, cam.vx, cam.vy, cam.vz,
    desired[0], desired[1], desired[2]].every(Number.isFinite);
  if (!finite) {
    cam.x = desired[0]; cam.y = desired[1]; cam.z = desired[2];
    cam.vx = cam.vy = cam.vz = 0;
    return cam;
  }
  const sub = Math.max(1, Math.ceil(dt / PHYS_STEP));
  const h = dt / sub;
  for (let i = 0; i < sub; i++) {
    cam.vx += ((desired[0] - cam.x) * k - cam.vx * c) * h;
    cam.vy += ((desired[1] - cam.y) * k - cam.vy * c) * h;
    cam.vz += ((desired[2] - cam.z) * k - cam.vz * c) * h;
    cam.x += cam.vx * h; cam.y += cam.vy * h; cam.z += cam.vz * h;
  }
  // Clamp distance from the look target and height above it.
  let dx = cam.x - target[0], dy = cam.y - target[1], dz = cam.z - target[2];
  const dist = Math.hypot(dx, dy, dz) || 1;
  const clamped = Math.min(CAM_MAX, Math.max(CAM_MIN, dist));
  if (clamped !== dist) {
    const s = clamped / dist;
    cam.x = target[0] + dx * s; cam.y = target[1] + dy * s; cam.z = target[2] + dz * s;
  }
  cam.y = Math.min(target[1] + 14, Math.max(target[1] - 1, cam.y));
  return cam;
}
