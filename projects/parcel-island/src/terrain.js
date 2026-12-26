// terrain.js: pure island height maths. One heightAt function
// drives the terrain mesh, the trike grounding, building pads
// and tree placement, so nothing floats or sinks. No three.js.
import { RING_R, ROAD_W, SPURS, DEPOT, POST_OFFICE, CHURCH,
  HOUSES, LIGHTHOUSE, GOLDEN } from './config.js';

export function smoothstep(x, lo, hi) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}
function mix(a, b, t) { return a + (b - a) * t; }
function bump(x, z, cx, cz, height, sigma) {
  const dx = x - cx, dz = z - cz;
  return height * Math.exp(-(dx * dx + dz * dz) / (2 * sigma * sigma));
}
function segDist(x, z, s) {
  const vx = s.x2 - s.x1, vz = s.z2 - s.z1;
  const t = Math.min(1, Math.max(0,
    ((x - s.x1) * vx + (z - s.z1) * vz) / (vx * vx + vz * vz)));
  const dx = x - (s.x1 + vx * t), dz = z - (s.z1 + vz * t);
  return Math.hypot(dx, dz);
}

// Road height rolls gently round the ring so driving has rises
// and dips, but never a wall.
export function roadHeight(x, z) {
  const a = Math.atan2(z, x);
  return 2.3 + Math.sin(a * 3 + 0.7) * 0.55 + Math.sin(a * 7) * 0.18;
}

const PADS = [DEPOT, POST_OFFICE, CHURCH, ...HOUSES].map(p => ({
  x: p.x, z: p.z, h: roadHeight(p.x, p.z) + 0.12, r: 8.5
}));
PADS.push({ x: LIGHTHOUSE.x, z: LIGHTHOUSE.z, h: 8.6, r: 7 });

export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  // Island dome with hills, falling into the sea at the coast.
  let h = 3.4 * Math.exp(-Math.pow(r / 42, 2)) + 1.1;
  h += bump(x, z, LIGHTHOUSE.x, LIGHTHOUSE.z, 6.4, 15);
  h += bump(x, z, GOLDEN.x, GOLDEN.z, 4.6, 13);
  h += bump(x, z, -6, 8, 1.6, 16);
  h += Math.sin(x * 0.11) * Math.cos(z * 0.09) * 0.35;
  h = mix(h, -3.2, smoothstep(r, 50, 66));
  // Building pads sit level. Roads flatten after pads, so a
  // pad near a lane cannot cut a step across it.
  // Building pads sit level.
  for (const p of PADS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r + 5) h = mix(h, p.h, (1 - smoothstep(d, p.r, p.r + 5)) * 0.97);
  }
  // Flatten toward road height near the ring and the spurs.
  const ringD = Math.abs(r - RING_R);
  let roadT = 1 - smoothstep(ringD, ROAD_W / 2, ROAD_W / 2 + 7);
  let roadTarget = roadHeight(x, z);
  for (const s of SPURS) {
    const t = 1 - smoothstep(segDist(x, z, s), 3.4, 9);
    if (t > roadT) {
      roadT = t;
      // The lighthouse lane climbs to its pad instead of
      // flattening to ring height then stepping up a cliff.
      if (s.x2 < 0) {
        const along = Math.min(1, Math.max(0,
          ((x - s.x1) * (s.x2 - s.x1) + (z - s.z1) * (s.z2 - s.z1)) /
          ((s.x2 - s.x1) ** 2 + (s.z2 - s.z1) ** 2)));
        roadTarget = mix(roadHeight(s.x1, s.z1), 8.3,
          along * along * (3 - 2 * along));
      }
    }
  }
  h = mix(h, roadTarget, roadT * 0.96);
  return h;
}

// Drivable surface: terrain, except the harbour quay and dock,
// which are built decks above the water. The trike rides the
// deck height there and does not splash or drag.
export const QUAY = { x1: -8, x2: 8, z1: 45, z2: 57, h: 1.55 };
export const DOCK = { x1: -2.2, x2: 2.2, z1: 57, z2: 66, h: 1.35 };

export function surfaceAt(x, z) {
  if (x >= DOCK.x1 && x <= DOCK.x2 && z >= DOCK.z1 && z <= DOCK.z2) {
    return { h: DOCK.h, kind: 'dock' };
  }
  if (x >= QUAY.x1 && x <= QUAY.x2 && z >= QUAY.z1 && z <= QUAY.z2) {
    return { h: QUAY.h, kind: 'quay' };
  }
  const h = heightAt(x, z);
  return { h, kind: h < 0.25 ? 'water' : isRoad(x, z) ? 'road' : 'grass' };
}

export function isRoad(x, z) {
  const r = Math.hypot(x, z);
  if (Math.abs(r - RING_R) < ROAD_W / 2 + 0.6) return true;
  return SPURS.some(s => segDist(x, z, s) < 3.8);
}

// Seeded random so scatter is the same island every visit.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
