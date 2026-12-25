// physics.js: gravity and orbits. Pure maths on plain {x, y, z} vectors.
// No three.js, no DOM. The same integrator runs the real planets and the
// predicted aim line, so the line shows where the planet will actually go.

import { SOFTENING, STEP } from './config.js';

export const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const clone = (v) => ({ x: v.x, y: v.y, z: v.z });
export const length = (v) => Math.hypot(v.x, v.y, v.z);
export const add = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const scale = (v, s) => vec(v.x * s, v.y * s, v.z * s);
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

// Newtonian gravity toward the origin, with a small softening length so
// the pull stays finite if a planet skims the centre.
export function accel(pos, mu) {
  const r2 = pos.x * pos.x + pos.y * pos.y + pos.z * pos.z + SOFTENING * SOFTENING;
  const s = -mu / (r2 * Math.sqrt(r2));
  return vec(pos.x * s, pos.y * s, pos.z * s);
}

// One velocity Verlet step. Second order and symplectic, so orbits hold
// their shape over many periods instead of spiralling from numeric error.
export function stepBody(body, mu, dt) {
  const a0 = accel(body.pos, mu);
  body.pos.x += body.vel.x * dt + 0.5 * a0.x * dt * dt;
  body.pos.y += body.vel.y * dt + 0.5 * a0.y * dt * dt;
  body.pos.z += body.vel.z * dt + 0.5 * a0.z * dt * dt;
  const a1 = accel(body.pos, mu);
  body.vel.x += 0.5 * (a0.x + a1.x) * dt;
  body.vel.y += 0.5 * (a0.y + a1.y) * dt;
  body.vel.z += 0.5 * (a0.z + a1.z) * dt;
}

// Specific orbital energy. Negative means bound to the hole.
export function energy(body, mu) {
  const r = Math.max(length(body.pos), 0.001);
  return 0.5 * dot(body.vel, body.vel) - mu / r;
}

export function circularSpeed(r, mu) {
  return Math.sqrt(mu / r);
}

// Run the same integrator ahead of time for the aim line. Stops at the
// horizon or when the planet has clearly left.
export function predictPath(pos, vel, mu, horizon, seconds = 22, dt = STEP) {
  const ghost = { pos: clone(pos), vel: clone(vel) };
  const points = [clone(pos)];
  const steps = Math.floor(seconds / dt);
  for (let i = 0; i < steps; i++) {
    stepBody(ghost, mu, dt);
    if (i % 6 === 5) points.push(clone(ghost.pos));
    const r = length(ghost.pos);
    if (r < horizon || r > 110) break;
  }
  points.push(clone(ghost.pos));
  return points;
}

// How stretched a planet looks near the hole. Capped hard at 1.32x and
// only inside about 0.85 horizon radii of the horizon. The old version
// reached 3.6x and swing-bys turned into carrots.
export const MAX_STRETCH = 1.32;
export function stretchAt(r, horizon) {
  const t = Math.min(1, Math.max(0, 1 - (r - horizon) / (horizon * 0.85)));
  return 1 + (MAX_STRETCH - 1) * t * t;
}

// Merge two planets. Momentum is conserved, volume adds up.
export function mergeBodies(a, b) {
  const mass = a.mass + b.mass;
  const pos = scale(add(scale(a.pos, a.mass), scale(b.pos, b.mass)), 1 / mass);
  const vel = scale(add(scale(a.vel, a.mass), scale(b.vel, b.mass)), 1 / mass);
  const radius = Math.cbrt(a.radius ** 3 + b.radius ** 3);
  return { pos, vel, mass, radius };
}

// Throw speed from drag length. Scaled against the circular orbit
// speed where the planet starts, so the same thumb drag works at any
// camera distance: drag about half the start radius and you are near
// orbit speed, drag the full radius and you are heading for escape.
// The old fixed multiplier meant most phone throws just fell in.
export function aimSpeed(dragLength, startRadius, mu) {
  if (dragLength < 0.001) return 0;
  const vc = circularSpeed(Math.max(startRadius, 1), mu);
  const speed = 1.6 * vc * (1 - Math.exp(-dragLength / (0.55 * Math.max(startRadius, 1))));
  return Math.min(speed, 11);
}
