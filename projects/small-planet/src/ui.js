// ui.js: DOM text only. Captions, counters, hints, tool highlight.
// No game logic here; callers decide what the text says.

import { S } from './state.js';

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
export const WALK_HINT = 'WASD to walk. Space to jump. E to use a tool. Wade in to sail.';
export const SAIL_HINT = 'Sailing. WASD to steer. Run aground to step off.';
export function setSeedLabel(seed) {
  document.getElementById('seedLabel').textContent = seed;
}
export function setStonesLabel(found, total) {
  document.getElementById('stones').textContent = 'Stones ' + found + ' / ' + total;
}
export function updateCloseUpUI() {
  const btn = document.getElementById('closeUpBtn');
  const views = document.getElementById('closeviews');
  if (btn) {
    btn.textContent = S.closeUp ? 'Close up: on' : 'Close up';
    btn.classList.toggle('active', S.closeUp);
  }
  if (views) views.hidden = !S.closeUp;
  document.querySelectorAll('#closeviews button').forEach(b =>
    b.classList.toggle('active', b.dataset.view === S.closeView));
}
export function setTool(name) {
  S.tool = name;
  document.querySelectorAll('#tools button').forEach(b =>
    b.classList.toggle('active', b.dataset.tool === name));
}

export function updateSailUI() {
  const btn = document.getElementById('sailBtn');
  if (!btn) return;
  btn.textContent = S.sailing ? 'Step ashore' : 'Sail';
  btn.classList.toggle('active', S.sailing);
}
