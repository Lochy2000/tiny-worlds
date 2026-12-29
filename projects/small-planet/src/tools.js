// tools.js: Raise, plus jump. Pressing Raise uses it
// straight away: 1 on PC, tap or hold on touch. Plant and
// Rain were removed 29 Dec 2026 as screen clutter while the
// piece moves desktop first.
import { S } from './state.js';
import { updateTerrain } from './planet.js';
import { seatInstanced, seatPlaced } from './scatter.js';
import { char } from './character.js';
import { caption } from './ui.js';
import { RAISE_REBUILD_DELTA } from './movement.js';
import { blip } from './audio.js';

export function jump() {
  if (S.sailing) { caption('Not from the boat.'); return; }
  if (!char.grounded) return;
  char.grounded = false;
  char.jumpV = 3.4;
  blip(300, 0.14, 0.04);
}

export function applyTool(name) {
  if (name !== 'raise') return false;
  if (S.sailing) { caption('Not from the boat.'); return false; }
  startRaise();
  return true;
}
export function toolPressStart(name) { applyTool(name); }
export function toolPressEnd(name) {
  if (name === 'raise') endRaise();
}

// Raise grows a gaussian bump under the character. One bump per
// hold, amplitude grows while held, capped so hills stay hills.
// Terrain and everything seated on it recompute from heightAt,
// so the character and nearby trees ride the hill up.
let lastBuiltAmp = 0;
function rebuildRaised() {
  updateTerrain();
  for (const entry of S.instanced) seatInstanced(entry);
  seatPlaced();
  lastBuiltAmp = S.activeBump ? S.activeBump.amp : 0;
}
export function startRaise() {
  S.raiseHeld = true;
  // A quick tap still leaves a small mound.
  updateRaise(0.12);
}
export function endRaise() {
  if (!S.raiseHeld) return;
  S.raiseHeld = false;
  if (S.activeBump && S.activeBump.amp !== lastBuiltAmp) rebuildRaised();
  S.activeBump = null;
}
export function updateRaise(dt) {
  if (!S.raiseHeld) { S.activeBump = null; return; }
  if (!S.activeBump) {
    S.activeBump = { dir: char.dir.clone(), amp: 0, radius: 0.16 };
    S.bumps.push(S.activeBump);
    lastBuiltAmp = 0;
    caption('Raising ground.');
  }
  if (S.activeBump.amp < 1.1) {
    S.activeBump.amp = Math.min(1.1, S.activeBump.amp + dt * 0.45);
    // Terrain rebuild is the expensive part. At 120 physics
    // steps a second it only needs redoing when the hill has
    // grown by a visible amount.
    if (S.activeBump.amp - lastBuiltAmp >= RAISE_REBUILD_DELTA) {
      rebuildRaised();
    }
  }
}
