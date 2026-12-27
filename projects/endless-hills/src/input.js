// input.js: keys, touch stick and camera drag.
// Produces one input vector { ix, iz } (iz +1 is W, ix +1 is D,
// so A is left and D is right) plus camera yaw and pitch.
// movement.js decides what the vector means in the world.

export function keyVector(keys) {
  let ix = 0, iz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  const len = Math.hypot(ix, iz);
  if (len > 1) { ix /= len; iz /= len; }
  return { ix, iz };
}

export function createInput(canvas, hooks) {
  const keys = new Set();
  const state = {
    keys, camYaw: 0.6, camPitch: 0.30, yawDelta: 0,
    stick: { ix: 0, iz: 0, active: false }
  };

  // Number keys apply the tool at once: 1 Plant, 2 Rain, 3 Flag.
  // Holding 1 keeps planting. M or Escape opens the menu.
  window.addEventListener('keydown', e => {
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') { e.preventDefault(); hooks.jump(); }
    if (e.code === 'Digit1') { hooks.tool('plant'); hooks.plantHold(true); }
    if (e.code === 'Digit2') hooks.tool('rain');
    if (e.code === 'Digit3') hooks.tool('flag');
    if (e.code === 'KeyM' || e.code === 'Escape') hooks.menu();
    hooks.interacted();
  });
  window.addEventListener('keyup', e => {
    keys.delete(e.code);
    if (e.code === 'Digit1') hooks.plantHold(false);
  });
  window.addEventListener('blur', () => { keys.clear(); hooks.plantHold(false); });

  // Drag to look. Pointer capture so a fast drag does not drop.
  let dragging = null;
  canvas.addEventListener('pointerdown', e => {
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
    hooks.interacted();
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging || e.pointerId !== dragging.id) return;
    const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
    dragging.x = e.clientX; dragging.y = e.clientY;
    const dYaw = -dx * 0.005;
    state.camYaw += dYaw;
    state.yawDelta += dYaw;
    state.camPitch = Math.min(1.15, Math.max(0.08, state.camPitch + dy * 0.004));
  });
  const endDrag = e => { if (dragging && e.pointerId === dragging.id) dragging = null; };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Touch stick, bottom left. Shows only on touch devices.
  const stickEl = document.getElementById('stick');
  const knobEl = document.getElementById('stickKnob');
  if (window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  let stickId = null;
  const stickMove = e => {
    const r = stickEl.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    state.stick.ix = dx; state.stick.iz = -dy; state.stick.active = true;
    knobEl.style.transform =
      `translate(calc(-50% + ${dx * 26}px), calc(-50% + ${dy * 26}px))`;
  };
  stickEl.addEventListener('pointerdown', e => {
    stickId = e.pointerId; stickEl.setPointerCapture(e.pointerId);
    stickMove(e); hooks.interacted();
  });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stickId) stickMove(e); });
  const stickEnd = e => {
    if (e.pointerId !== stickId) return;
    stickId = null; state.stick.ix = 0; state.stick.iz = 0; state.stick.active = false;
    knobEl.style.transform = 'translate(-50%, -50%)';
  };
  stickEl.addEventListener('pointerup', stickEnd);
  stickEl.addEventListener('pointercancel', stickEnd);

  state.vector = () => state.stick.active
    ? { ix: state.stick.ix, iz: state.stick.iz }
    : keyVector(keys);
  return state;
}
