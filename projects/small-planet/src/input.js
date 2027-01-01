// input.js: keyboard, touch stick, drag look and zoom, menu
// buttons. Owns raw input state and the A/D sign
// convention. Does not move anything itself; character.js reads
// the input each physics step. No tool buttons.
import * as THREE from 'three';
import { S } from './state.js';
import { caption, setHint, scheduleHintFade, PC_HINT, TOUCH_HINT,
  updateSailUI, setSoundLabel } from './ui.js';
import { ensureAudio } from './audio.js';
import { CAM_DIST_MIN, CAM_DIST_MAX, CAM_PITCH_MIN, CAM_PITCH_MAX,
  CAM_DRAG_GRACE, wrapAngle, wishDir } from './movement.js';

export const keys = {};
export const stickVec = { x: 0, y: 0 };

// Touch means a coarse primary pointer. A touchscreen PC driven
// by mouse reports a fine pointer, so it gets WASD and
// Space with no stick and no Jump button on screen.
export function isTouchPointer() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
}

// Callbacks wired by main.js: jump, toggleSail, newPlanet,
// toggleSound, postcard.
let actions = {};
export function initInput(canvas, acts) {
  actions = acts;
  const touch = isTouchPointer();
  if (touch) document.body.classList.add('touch');
  setHint(touch ? TOUCH_HINT : PC_HINT);
  scheduleHintFade();

function markInteracted() {
  // Audio or caption trouble must never eat the control press
  // that caused it. That ordering is a dead-controls suspect:
  // every handler marked first and acted second.
  try {
    if (!S.interacted) {
      S.interacted = true;
      caption('Walk right round. The far side is night.');
    }
    ensureAudio();
  } catch (e) { /* controls still work without sound */ }
}

// Press on pointerdown, not click. In the preview shell a tap
// can be taken as a scroll or zoom gesture and the click never
// arrives, which reads as dead Menu and Sail buttons. Keyboard
// activation still fires click with no pointer press before
// it, so it is honoured; the click that follows a pointer
// press is ignored so nothing toggles twice.
function bindPress(el, fn) {
  if (!el) return;
  let lastPointer = -1e9;
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    lastPointer = performance.now();
    markInteracted();
    fn();
  });
  el.addEventListener('click', () => {
    if (performance.now() - lastPointer < 700) return;
    markInteracted();
    fn();
  });
}
function capture(el, e) {
  try { el.setPointerCapture(e.pointerId); } catch (err) { /* keep going */ }
}

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  markInteracted();
  if (e.code === 'Space') { e.preventDefault(); actions.jump(); }
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
});

// One Menu holds everything that is not play: new planet, sound,
// postcard, how to play, and the project links in the shell.
const menuBtn = document.getElementById('menuBtn');
const menu = document.getElementById('menu');
if (menuBtn && menu) bindPress(menuBtn, () => {
  menu.hidden = !menu.hidden;
  menuBtn.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
});
const howBtn = document.getElementById('howBtn');
const howText = document.getElementById('howText');
if (howBtn && howText) bindPress(howBtn, () => {
  howText.hidden = !howText.hidden;
  howBtn.setAttribute('aria-expanded', howText.hidden ? 'false' : 'true');
});
bindPress(document.getElementById('newPlanet'), () => {
  if (menu) menu.hidden = true;
  actions.newPlanet();
});
const soundBtn = document.getElementById('soundBtn');
bindPress(soundBtn, () => {
  if (actions.toggleSound) setSoundLabel(actions.toggleSound());
});
const postcardBtn = document.getElementById('postcardBtn');
bindPress(postcardBtn, () => {
  if (actions.postcard) actions.postcard();
});
bindPress(document.getElementById('resetFound'), () => {
  if (menu) menu.hidden = true;
  if (actions.resetFound) actions.resetFound();
});
const sailBtn = document.getElementById('sailBtn');
bindPress(sailBtn, () => {
  if (actions.toggleSail) actions.toggleSail();
});
updateSailUI(false);
document.getElementById('jumpBtn').addEventListener('pointerdown', e => {
  e.preventDefault(); markInteracted(); actions.jump();
});

// Drag to look, pinch to zoom. Pointer capture on the canvas
// only, so UI buttons and the joystick keep their own events.
// Capture is guarded: a throw here used to abort the handler.
const lookPointers = new Map();
let dragging = false, lastX = 0, lastY = 0, pinchDist = 0;
canvas.addEventListener('pointerdown', e => {
  lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  dragging = lookPointers.size === 1;
  lastX = e.clientX; lastY = e.clientY;
  if (lookPointers.size === 2) {
    const [a, b] = [...lookPointers.values()];
    pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
  }
  capture(canvas, e);
  markInteracted();
});
canvas.addEventListener('pointermove', e => {
  if (!lookPointers.has(e.pointerId)) return;
  lookPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lookPointers.size === 2) {
    const [a, b] = [...lookPointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchDist > 0 && d > 0) {
      S.camZoom = Math.min(1.75, Math.max(0.42,
        (S.camZoom || 1) * pinchDist / d));
      S.camDist = Math.min(CAM_DIST_MAX, Math.max(CAM_DIST_MIN,
        S.camDist * pinchDist / d));
    }
    pinchDist = d;
    return;
  }
  if (!dragging) return;
  // Dragging overrides the auto-follow. It stays overridden
  // for a grace period after the last drag movement, then
  // planet.js eases the view back behind him.
  S.camOverrideT = CAM_DRAG_GRACE;
  S.camYaw -= (e.clientX - lastX) * 0.005;
  S.camPitch = THREE.MathUtils.clamp(
    S.camPitch + (e.clientY - lastY) * 0.004,
    CAM_PITCH_MIN, CAM_PITCH_MAX);
  lastX = e.clientX; lastY = e.clientY;
});
function endLook(e) {
  lookPointers.delete(e.pointerId);
  if (lookPointers.size === 1) {
    const [only] = [...lookPointers.values()];
    lastX = only.x; lastY = only.y; dragging = true;
  } else dragging = false;
  pinchDist = 0;
}
canvas.addEventListener('pointerup', endLook);
canvas.addEventListener('pointercancel', endLook);
canvas.addEventListener('lostpointercapture', endLook);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(e.deltaY * 0.0012);
  S.camZoom = Math.min(1.75, Math.max(0.42, (S.camZoom || 1) * f));
  S.camDist = THREE.MathUtils.clamp(
    S.camDist * f, CAM_DIST_MIN, CAM_DIST_MAX);
}, { passive: false });

// Touch joystick. Shown only on touch devices via the body class.
const stick = document.getElementById('stick');
const knob = document.getElementById('stickKnob');
let stickId = null;
stick.addEventListener('pointerdown', e => {
  e.preventDefault();
  stickId = e.pointerId;
  moveStick(e);
  capture(stick, e);
  markInteracted();
});
stick.addEventListener('pointermove', e => {
  if (e.pointerId === stickId) moveStick(e);
});
function endStick(e) {
  if (e.pointerId !== stickId) return;
  stickId = null; stickVec.x = 0; stickVec.y = 0;
  knob.style.transform = 'translate(-50%, -50%)';
}
stick.addEventListener('pointerup', endStick);
stick.addEventListener('pointercancel', endStick);
stick.addEventListener('lostpointercapture', endStick);
window.addEventListener('blur', () => {
  for (const k of Object.keys(keys)) keys[k] = false;
  stickId = null; stickVec.x = 0; stickVec.y = 0;
  knob.style.transform = 'translate(-50%, -50%)';
});
function moveStick(e) {
  const rect = stick.getBoundingClientRect();
  let dx = (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2);
  let dy = (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2);
  const len = Math.hypot(dx, dy);
  if (len > 1) { dx /= len; dy /= len; }
  stickVec.x = dx; stickVec.y = dy;
  knob.style.transform =
    `translate(calc(-50% + ${dx * 26}px), calc(-50% + ${dy * 26}px))`;
}
}

export function readInput() {
  // Sign convention, checked against the S.camera: right is
  // forward cross up, A/Left and stick-left are -1 on that axis,
  // D/Right and stick-right are +1. Getting this backwards was a
  // playtest bug; the harness checks the signs directly.
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1;
  if (keys.KeyS || keys.ArrowDown) iz -= 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  ix += stickVec.x; iz -= stickVec.y;
  return { ix, iz, len: Math.hypot(ix, iz) };
}

// Camera-relative input with a wish anchor, 31 Dec 2026.
// W is away from the camera and D is screen right when the
// input direction is chosen. The camera then auto-follows
// behind his heading (planet.js), including after a strafe
// or an S turn, so the screen ends up moving the way he is
// looking. Recomputing the wish from the swinging camera
// every tick would spiral a held diagonal, the old gated
// align fault, so the wish is anchored instead: the view
// forward at the moment the input direction was chosen is
// stored in S.inputHeading and parallel transported with
// him (character.js). A held input therefore walks a
// straight great-circle path while the camera swings.
// Choosing a new direction, a key change or a stick sweep
// past about 20 degrees, re-anchors to the current view,
// so W after a strafe swing is screen up again and a held
// stick sweep still turns with the thumb, no release.
//
// The camera frame is S.camHeading rotated by camYaw: that
// is the view forward planet.js builds the camera from,
// before pitch. Using the frame instead of the rendered
// camera matrix keeps input off the camera position, so
// camera motion cannot feed back into steering. Without a
// camera frame yet (harness, first frame) the rendered
// camera is asked, and failing that the fallback facing.
export function cameraForward(up, fallback) {
  if (S.camHeading && S.camHeading.lengthSq() > 1e-8) {
    return S.camHeading.clone()
      .applyAxisAngle(up, S.camYaw || 0);
  }
  if (S.camera && S.camera.getWorldDirection) {
    const fwd = new THREE.Vector3();
    S.camera.getWorldDirection(fwd);
    if (fwd.lengthSq() > 1e-8) return fwd;
  }
  return fallback ? fallback.clone() : null;
}
const REANCHOR_ANGLE = 0.35; // about 20 degrees of input turn
export function desiredDir(ix, iz, up, fallback, opts = {}) {
  if (opts.lock === false) {
    return wishDir(ix, iz, up, cameraForward(up, fallback),
      fallback);
  }
  const angle = Math.atan2(ix, iz);
  const view = cameraForward(up, fallback);
  const anchor = S.inputHeading;
  const stale = !S.inputWasActive || !anchor ||
    anchor.lengthSq() < 1e-8 ||
    Math.abs(wrapAngle(angle - S.inputAnchorAngle)) >
      REANCHOR_ANGLE;
  if (stale && view) {
    const flat = view.clone()
      .addScaledVector(up, -view.dot(up));
    if (flat.lengthSq() > 1e-8) {
      S.inputHeading = flat.normalize();
      S.inputAnchorAngle = angle;
    }
  }
  S.inputWasActive = true;
  const frame = S.inputHeading || view;
  return wishDir(ix, iz, up, frame, fallback);
}
// Input released: the next press anchors to wherever the
// camera is looking then. Transport of the anchor with the
// movement rotation lives in character.js.
export function transportDesired(q) { /* transported there */ }
export function clearDesiredLock() {
  S.inputWasActive = false;
  S.inputHeading = null;
  S.inputAnchorAngle = 0;
}
