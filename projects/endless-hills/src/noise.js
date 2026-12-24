// noise.js: seeded random numbers and 2D value noise.
// Pure functions of seed and position. Knows nothing about hills.

// mulberry32: tiny deterministic PRNG. Same seed, same hills.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash two integers and a seed to a stable number in [0, 1).
// Used for per-chunk scatter and per-face colour variation, where a
// stream PRNG would depend on visit order. This does not.
export function hash2(seed, x, y) {
  let h = seed >>> 0;
  h = Math.imul(h ^ (x | 0), 0x27D4EB2D);
  h = Math.imul(h ^ (y | 0), 0x165667B1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85EBCA6B);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// Value noise in 2D. Each integer lattice point gets a random value
// from the permutation table; between points we interpolate with a
// smoothstep curve so the slope is continuous at cell borders.
// Output is roughly [-1, 1].
export function makeNoise(seed) {
  const rand = mulberry32(seed);
  const perm = new Uint8Array(512);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) vals[i] = rand() * 2 - 1;
  const at = (x, y) => vals[perm[(x & 255) + perm[y & 255]]];
  const smooth = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;

  function noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    return lerp(
      lerp(at(xi, yi), at(xi + 1, yi), u),
      lerp(at(xi, yi + 1), at(xi + 1, yi + 1), u), v);
  }

  // Fractal sum: octaves at double frequency, half weight. Big
  // shapes from the first octave, detail from the rest.
  function fbm(x, y, octaves) {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * freq, y * freq);
      norm += amp; amp *= 0.5; freq *= 2.03;
    }
    return sum / norm;
  }

  return { noise, fbm };
}
