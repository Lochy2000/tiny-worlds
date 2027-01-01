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

// Terrain colour with blended bands instead of hard steps. Sand
// fades into grass, grass into rock on steep or high ground, rock
// into snow. Jitter varies the grass so faces do not read flat.
const TERRAIN = {
  sand: hex('#D9C3A3'), grassA: hex('#4A6B3F'), grassB: hex('#71915A'),
  dry: hex('#9AA05E'), rock: hex('#7A6F63'), snow: hex('#F3EFE6'),
  seabed: hex('#2E6E7E'),
  // Biome ground, 1 Jan 2027. Same family, different jobs:
  // dry country goes ochre, wet country deepens, cold
  // country pales toward blue-green. Blended by weight so
  // regions melt into each other, no hard borders.
  dryGround: hex('#B49A5E'), lushGround: hex('#3E6B45'),
  coldGround: hex('#7E9683'), heather: hex('#8A6E7E')
};
export function terrainColour(h, slope, jitter, biome) {
  let c = mix(TERRAIN.grassA, TERRAIN.grassB, jitter);
  if (biome) {
    c = mix(c, TERRAIN.dryGround, (biome.dry || 0) * 0.62);
    c = mix(c, TERRAIN.lushGround, (biome.lush || 0) * 0.55);
    c = mix(c, TERRAIN.coldGround, (biome.cold || 0) * 0.58);
    c = mix(c, TERRAIN.heather,
      (biome.cold || 0) * smoothstep(h, 0.35, 0.7) * 0.28);
  }
  c = mix(c, TERRAIN.dry, smoothstep(h, 0.55, 0.85) * 0.45);
  c = mix(TERRAIN.sand, c, smoothstep(h, 0.02, 0.27));
  const rockiness = Math.max(smoothstep(slope, 0.38, 0.72),
    smoothstep(h, 0.78, 1.02));
  c = mix(c, TERRAIN.rock, rockiness);
  c = mix(c, TERRAIN.snow, smoothstep(h,
    1.02 - (biome ? (biome.cold || 0) * 0.34 : 0), 1.28) *
    (1 - smoothstep(slope, 0.75, 1.1) * 0.6));
  if (h < -0.08) c = mix(c, TERRAIN.seabed, smoothstep(-h, 0.08, 0.55) * 0.55);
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
