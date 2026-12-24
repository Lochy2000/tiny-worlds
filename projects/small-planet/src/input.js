// input.js: keyboard, touch stick, drag look and zoom.
// Owns raw input state and the A/D sign convention. Does not move
// anything itself; character.js reads the input each frame.
import * as THREE from 'three';
import { S } from './state.js';
import { setTool, caption } from './ui.js';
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

export function desiredDir(ix, iz, up) {
  const camFwd = new THREE.Vector3();
  S.camera.getWorldDirection(camFwd);
  camFwd.addScaledVector(up, -camFwd.dot(up)).normalize();
  const camRight = camFwd.clone().cross(up).normalize();
  return camFwd.multiplyScalar(iz).addScaledVector(camRight, ix).normalize();
}
