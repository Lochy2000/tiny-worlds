// height.js: the terrain height function and face colours.
// One heightAt(x, z) is shared by the chunk meshes, the character
// grounding and scatter placement, so they can never disagree.
// Pure maths, no three.js. Colours come back as [r, g, b] in 0..1.
import { WATER_Y } from './config.js';
import { makeNoise } from './noise.js';

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const GRASS_A = hex('#4A6B3F'), GRASS_B = hex('#6E8B57');
const GRASS_DRY = hex('#9AA05C'), SAND = hex('#D9C3A3');
const ROCK = hex('#7A6F63'), SNOW = hex('#F3EFE6');
const MUD = hex('#8A7A5F');

const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
const smooth = (a, b, t) => { const u = clamp01((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function makeTerrain(seed) {
  const n = makeNoise(seed);
  const n2 = makeNoise(seed ^ 0x9E3779B9);

  // Rolling hills from a low-frequency fbm, a ridged term for the
  // occasional high shoulder, and a fine octave so slopes are not
  // billiard smooth. A gentle meadow is blended in around spawn so
  // the first view is kind. Heights land roughly in [-2.5, 11].
  function heightAt(x, z) {
    const hills = n.fbm(x * 0.011, z * 0.011, 4);            // -1..1
    const ridge = 1 - Math.abs(n2.fbm(x * 0.006 + 40, z * 0.006 - 17, 3));
    const detail = n.fbm(x * 0.09 + 90, z * 0.09 + 31, 2);
    let h = 0.1 + hills * 5.0 + Math.pow(Math.max(ridge, 0), 3) * 5.5 + detail * 0.45;
    const dSpawn = Math.hypot(x, z);
    const meadow = smooth(6, 26, dSpawn);
    h = 1.1 + (h - 1.1) * (0.25 + 0.75 * meadow);
    return h;
  }

  // Slope as rise over run, from central differences. 0 is flat,
  // 1 is 45 degrees.
  function slopeAt(x, z) {
    const e = 0.6;
    const dx = heightAt(x + e, z) - heightAt(x - e, z);
    const dz = heightAt(x, z + e) - heightAt(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }

  // Face colour by height and slope, with a dry-grass patch noise
  // so meadows are not one flat green. vary is a stable per-face
  // hash in [0,1) for a slight brightness jitter.
  function colourAt(x, z, h, slope, vary) {
    let c;
    const patch = n2.fbm(x * 0.03 + 7, z * 0.03 - 3, 2) * 0.5 + 0.5;
    c = mix3(GRASS_A, GRASS_B, clamp01(h / 5 + 0.25));
    c = mix3(c, GRASS_DRY, smooth(0.62, 0.85, patch) * 0.55);
    c = mix3(c, SAND, smooth(0.55, 0.12, h - WATER_Y));       // shore
    c = mix3(c, MUD, smooth(0.05, -0.7, h - WATER_Y));        // pond bed
    c = mix3(c, ROCK, smooth(0.55, 0.95, slope));             // steep
    c = mix3(c, SNOW, smooth(7.2, 8.6, h) * (1 - smooth(0.8, 1.2, slope)));
    const j = 0.96 + vary * 0.08;
    return [c[0] * j, c[1] * j, c[2] * j];
  }

  return { heightAt, slopeAt, colourAt };
}
