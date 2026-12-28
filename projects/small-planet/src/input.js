// input.js: keyboard, touch stick, drag look and zoom, menu and
// tool buttons. Owns raw input state and the A/D sign
// convention. Does not move anything itself; character.js reads
// the input each physics step. Tools act on press: 1, 2 and 3
// on PC, tap or hold on touch. No selected tool, no Use button.
import * as THREE from 'three';
import { S } from './state.js';
import { caption, setHint, scheduleHintFade, PC_HINT, TOUCH_HINT,
  updateSailUI, setSoundLabel } from './ui.js';
import { ensureAudio } from './audio.js';
import { CAM_DIST_MIN, CAM_DIST_MAX, CAM_PITCH_MIN, CAM_PITCH_MAX }
  from './movement.js';

export const keys = {};
export const stickVec = { x: 0, y: 0 };

// Touch means a coarse primary pointer. A touchscreen PC driven
// by mouse reports a fine pointer, so it gets WASD, 1/2/3 and
// Space with no stick and no Jump button on screen.
export function isTouchPointer() {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
}

// Callbacks wired by main.js: jump, toolPressStart, toolPressEnd,
// toggleSail, newPlanet, toggleSound, postcard.
let actions = {};
export function initInput(canvas, acts) {
  actions = acts;
  const touch = isTouchPointer();
  if (touch) document.body.classList.add('touch');
  setHint(touch ? TOUCH_HINT : PC_HINT);
  scheduleHintFade();

function markInteracted() {
  if (!S.interacted) {
    S.interacted = true;
    caption('Walk right round. The far side is night.');
  }
  ensureAudio();
}

const TOOL_KEYS = { Digit1: 'plant', Digit2: 'raise', Digit3: 'rain' };
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  markInteracted();
  if (TOOL_KEYS[e.code] && !e.repeat) {
    actions.toolPressStart(TOOL_KEYS[e.code]);
  }
  if (e.code === 'Space') { e.preventDefault(); actions.jump(); }
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (TOOL_KEYS[e.code]) actions.toolPressEnd(TOOL_KEYS[e.code]);
});

// Tool buttons act on press, and Plant and Raise keep working
// while held. Pointer events cover mouse and touch the same way.
document.querySelectorAll('#tools button').forEach(b => {
  const name = b.dataset.tool;
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); markInteracted(); actions.toolPressStart(name);
  });
  const end = () => actions.toolPressEnd(name);
  b.addEventListener('pointerup', end);
  b.addEventListener('pointerleave', end);
  b.addEventListener('pointercancel', end);
});

// One Menu holds everything that is not play: new planet, sound,
// postcard, how to play, and the project links in the shell.
const menuBtn = document.getElementById('menuBtn');
const menu = document.getElementById('menu');
if (menuBtn && menu) menuBtn.addEventListener('click', () => {
  markInteracted();
  menu.hidden = !menu.hidden;
  menuBtn.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true');
});
const howBtn = document.getElementById('howBtn');
const howText = document.getElementById('howText');
if (howBtn && howText) howBtn.addEventListener('click', () => {
  howText.hidden = !howText.hidden;
  howBtn.setAttribute('aria-expanded', howText.hidden ? 'false' : 'true');
});
document.getElementById('newPlanet').addEventListener('click', () => {
  markInteracted();
  if (menu) menu.hidden = true;
  actions.newPlanet();
});
const soundBtn = document.getElementById('soundBtn');
if (soundBtn) soundBtn.addEventListener('click', () => {
  markInteracted();
  if (actions.toggleSound) setSoundLabel(actions.toggleSound());
});
const postcardBtn = document.getElementById('postcardBtn');
if (postcardBtn) postcardBtn.addEventListener('click', () => {
  markInteracted();
  if (actions.postcard) actions.postcard();
});
const sailBtn = document.getElementById('sailBtn');
if (sailBtn) sailBtn.addEventListener('click', () => {
  markInteracted();
  if (actions.toggleSail) actions.toggleSail();
});
updateSailUI(false);
document.getElementById('jumpBtn').addEventListener('pointerdown', e => {
  e.preventDefault(); markInteracted(); actions.jump();
});

// Drag to look. Pointer capture on the canvas only, so UI buttons
// and the joystick keep their own events.
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', e => {
  dragging = true; lastX = e.clientX; lastY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
  markInteracted();
});
canvas.addEventListener('pointermove', e => {
  if (!dragging) return;
  S.camYaw -= (e.clientX - lastX) * 0.005;
  S.camPitch = THREE.MathUtils.clamp(
    S.camPitch + (e.clientY - lastY) * 0.004,
    CAM_PITCH_MIN, CAM_PITCH_MAX);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  S.camDist = THREE.MathUtils.clamp(
    S.camDist + e.deltaY * 0.01, CAM_DIST_MIN, CAM_DIST_MAX);
}, { passive: false });

// Touch joystick. Shown only on touch devices via the body class.
const stick = document.getElementById('stick');
const knob = document.getElementById('stickKnob');
let stickId = null;
stick.addEventListener('pointerdown', e => {
  stickId = e.pointerId;
  stick.setPointerCapture(e.pointerId);
  markInteracted();
  moveStick(e);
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

// Held input keeps one world direction. The camera follows the
// heading, so recomputing "forward" from the camera every frame
// made the desired direction rotate with the character: any
// camera yaw offset, or A/D strafing, ran in circles. Instead the
// direction is captured from the camera when the input starts,
// then parallel transported over the sphere as the character moves
// (see transportDesired, called with the movement rotation).
//
// Steering a held input rotates the locked direction by however
// much the input itself rotated since the last step. Sweeping a
// held stick up -> right -> down turns smoothly with the thumb,
// no release and no trip back through the centre. The old code
// recaptured only when a quantised sign signature changed, so the
// direction moved in coarse steps and lagged the stick by up to
// 60 degrees inside a signature cell (28 Dec 2026). Keys still
// work the same way: W -> W+D -> D rotates the lock 45 degrees at
// a time, and a held key has a constant angle, so it walks
// straight. Dragging the camera while holding still steers too:
// the locked direction rotates by the drag amount.
let lockedDir = null, lockedAngle = null, lockedYaw = 0;
const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
export function desiredDir(ix, iz, up) {
  const angle = Math.atan2(ix, iz);   // 0 is forward, + is right
  if (!lockedDir) {
    const camFwd = new THREE.Vector3();
    S.camera.getWorldDirection(camFwd);
    camFwd.addScaledVector(up, -camFwd.dot(up)).normalize();
    const camRight = camFwd.clone().cross(up).normalize();
    lockedDir = camFwd.multiplyScalar(iz).addScaledVector(camRight, ix).normalize();
    lockedYaw = S.camYaw;
  } else {
    // Input rotated by dAngle towards the right; rotating the
    // lock the same way round up is a negative axis angle.
    const dAngle = wrapAngle(angle - lockedAngle);
    if (dAngle) lockedDir.applyAxisAngle(up, -dAngle);
    if (S.camYaw !== lockedYaw) {
      lockedDir.applyAxisAngle(up, S.camYaw - lockedYaw);
      lockedYaw = S.camYaw;
    }
    lockedDir.normalize();
  }
  lockedAngle = angle;
  // Re-project onto the tangent plane in case of drift.
  return lockedDir.clone()
    .addScaledVector(up, -lockedDir.dot(up)).normalize();
}
export function transportDesired(q) {
  if (lockedDir) lockedDir.applyQuaternion(q).normalize();
}
export function clearDesiredLock() { lockedDir = null; lockedAngle = null; }
