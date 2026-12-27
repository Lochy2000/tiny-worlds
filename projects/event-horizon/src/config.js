// config.js: constants only. Palette, sizes, physics numbers.
// Pure data, no three.js, so the logic modules can be tested in Node.

export const MU = 260;            // gravitational parameter of the hole
// Small on purpose. At 0.35 the softened force bent tight ellipses
// into flower shapes, about 5 degrees of precession per orbit.
// At 0.08 it is under half a degree. The harness measures both.
export const SOFTENING = 0.08;
export const HORIZON = 2.2;       // event horizon radius at starting mass
export const DISC_INNER = 2.6;    // close to the shadow, so disc and arcs merge at the sides
export const DISC_OUTER = 10.2;
export const ESCAPE_R = 95;       // past this a planet has left for good
export const STEP = 1 / 240;      // fixed physics step, seconds
export const MAX_PLANETS = 40;

// Gravity and time are sliders, not cycle buttons (declutter pass
// 27 Dec 2026). G and T nudge by the nudge amount and wrap round.
export const GRAVITY_SLIDER = { min: 0.50, max: 1.80, step: 0.05, value: 1.00, nudge: 0.15 };
export const TIME_SLIDER = { min: 0.25, max: 3.00, step: 0.25, value: 1.00, nudge: 0.25 };
// Sliders dim when left alone, hint fades, both wake on use.
export const SLIDER_DIM_OPACITY = 0.42;
export const SLIDER_DIM_MS = 3500;
export const HINT_FADE_MS = 5000;

export function nudgeSlider(value, spec) {
  const next = Math.round((value + spec.nudge) * 100) / 100;
  return next > spec.max + 1e-9 ? spec.min : next;
}

export const TYPES = {
  rocky:  { label: 'Rocky',  radius: 0.55, mass: 1.0, colour: '#C98A1B', accent: '#8A5A2B' },
  ocean:  { label: 'Ocean',  radius: 0.72, mass: 1.4, colour: '#2E6E7E', accent: '#6E8B57' },
  ringed: { label: 'Ringed', radius: 0.64, mass: 1.2, colour: '#D9C3A3', accent: '#A63A2A' },
  moon:   { label: 'Moon',   radius: 0.34, mass: 0.4, colour: '#F3EFE6', accent: '#8A8178' }
};
export const TYPE_KEYS = ['rocky', 'ocean', 'ringed', 'moon'];

// Where the character sits. Close enough to stay in a portrait frame
// at the fitted camera distance. framing.js and the harness check it.
export const CHARACTER_POS = { x: -10.2, y: -5.4, z: 2.6 };
export const CHARACTER_SCALE = 1.2;

export const COL = {
  sky: '#121826', ink: '#1A1714', paper: '#F3EFE6',
  ochre: '#C98A1B', brick: '#A63A2A', teal: '#2E6E7E',
  green: '#6E8B57', sand: '#D9C3A3', stone: '#8A8178'
};
