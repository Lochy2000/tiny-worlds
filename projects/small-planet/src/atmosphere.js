// atmosphere.js: pure sky and terrain colour maths for stage 1 of
// the redesign. No three.js, no DOM, so the Node harness can import
// it and measure the day to dusk to night transition directly.
// Colours are [r, g, b] in sRGB, 0 to 1. Callers convert.

export const CLOUD_COUNT = 16;
export const FOG_DENSITY = 0.0105;

// No Day, Dusk and Night buttons any more. The sun cycles on
// its own over DAY_PERIOD seconds (movement.js) and skyState
// reads sunFace, char.dir dot SUN_DIR, as it always did.

function hex(rgb) {
  const n = parseInt(rgb.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function mix(a, b, t) {
  return a.map((v, i) => v + (b[i] - v) * t);
}
export function smoothstep(x, lo, hi) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

// Sky stops. Day is a soft blue zenith over a warm cream horizon,
// never flat white. Dusk goes amber at the horizon under indigo.
// Night stays a readable deep blue, not black.
const STOPS = {
  zenith:  { day: hex('#7FB2D9'), dusk: hex('#46598C'), night: hex('#16233D') },
  horizon: { day: hex('#F2E3C2'), dusk: hex('#F0A868'), night: hex('#2C3E5E') },
  below:   { day: hex('#C9D8CE'), dusk: hex('#8A6A72'), night: hex('#1B2942') },
  fog:     { day: hex('#DCE8DC'), dusk: hex('#D9A37E'), night: hex('#24344F') },
  sun:     { day: hex('#FFF1D6'), dusk: hex('#FFB066'), night: hex('#8FA3C8') },
  hemiSky: { day: hex('#BFD9EA'), dusk: hex('#8A7FA8'), night: hex('#5E7396') },
  hemiGnd: { day: hex('#8A7A5F'), dusk: hex('#6E5A4E'), night: hex('#39445A') },
  cloud:   { day: hex('#FBF7EE'), dusk: hex('#F2C49B'), night: hex('#5E6E8C') },
  cloudLo: { day: hex('#B9C6CF'), dusk: hex('#9A7E8C'), night: hex('#3E4C66') },
  oceanSky:{ day: hex('#A8CCDC'), dusk: hex('#E8A878'), night: hex('#2A3E5C') }
};

// One smooth state from sunFace. Day factor and a dusk band centred
// on the horizon drive every colour and intensity, so walking round
// the planet cross-fades with no switch anywhere. The harness
// samples this every 0.01 of sunFace and checks the largest step.
export function skyState(sunFace) {
  const day = smoothstep(sunFace, -0.30, 0.40);
  const night = 1 - day;
  const dusk = Math.exp(-Math.pow(sunFace / 0.22, 2));
  const pick = stop => mix(mix(stop.night, stop.day, day), stop.dusk, dusk * 0.68);
  return {
    day, night, dusk,
    zenith: pick(STOPS.zenith),
    horizon: pick(STOPS.horizon),
    below: pick(STOPS.below),
    fog: pick(STOPS.fog),
    sunColour: pick(STOPS.sun),
    hemiSky: pick(STOPS.hemiSky),
    hemiGround: pick(STOPS.hemiGnd),
    cloud: pick(STOPS.cloud),
    cloudLow: pick(STOPS.cloudLo),
    oceanSky: pick(STOPS.oceanSky),
    sunIntensity: 0.25 + day * 2.35,
    moonIntensity: night * 1.05,
    hemiIntensity: 0.62 + day * 0.38,
    fillIntensity: 0.18 + day * 0.30,
    starOpacity: Math.pow(night, 1.6) * 0.95,
    foamDay: 0.35 + 0.65 * day,
    oceanDay: day,
    duskGlow: dusk
  };
}

// Terrain colour, biomes pass 1 Jan 2027. Each biome has
// two ground tones; the per-face jitter picks between them
// with a steepened probability mix, so a meadow face is
// mostly one tone or the other, not a flat average, and
// borders read as noisy dither over the 1.5 to 3 units the
// biome weights take to cross. Slope turns to rock (rust
// in dry country, blue-grey in cold, mossy in lush), the
// shore turns to sand, snow drops low in cold country and
// patches there even on gentle ground.
export const BIOME_GROUND = {
  meadow: [hex('#79B657'), hex('#A8C86B')],
  dry: [hex('#D9B36C'), hex('#C48B4A')],
  lush: [hex('#3E7D4E'), hex('#2F6245')],
  cold: [hex('#DDE8EC'), hex('#B9CED8')]
};
const TERRAIN = {
  sand: hex('#D9C3A3'), wetSand: hex('#BFA37E'),
  rock: hex('#7A6F63'), rockDry: hex('#9A6A4A'),
  rockCold: hex('#7E8B94'), rockLush: hex('#5E6B55'),
  snow: hex('#F3EFE6'), seabed: hex('#2E6E7E'),
  heather: hex('#8A6E7E'), dryGrass: hex('#B7A15E')
};
export function biomeWeights(biome) {
  if (!biome) return { meadow: 1, dry: 0, lush: 0, cold: 0 };
  const dry = biome.dry || 0, lush = biome.lush || 0;
  const cold = biome.cold || 0;
  const meadow = biome.meadow !== undefined ? biome.meadow
    : Math.max(0, 1 - Math.max(dry, lush, cold));
  const total = meadow + dry + lush + cold || 1;
  return { meadow: meadow / total, dry: dry / total,
    lush: lush / total, cold: cold / total };
}
export function terrainColour(h, slope, jitter, biome) {
  const w = biomeWeights(biome);
  // Steepened jitter: probability mix between the pair.
  const pick = smoothstep(jitter, 0.32, 0.68);
  let c = [0, 0, 0];
  for (const name of ['meadow', 'dry', 'lush', 'cold']) {
    if (!w[name]) continue;
    const tone = mix(BIOME_GROUND[name][0],
      BIOME_GROUND[name][1], pick);
    c = c.map((v, i) => v + tone[i] * w[name]);
  }
  // Heather flecks on cold high ground, dry grass on warm
  // high meadow: small accents, never a fifth biome.
  c = mix(c, TERRAIN.heather,
    w.cold * smoothstep(h, 0.35, 0.75) * smoothstep(jitter, 0.7, 0.95) * 0.35);
  c = mix(c, TERRAIN.dryGrass,
    w.meadow * smoothstep(h, 0.55, 0.9) * 0.35);
  // Shore sand, wet at the waterline. Cold shores stay
  // pale gravel instead of warm sand.
  const shoreSand = mix(TERRAIN.sand, hex('#C9CFD2'), w.cold * 0.7);
  c = mix(shoreSand, c, smoothstep(h, 0.03, 0.26));
  c = mix(TERRAIN.wetSand, c, smoothstep(h, -0.06, 0.05));
  // Slope and height rock, tinted by biome.
  let rock = TERRAIN.rock;
  rock = mix(rock, TERRAIN.rockDry, w.dry * 0.75);
  rock = mix(rock, TERRAIN.rockCold, w.cold * 0.75);
  rock = mix(rock, TERRAIN.rockLush, w.lush * 0.6);
  const rockiness = Math.max(smoothstep(slope, 0.36, 0.70),
    smoothstep(h, 0.82, 1.05) * (1 - w.cold * 0.5));
  c = mix(c, rock, rockiness);
  // Snow: high everywhere, low and patchy in cold country.
  // Jitter breaks the line into patches, slope sheds it.
  const snowLine = 1.04 - w.cold * 0.62 - w.lush * 0.06;
  const patch = 0.82 + 0.18 * smoothstep(jitter, 0.25, 0.8);
  c = mix(c, TERRAIN.snow,
    smoothstep(h, snowLine, snowLine + 0.24) * patch *
    (1 - smoothstep(slope, 0.72, 1.05) * 0.65));
  if (h < -0.08) {
    c = mix(c, TERRAIN.seabed, smoothstep(-h, 0.08, 0.55) * 0.55);
  }
  return c;
}

// Per-instance colour variation: scale a base colour by a seeded
// factor and nudge it warm or cool, so instanced trees and rocks
// stop reading as one flat stamp repeated.
export function varyColour(base, rand) {
  const f = 0.86 + rand() * 0.28;
  const warm = (rand() - 0.5) * 0.05;
  return [
    Math.min(1, base[0] * f + warm),
    Math.min(1, base[1] * f),
    Math.min(1, base[2] * f - warm)
  ];
}
export function hexColour(rgb) { return hex(rgb); }
