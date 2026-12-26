// sky.js: pure sky colour maths, same stops as the Small
// Planet redesign. sunFace 1 is midday, 0 is sunset, -1 is
// midnight. One smooth state drives sky, fog, lights, clouds
// and window glow, so Day to Dusk to Night cross-fades with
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

export const SKY_TARGETS = { day: 0.8, dusk: 0.02, night: -0.8 };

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
