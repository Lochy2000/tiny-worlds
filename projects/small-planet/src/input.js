// input.js: keyboard, touch stick, drag look and zoom.
// Owns raw input state and the A/D sign convention. Does not move
// anything itself; character.js reads the input each frame.
import * as THREE from 'three';
import { S } from './state.js';
import { setTool, caption, updateCloseUpUI, updateSailUI } from './ui.js';
import { ensureAudio } from './audio.js';

export const keys = {};
export const stickVec = { x: 0, y: 0 };

// Callbacks wired by main.js: jump, useToolStart, useToolEnd, newPlanet.
let actions = {};
export function initInput(canvas, acts) {
  actions = acts;
function markInteracted() {
  if (!S.interacted) {
    S.interacted = true;
    caption('Walk right round. The far side is night.');
  }
  ensureAudio();
}

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  markInteracted();
  if (e.code === 'Digit1') setTool('plant');
  if (e.code === 'Digit2') setTool('raise');
  if (e.code === 'Digit3') setTool('rain');
  if (e.code === 'Space') { e.preventDefault(); actions.jump(); }
  if (e.code === 'KeyE' && !e.repeat) actions.useToolStart();
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'KeyE') actions.useToolEnd();
});

document.querySelectorAll('#tools button').forEach(b => {
  b.addEventListener('click', () => { markInteracted(); setTool(b.dataset.tool); });
});
document.getElementById('newPlanet').addEventListener('click', () => {
  markInteracted();
  actions.newPlanet();
});
document.querySelectorAll('#skyjump button').forEach(b => {
  b.addEventListener('click', () => {
    markInteracted();
    if (actions.jumpToSky) actions.jumpToSky(b.dataset.sky);
  });
});
// Close up: camera moves in on the character, Front, Side or
// Back, so the model can be inspected. Same plain text style.
const closeUpBtn = document.getElementById('closeUpBtn');
if (closeUpBtn) closeUpBtn.addEventListener('click', () => {
  markInteracted();
  S.closeUp = !S.closeUp;
  updateCloseUpUI();
const sailBtn = document.getElementById('sailBtn');
if (sailBtn) sailBtn.addEventListener('click', () => {
  markInteracted();
  if (actions.toggleSail) actions.toggleSail();
});
updateSailUI();
  caption(S.closeUp ? 'Close up. Front, side or back.' : 'Back to the planet.');
});
document.querySelectorAll('#closeviews button').forEach(b => {
  b.addEventListener('click', () => {
    markInteracted();
    S.closeUp = true;
    S.closeView = b.dataset.view;
    updateCloseUpUI();
  });
});
updateCloseUpUI();
document.getElementById('jumpBtn').addEventListener('pointerdown', e => {
  e.preventDefault(); markInteracted(); actions.jump();
});
const useBtn = document.getElementById('useBtn');
useBtn.addEventListener('pointerdown', e => {
  e.preventDefault(); markInteracted(); actions.useToolStart();
});
useBtn.addEventListener('pointerup', actions.useToolEnd);
useBtn.addEventListener('pointerleave', actions.useToolEnd);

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
  S.camPitch = THREE.MathUtils.clamp(S.camPitch + (e.clientY - lastY) * 0.004, 0.18, 1.25);
  lastX = e.clientX; lastY = e.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  S.camDist = THREE.MathUtils.clamp(S.camDist + e.deltaY * 0.01, 4.5, 13);
}, { passive: false });

// Touch joystick. Shown only on touch devices via the body class.
if ('ontouchstart' in window) document.body.classList.add('touch');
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
// direction is captured when the input changes, then parallel
// transported over the sphere as the character moves (see
// transportDesired, called with the movement rotation). Dragging
// the camera while holding a key still steers: the locked
// direction rotates by the drag amount.
let lockedDir = null, lockedSig = null, lockedYaw = 0;
export function desiredDir(ix, iz, up) {
  const sig = Math.sign(Math.round(ix * 2)) + ',' + Math.sign(Math.round(iz * 2));
  if (!lockedDir || sig !== lockedSig) {
    const camFwd = new THREE.Vector3();
    S.camera.getWorldDirection(camFwd);
    camFwd.addScaledVector(up, -camFwd.dot(up)).normalize();
    const camRight = camFwd.clone().cross(up).normalize();
    lockedDir = camFwd.multiplyScalar(iz).addScaledVector(camRight, ix).normalize();
    lockedSig = sig;
    lockedYaw = S.camYaw;
  } else if (S.camYaw !== lockedYaw) {
    lockedDir.applyAxisAngle(up, S.camYaw - lockedYaw).normalize();
    lockedYaw = S.camYaw;
  }
  // Re-project onto the tangent plane in case of drift.
  return lockedDir.clone()
    .addScaledVector(up, -lockedDir.dot(up)).normalize();
}
export function transportDesired(q) {
  if (lockedDir) lockedDir.applyQuaternion(q).normalize();
}
export function clearDesiredLock() { lockedDir = null; lockedSig = null; }
