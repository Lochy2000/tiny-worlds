// ui.js: DOM text only. Captions, counters, hints, menu labels,
// Sail visibility and the Rain button lit state. No game logic
// here; callers decide what the text says.

import { S } from './state.js';

export const BUILD_MARKER = 'small-planet-declutter-2026-12-27';

const captionEl = document.getElementById('caption');
let captionTimer = 0;
export function caption(text) {
  captionEl.textContent = text;
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { captionEl.textContent = ''; }, 3400);
}
export function setHint(text) {
  document.getElementById('hint').textContent = text;
}
// Hints name the controls for the device in hand. The marker
// rides in the hint so a deployed build can be told from a
// cached one in fetched page text, then the hint fades away.
export const PC_HINT = 'WASD to walk. 1 Plant, 2 Raise, 3 Rain. ' +
  'Space to jump. Drag to look. ' + BUILD_MARKER;
export const TOUCH_HINT = 'Stick to walk. Tap Plant, Raise or Rain. ' +
  'Wade in to sail. ' + BUILD_MARKER;
export const SAIL_HINT = 'Sailing. Steer with WASD or the stick. ' +
  'Run aground to step off.';
let hintFadeTimer = 0;
export function scheduleHintFade() {
  clearTimeout(hintFadeTimer);
  hintFadeTimer = setTimeout(() => {
    document.getElementById('hint').classList.add('faded');
  }, 5500);
}
export function setSeedLabel(seed) {
  document.getElementById('seedLabel').textContent = seed;
}
export function setStonesLabel(found, total) {
  document.getElementById('stones').textContent = 'Stones ' + found + ' / ' + total;
}
// Rain is a toggle, so its button stays lit while rain falls.
// Plant and Raise act on press and show no selected state.
export function setRainActive(active) {
  const btn = document.querySelector('#tools button[data-tool="rain"]');
  if (!btn) return;
  btn.classList.toggle('active', !!active);
  btn.setAttribute('aria-pressed', active ? 'true' : 'false');
}
// Sail is contextual. main.js works out visibility each frame
// from sailing, distance to the boat and wading depth.
export function updateSailUI(visible) {
  const btn = document.getElementById('sailBtn');
  if (!btn) return;
  btn.textContent = S.sailing ? 'Step ashore' : 'Sail';
  if (visible !== undefined) btn.hidden = !visible;
}
export function setSoundLabel(muted) {
  const btn = document.getElementById('soundBtn');
  if (btn) btn.textContent = muted ? 'Sound off' : 'Sound on';
}
