// config.js: constants only. Palette, sizes, speeds and thresholds.
// Owns no state and no behaviour. Change a number here, not in logic.
import * as THREE from 'three';

export const R = 10;                 // planet radius before terrain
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
