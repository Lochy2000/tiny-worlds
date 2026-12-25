// ui.js: the plain-text labels at the edges. Counters, captions, buttons.
// No panels, no cards. It reports button presses through callbacks.

import { TYPE_KEYS, TYPES, GRAVITY_MODES } from './config.js';
import { inOrbitCount } from './sim.js';

export function createUi(callbacks) {
  const el = (id) => document.getElementById(id);
  const counters = el('counters');
  const caption = el('caption');
  let captionTimer = null;

  function showCaption(text) {
    caption.textContent = text;
    caption.style.opacity = '1';
    clearTimeout(captionTimer);
    captionTimer = setTimeout(() => { caption.style.opacity = '0'; }, 4200);
  }

  function update(sim, state) {
    counters.innerHTML =
      `Thrown ${sim.thrown} &middot; Eaten ${sim.eaten}<br>` +
      `Orbit ${inOrbitCount(sim)} &middot; Best ${sim.bestOrbit.toFixed(0)}s` +
      (state.paused ? ' &middot; Paused' : '') +
      (state.timeScale !== 1 ? ` &middot; x${state.timeScale}` : '');
  }

  const typeButtons = [...document.querySelectorAll('#types button')];
  function setType(key) {
    typeButtons.forEach((b) => b.classList.toggle('active', b.dataset.type === key));
  }
  typeButtons.forEach((b, i) => {
    b.innerHTML = `<span class="key">${i + 1}</span>${TYPES[TYPE_KEYS[i]].label}`;
    b.addEventListener('click', () => callbacks.onType(TYPE_KEYS[i]));
  });

  const moreBtn = el('moreBtn');
  const secondary = el('secondary');
  moreBtn.addEventListener('click', () => {
    const open = secondary.classList.toggle('open');
    moreBtn.textContent = open ? 'Less' : 'More';
  });

  const hint = el('hint');
  const throwBtn = el('throwBtn');
  const lookBtn = el('lookBtn');
  function setMode(mode) {
    throwBtn.classList.toggle('active', mode === 'throw');
    lookBtn.classList.toggle('active', mode === 'look');
    hint.textContent = mode === 'look'
      ? 'Drag to look around the hole. Pinch or scroll to zoom in close.'
      : 'Drag to throw. Tap Look to orbit the hole, pinch zooms right in.';
  }
  throwBtn.addEventListener('click', () => callbacks.onMode('throw'));
  lookBtn.addEventListener('click', () => callbacks.onMode('look'));
  el('zoomInBtn').addEventListener('click', () => callbacks.onZoomStep(0.72));
  el('zoomOutBtn').addEventListener('click', () => callbacks.onZoomStep(1.39));

  el('pauseBtn').addEventListener('click', callbacks.onPause);
  el('gravityBtn').addEventListener('click', callbacks.onGravity);
  el('timeBtn').addEventListener('click', callbacks.onTime);
  el('clearBtn').addEventListener('click', callbacks.onClear);
  el('resetBtn').addEventListener('click', callbacks.onReset);
  el('postcardBtn').addEventListener('click', callbacks.onPostcard);
  const soundBtn = el('soundBtn');
  soundBtn.addEventListener('click', () => {
    soundBtn.textContent = callbacks.onSound() ? 'Sound off' : 'Sound on';
  });

  return { showCaption, update, setType, setMode };
}
