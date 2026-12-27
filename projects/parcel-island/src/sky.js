// sky.js: pure sky colour maths, same stops as the Small
// Planet redesign. sunFace 1 is midday, 0 is sunset, -1 is
// midnight. One smooth state drives sky, fog, lights, clouds
// and window glow, so the whole cycle cross-fades with
// no switch. Colours are [r, g, b] sRGB, 0 to 1.

function hex(rgb) {
  const n = parseInt(rgb.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function mix(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
export function smoothstep(x, lo, hi) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

// The island cycles on its own, no Day/Dusk/Night buttons.
// One full cycle is 270 seconds, starting in the morning.
// Keyframes are [seconds into the cycle, sunFace]: midday at
// 81, golden hour 135, dusk 159, night 184 to 232, dawn 254,
// back to morning at 270. Cosine easing between keys keeps
// the rate of change smooth at every join.
export const CYCLE_SECONDS = 270;
export const CYCLE_KEYS = [
  [0, 0.45], [81, 0.85], [135, 0.28], [159, 0.02],
  [184, -0.8], [232, -0.8], [254, 0.02], [270, 0.45]
];
export function sunFaceAtCycle(t) {
  if (!Number.isFinite(t)) return CYCLE_KEYS[0][1];
  const ct = ((t % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
  for (let i = 0; i < CYCLE_KEYS.length - 1; i++) {
    const [t0, v0] = CYCLE_KEYS[i];
    const [t1, v1] = CYCLE_KEYS[i + 1];
    if (ct >= t0 && ct <= t1) {
      const u = (ct - t0) / (t1 - t0);
      const eased = 0.5 - 0.5 * Math.cos(u * Math.PI);
      return v0 + (v1 - v0) * eased;
    }
  }
  return CYCLE_KEYS[0][1];
}

const STOPS = {
  zenith:  { day: hex('#7FB2D9'), dusk: hex('#46598C'), night: hex('#16233D') },
  horizon: { day: hex('#F2E3C2'), dusk: hex('#F0A868'), night: hex('#2C3E5E') },
  fog:     { day: hex('#DCE8DC'), dusk: hex('#D9A37E'), night: hex('#24344F') },
  sun:     { day: hex('#FFF1D6'), dusk: hex('#FFB066'), night: hex('#8FA3C8') },
  hemiSky: { day: hex('#BFD9EA'), dusk: hex('#8A7FA8'), night: hex('#5E7396') },
  hemiGnd: { day: hex('#8A7A5F'), dusk: hex('#6E5A4E'), night: hex('#39445A') },
  cloud:   { day: hex('#FBF7EE'), dusk: hex('#F2C49B'), night: hex('#5E6E8C') },
  cloudLo: { day: hex('#B9C6CF'), dusk: hex('#9A7E8C'), night: hex('#3E4C66') }
};

export function skyState(sunFace) {
  const day = smoothstep(sunFace, -0.30, 0.40);
  const night = 1 - day;
  const dusk = Math.exp(-Math.pow(sunFace / 0.22, 2));
  const pick = stop => mix(mix(stop.night, stop.day, day), stop.dusk, dusk * 0.68);
  return {
    day, night, dusk,
    zenith: pick(STOPS.zenith),
    horizon: pick(STOPS.horizon),
    fog: pick(STOPS.fog),
    sunColour: pick(STOPS.sun),
    hemiSky: pick(STOPS.hemiSky),
    hemiGround: pick(STOPS.hemiGnd),
    cloud: pick(STOPS.cloud),
    cloudLow: pick(STOPS.cloudLo),
    sunIntensity: 0.22 + day * 2.4,
    moonIntensity: night * 0.9,
    hemiIntensity: 0.55 + day * 0.45,
    starOpacity: Math.pow(night, 1.6) * 0.95,
    windowGlow: smoothstep(night, 0.35, 0.85),
    beamOpacity: smoothstep(night, 0.45, 0.9) * 0.34
  };
}
