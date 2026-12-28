// scale.js: the frozen Tiny Worlds sizes, 28 Dec 2026.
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
  doorHeight: 1.55,
  doorWidth: 0.58,
  eavesHeight: 2.20,
  ridgeHeight: 3.10,
  houseWidth: 4.13,
  houseDepth: 3.35,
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
  doorHeight: 1.20,
  doorWidth: 0.45,
  eavesHeight: 1.70,
  ridgeHeight: 2.40,
  houseWidth: 3.20,
  houseDepth: 2.60,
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
