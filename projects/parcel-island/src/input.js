// input.js: keyboard, touch pedals and drag look. A or Left
// steers left, D or Right steers right, W pedals, S brakes
// then reverses, Space is the handbrake.
import { S } from './state.js';

export const keys = { throttle: 0, steer: 0, handbrake: false };
const held = new Set();
const touch = { throttle: 0, steer: 0, handbrake: false };

function refresh() {
  keys.throttle =
    ((held.has('KeyW') || held.has('ArrowUp')) ? 1 : 0) -
    ((held.has('KeyS') || held.has('ArrowDown')) ? 1 : 0) +
    touch.throttle;
  keys.throttle = Math.max(-1, Math.min(1, keys.throttle));
  keys.steer =
    ((held.has('KeyD') || held.has('ArrowRight')) ? 1 : 0) -
    ((held.has('KeyA') || held.has('ArrowLeft')) ? 1 : 0) +
    touch.steer;
  keys.steer = Math.max(-1, Math.min(1, keys.steer));
  keys.handbrake = held.has('Space') || touch.handbrake;
}

export function initInput(canvas, hooks) {
  window.addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']
      .includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    held.add(e.code);
    hooks.onFirstInput();
    if (e.code === 'KeyR') hooks.reset();
    if (e.code === 'KeyM') hooks.mute();
    refresh();
  });
  window.addEventListener('keyup', e => { held.delete(e.code); refresh(); });
  window.addEventListener('blur', () => { held.clear(); refresh(); });

  // Touch pedals: hold to press. Pointer events cover mouse too.
  document.querySelectorAll('[data-touch]').forEach(btn => {
    const kind = btn.dataset.touch;
    const set = on => {
      hooks.onFirstInput();
      if (kind === 'left') touch.steer = on ? -1 : 0;
      if (kind === 'right') touch.steer = on ? 1 : 0;
      if (kind === 'pedal') touch.throttle = on ? 1 : 0;
      if (kind === 'brake') touch.throttle = on ? -1 : 0;
      if (kind === 'drift') touch.handbrake = on;
      btn.classList.toggle('down', on);
      refresh();
    };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); set(true); });
    btn.addEventListener('pointerup', () => set(false));
    btn.addEventListener('pointerleave', () => set(false));
    btn.addEventListener('pointercancel', () => set(false));
  });

  // Drag to look round the trike. The camera eases back behind
  // it while driving, in main.js.
  let dragging = null;
  canvas.addEventListener('pointerdown', e => {
    dragging = { x: e.clientX, y: e.clientY };
    hooks.onFirstInput();
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) return;
    S.camYaw -= (e.clientX - dragging.x) * 0.005;
    S.camPitch = Math.max(0.12, Math.min(1.15,
      S.camPitch + (e.clientY - dragging.y) * 0.004));
    dragging = { x: e.clientX, y: e.clientY };
  });
  window.addEventListener('pointerup', () => { dragging = null; });
  canvas.addEventListener('wheel', e => {
    S.camDist = Math.max(10, Math.min(30, S.camDist + e.deltaY * 0.02));
  }, { passive: true });
}
