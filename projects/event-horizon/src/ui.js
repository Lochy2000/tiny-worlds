// ui.js: the plain-text labels at the edges. Counters, captions,
// Throw/Look, planet types, gravity/time sliders, one Menu.
// No panels, no cards. It reports presses through callbacks.

import { TYPE_KEYS, TYPES, SLIDER_DIM_MS, HINT_FADE_MS } from './config.js';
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
      (state.paused ? ' &middot; Paused' : '');
  }

  const typeButtons = [...document.querySelectorAll('#types button')];
  function setType(key) {
    typeButtons.forEach((b) => b.classList.toggle('active', b.dataset.type === key));
  }
  typeButtons.forEach((b, i) => {
    b.innerHTML = `<span class="key">${i + 1}</span>${TYPES[TYPE_KEYS[i]].label}`;
    b.addEventListener('click', () => callbacks.onType(TYPE_KEYS[i]));
  });

  // One Menu holds the rest. More/Less and the second top row are gone.
  const menuBtn = el('menuBtn');
  const menu = el('menu');
  function closeMenu() {
    menu.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'false');
  }
  menuBtn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  const help = el('help');
  el('helpBtn').addEventListener('click', () => { help.hidden = !help.hidden; });

  const pauseBtn = el('pauseBtn');
  function setPaused(paused) { pauseBtn.textContent = paused ? 'Resume' : 'Pause'; }
  pauseBtn.addEventListener('click', () => { callbacks.onPause(); });
  el('clearBtn').addEventListener('click', () => { callbacks.onClear(); closeMenu(); });
  el('resetBtn').addEventListener('click', () => { callbacks.onReset(); closeMenu(); });
  el('postcardBtn').addEventListener('click', () => { callbacks.onPostcard(); closeMenu(); });
  const soundBtn = el('soundBtn');
  soundBtn.addEventListener('click', () => {
    soundBtn.textContent = callbacks.onSound() ? 'Sound off' : 'Sound on';
  });

  // Hint shows, fades after HINT_FADE_MS, returns on mode change.
  const hint = el('hint');
  let hintTimer = null;
  function showHint() {
    hint.style.opacity = '0.72';
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => { hint.style.opacity = '0'; }, HINT_FADE_MS);
  }
  const throwBtn = el('throwBtn');
  const lookBtn = el('lookBtn');
  function setMode(mode) {
    throwBtn.classList.toggle('active', mode === 'throw');
    lookBtn.classList.toggle('active', mode === 'look');
    hint.innerHTML = (mode === 'look'
      ? 'Drag to look around the hole. Pinch or scroll to zoom in close.'
      : 'Drag to throw. Tap Look to orbit the hole, pinch zooms right in.')
      + '<br>event-horizon-traveller-2026-12-28';
    showHint();
  }
  throwBtn.addEventListener('click', () => callbacks.onMode('throw'));
  lookBtn.addEventListener('click', () => callbacks.onMode('look'));

  // Gravity/time sliders dim to 42% after 3.5s untouched (the dim
  // class in styles.css) and wake on tap, hover or focus.
  const sliders = el('sliders');
  const gravitySlider = el('gravitySlider');
  const timeSlider = el('timeSlider');
  const gravityValue = el('gravityValue');
  const timeValue = el('timeValue');
  let dimTimer = null;
  function wakeSliders() {
    sliders.classList.remove('dim');
    clearTimeout(dimTimer);
    dimTimer = setTimeout(() => sliders.classList.add('dim'), SLIDER_DIM_MS);
  }
  for (const eventName of ['pointerdown', 'input', 'pointerenter', 'focusin']) {
    sliders.addEventListener(eventName, wakeSliders);
  }
  function setSliders(gravity, time) {
    gravitySlider.value = gravity.toFixed(2);
    timeSlider.value = time.toFixed(2);
    gravityValue.textContent = `${gravity.toFixed(2)}x`;
    timeValue.textContent = `${time.toFixed(2)}x`;
    wakeSliders();
  }
  gravitySlider.addEventListener('input', () => {
    const value = Number(gravitySlider.value);
    gravityValue.textContent = `${value.toFixed(2)}x`;
    callbacks.onGravity(value);
  });
  timeSlider.addEventListener('input', () => {
    const value = Number(timeSlider.value);
    timeValue.textContent = `${value.toFixed(2)}x`;
    callbacks.onTime(value);
  });
  wakeSliders();

  return { showCaption, update, setType, setMode, setPaused, setSliders, wakeSliders };
}
