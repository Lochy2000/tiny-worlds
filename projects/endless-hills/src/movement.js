// movement.js: walking, heading and jumping on the heightfield.
// Pure state stepping, no three.js, so tests can hold W for ten
// seconds and measure the path.
//
// The circling lesson from Small Planet: if the desired direction
// is recomputed from the camera every frame while the camera
// follows the heading, the target rotates with the character and
// they run in circles. Here a held input captures ONE world
// direction when it starts or changes. It is only steered when the
// player drags the camera, by exactly the drag amount.
import { WALK_SPEED, TURN_RATE, JUMP_V, GRAVITY, WATER_Y } from './config.js';

export function createMover(x = 0, z = 0) {
  return {
    x, z, y: 0, vy: 0, grounded: true,
    heading: Math.PI,        // facing -z at spawn (towards the view)
    speed: 0,                // current ground speed, eased
    dirX: 0, dirZ: -1,       // captured world direction
    lastIx: 0, lastIz: 0,    // last input vector, to spot changes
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
// normalised-ish. camYawDelta: how far the player dragged the
// camera this frame (steering while holding a key).
export function stepMover(m, input, camYaw, camYawDelta, dt, heightAt) {
  const active = Math.hypot(input.ix, input.iz) > 0.12;
  m.moving = active;
  m.landed = 0;

  if (active) {
    const changed = Math.abs(input.ix - m.lastIx) > 0.35 ||
                    Math.abs(input.iz - m.lastIz) > 0.35;
    if (changed || (m.lastIx === 0 && m.lastIz === 0)) {
      [m.dirX, m.dirZ] = inputDirection(input.ix, input.iz, camYaw);
    } else if (camYawDelta) {
      // Dragging the camera while holding steers the captured
      // direction by the same amount, nothing more.
      const c = Math.cos(camYawDelta), s = Math.sin(camYawDelta);
      const dx = m.dirX * c - m.dirZ * s;
      const dz = m.dirX * s + m.dirZ * c;
      m.dirX = dx; m.dirZ = dz;
    }
    m.idleTime = 0;
  } else {
    m.idleTime += dt;
  }
  m.lastIx = input.ix; m.lastIz = input.iz;

  // Speed eases in and out. Wading slows you down.
  const groundH = heightAt(m.x, m.z);
  const wading = groundH < WATER_Y - 0.05;
  const target = active ? WALK_SPEED * (wading ? 0.55 : 1) : 0;
  const ease = 1 - Math.exp(-8 * dt);          // frame-rate independent
  m.speed += (target - m.speed) * ease;
  if (!active && m.speed < 0.02) m.speed = 0;

  if (m.speed > 0) {
    const step = m.speed * dt;
    m.x += m.dirX * step;
    m.z += m.dirZ * step;
    m.distance += step;
    // Heading turns towards the captured direction, shortest way.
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
