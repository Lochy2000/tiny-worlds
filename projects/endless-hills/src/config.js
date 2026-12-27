// config.js: constants only. Palette, sizes, speeds, thresholds.
// Pure data, no three.js, so the logic modules can be tested in Node.

export const CHUNK = 28;          // metres per chunk side
export const SEG = 28;            // terrain quads per chunk side (1m grid)
export const RADIUS = 3;          // chunks kept each way: 7 x 7 = 49
export const WATER_Y = 0;         // pond surface height
export const WALK_SPEED = 4.2;    // metres per second, one speed
export const TURN_RATE = 10;      // heading easing, per second
export const JUMP_V = 5.2;
export const GRAVITY = 14;
export const DAY_SECONDS = 240;   // one full day and night
export const PHYS_STEP = 1 / 120; // fixed physics step, any frame rate
export const SNOW_Y = 6.2;        // rain falls as snow above this
export const PLANT_REPEAT = 0.3;  // seconds between held plants
export const CAM_DIST = 10.8;     // camera distance, horizon in frame
export const CAM_MIN = 6.5, CAM_MAX = 17;  // spring distance clamp

export const COL = {
  grassA: '#4A6B3F', grassB: '#6E8B57', grassDry: '#9AA05C',
  sand: '#D9C3A3', rock: '#7A6F63', snow: '#F3EFE6',
  water: '#2E6E7E', brick: '#A63A2A', trunk: '#6B4A2E',
  stone: '#8A8178', ochre: '#C98A1B', ink: '#1A1714', paper: '#F3EFE6'
};
