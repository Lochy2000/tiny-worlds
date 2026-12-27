// sky.js: day and night as continuous numbers.
// Everything visual (sky colour, sun, moonlight, fog, stars, lit
// windows, UI text) lerps from one smooth day factor. There is no
// if (night) switch anywhere; that was a Small Planet bug.
// Pure maths, colours as [r, g, b] in 0..1.

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;
const smooth = (a, b, t) => { const u = clamp01((t - a) / (b - a)); return u * u * (3 - 2 * u); };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const SKY_DAY = hex('#DCE9E4'), SKY_DUSK = hex('#E8B48C'), SKY_NIGHT = hex('#22304A');
// Gradient dome, aligned with the redesigned Small Planet.
const ZEN_DAY = hex('#6FA8C4'), HOR_DAY = hex('#E9DCBB');
const ZEN_DUSK = hex('#7A6A8A'), HOR_DUSK = hex('#E8B48C');
const ZEN_NIGHT = hex('#16223A'), HOR_NIGHT = hex('#2C3E5E');
const FOG_DAY = hex('#DCE9E4'), FOG_NIGHT = hex('#26344C');
const SUN_DAY = hex('#FFF1D6'), SUN_LOW = hex('#FFB37A');
const HEMI_SKY_DAY = hex('#EAF2EE'), HEMI_SKY_NIGHT = hex('#5A6E96');
const HEMI_GND_DAY = hex('#8A7A5F'), HEMI_GND_NIGHT = hex('#33402F');

// sunElev is sin of the sun angle: 1 at noon, -1 at midnight,
// 0 at the horizon. Returns every light and colour the scene needs.
export function skyAt(sunElev, cloudCover = 0) {
  const day = smooth(-0.14, 0.28, sunElev);            // 0 night, 1 day
  const dusk = (1 - Math.abs(clamp01((sunElev + 0.22) / 0.44) * 2 - 1));
  const duskAmt = Math.pow(Math.max(dusk, 0), 1.5) * (sunElev > -0.3 ? 1 : 0);

  let sky = mix3(SKY_NIGHT, SKY_DAY, day);
  sky = mix3(sky, SKY_DUSK, duskAmt * 0.55);
  // Overcast greys the sky towards a flat pale grey-blue.
  sky = mix3(sky, hex('#A9B4B2'), cloudCover * 0.45 * day + cloudCover * 0.15);
  let zenith = mix3(ZEN_NIGHT, ZEN_DAY, day);
  zenith = mix3(zenith, ZEN_DUSK, duskAmt * 0.5);
  zenith = mix3(zenith, hex('#8FA3A8'), cloudCover * 0.5 * day + cloudCover * 0.15);
  let horizon = mix3(HOR_NIGHT, HOR_DAY, day);
  horizon = mix3(horizon, HOR_DUSK, duskAmt * 0.6);
  horizon = mix3(horizon, hex('#B9BDB4'), cloudCover * 0.45 * day + cloudCover * 0.15);

  return {
    day,
    dusk: duskAmt,
    sky,
    zenith,
    horizon,
    fog: mix3(mix3(FOG_NIGHT, FOG_DAY, day), horizon, 0.65),
    fogNear: 55 - cloudCover * 22,
    fogFar: 125 - cloudCover * 45,
    sunColour: mix3(SUN_LOW, SUN_DAY, smooth(0, 0.5, sunElev)),
    sunIntensity: 2.3 * smooth(-0.12, 0.38, sunElev) * (1 - cloudCover * 0.55),
    moonIntensity: 1.05 * smooth(0.12, -0.32, sunElev) * (1 - cloudCover * 0.4),
    hemiSky: mix3(HEMI_SKY_NIGHT, HEMI_SKY_DAY, day),
    hemiGround: mix3(HEMI_GND_NIGHT, HEMI_GND_DAY, day),
    hemiIntensity: 0.55 + day * 0.25,
    starOpacity: smooth(0.02, -0.3, sunElev) * (1 - cloudCover * 0.85),
    windowGlow: smooth(0.18, -0.08, sunElev),
    firefly: smooth(0.05, -0.2, sunElev),
    nightUi: smooth(0.12, -0.12, sunElev) > 0.5
  };
}

// Sun direction for a time of day t in [0,1): 0.25 is sunrise,
// 0.5 noon, 0.75 sunset. The sun crosses east to west with a
// slight southern lean so shadows rake across the hills.
export function sunDirection(t) {
  const a = (t - 0.25) * Math.PI * 2;
  const x = Math.cos(a), y = Math.sin(a), z = 0.38;
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
}
