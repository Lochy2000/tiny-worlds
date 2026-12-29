// scale.js: the frozen Tiny Worlds sizes, updated 29 Dec 2026.
// Houses approved at 0.70 of the 28 Dec size, door held at
// 1.40 by 0.50 so the traveller still fits through it.
// Split route judged on the scale sheet: traveller at 0.88,
// props grown to him. Traveller height is the unit, H.
// Every piece imports these numbers. No piece hand-copies a
// size again. Inside matches outside: one house definition
// builds exterior and interior from the same footprint and
// door position. No TARDIS houses.

export const TRAVELLER_MODEL_HEIGHT = 1.47; // unscaled model
export const TRAVELLER_SCALE = 0.88;
export const H = 1.29;                      // traveller height

export const SCALE = Object.freeze({
  travellerScale: TRAVELLER_SCALE,
  travellerHeight: H,
  doorHeight: 1.40,
  doorWidth: 0.50,
  eavesHeight: 1.82,
  ridgeHeight: 2.56,
  houseWidth: 2.89,
  houseDepth: 2.35,
  sofaSeatHeight: 0.39,
  chairSeatHeight: 0.36,
  deskHeight: 0.54,
  dinghyLength: 2.58,
  dinghyBeam: 1.10,
  dinghyMast: 2.06,
  treeHeight: 3.20,
  lampHeight: 1.68,
  fenceHeight: 0.58
});

// Ratios, for checking a new prop against the traveller
// before it is built. Height first, then the rest follows.
export const SCALE_RATIOS = Object.freeze({
  doorHeight: 1.09,
  doorWidth: 0.39,
  eavesHeight: 1.41,
  ridgeHeight: 1.98,
  houseWidth: 2.24,
  houseDepth: 1.82,
  sofaSeatHeight: 0.30,
  chairSeatHeight: 0.28,
  deskHeight: 0.42,
  dinghyLength: 2.00,
  dinghyBeam: 0.85,
  dinghyMast: 1.60,
  treeHeight: 2.48,
  lampHeight: 1.30,
  fenceHeight: 0.45
});
