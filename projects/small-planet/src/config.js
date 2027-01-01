// config.js: constants only. Palette, sizes, speeds and thresholds.
// Owns no state and no behaviour. Change a number here, not in logic.
import * as THREE from 'three';

// Bigger world, 1 Jan 2027. Radius 16 is the build: surface
// area 2.56x the old radius-10 planet, lap about 46 seconds
// at walk speed instead of 29. ?radius=13 and ?radius=20
// stay behind the query for comparison, no switcher on
// screen. Houses, boat, traveller and camera distances are
// physical units and do not scale with R. Angles that meant
// a physical distance at radius 10 convert through
// angleForUnits, so village spacing and pickup reach stay
// the same size in the world at any radius.
export function resolveRadius(search) {
  try {
    const v = Number(new URLSearchParams(search || '').get('radius'));
    if ([13, 16, 20].includes(v)) return v;
  } catch (e) { /* Node harness has no location */ }
  return 16;
}
export const R = resolveRadius(
  typeof location !== 'undefined' ? location.search : '');
export const WORLD_SCALE = R / 10;
export const AREA_SCALE = WORLD_SCALE * WORLD_SCALE;
export const angleForUnits = units => units / R;
export const scaledCount = (base, cap = Infinity) =>
  Math.min(cap, Math.round(base * AREA_SCALE));
export const SEA = 0;                // terrain height of sea level
export const SUN_BASE = new THREE.Vector3(1, 0.45, 0.35).normalize();
// SUN_DIR is mutated in place by the day cycle (movement.js).
// Shader uniforms hold this same vector, so they follow for free.
export const SUN_DIR = SUN_BASE.clone();
export const COL = {
  grassA: new THREE.Color('#4A6B3F'), grassB: new THREE.Color('#71915A'),
  sand: new THREE.Color('#D9C3A3'), rock: new THREE.Color('#7A6F63'),
  snow: new THREE.Color('#F3EFE6'), ocean: new THREE.Color('#2E6E7E'),
  brick: new THREE.Color('#A63A2A'), trunk: new THREE.Color('#6B4A2E'),
  stone: new THREE.Color('#8A8178')
};

export const BOARD_H = -0.2;         // wade this deep and you are sailing
export const SHORE_H = -0.05;        // sail this shallow and you step off
export const WALK_SPEED = 3.0;       // one walk speed, no run modifier
export const SAIL_MAX_SPEED = 3.2;
export const STONE_COUNT = 5;
