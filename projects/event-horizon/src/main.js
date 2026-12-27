// main.js: wires it together. Camera, throwing, the frame loop, keys.
// Physics lives in sim.js, drawing in world.js, gestures in input.js.

import * as THREE from 'three';
import { TYPE_KEYS, GRAVITY_SLIDER, TIME_SLIDER, nudgeSlider } from './config.js';
import { vec, length, predictPath, aimSpeed } from './physics.js';
import { fitDistance, targetYFor } from './framing.js';
import { createSim, throwPlanet, stepSim, muOf, horizonOf, clearPlanets, resetSim } from './sim.js';
import { createWorld } from './world.js';
import { attachInput } from './input.js';
import { createAudio } from './audio.js';
import { createUi } from './ui.js';

const canvas = document.getElementById('scene');

// Camera on a sphere round the hole. Distance is fitted to the
// aspect ratio (see framing.js) so the disc fits a portrait phone
// as well as a desktop. zoom is how far the user has zoomed from
// that fit, so a resize or rotation refits round their zoom. Zoom
// eases toward goalZoom, and can go right in close: MIN_DIST sits
// just outside the disc inner rim. As it closes in, the look target
// eases from below the hole onto the hole itself.
const MIN_DIST = 5.8;
const HOME = { yaw: 0.35, pitch: 0.26 };
const cam = {
  yaw: HOME.yaw, pitch: HOME.pitch, dist: 36, fit: 36,
  zoom: 1, goalZoom: 1, targetY: -1.2,
  yawVel: 0, pitchVel: 0, resetting: false
};
function refit(aspect) {
  cam.fit = fitDistance(aspect);
  cam.targetY = targetYFor(aspect);
  cam.dist = cam.fit * cam.zoom;
}
function clampZoom() {
  cam.goalZoom = Math.min(2.2, Math.max(MIN_DIST / cam.fit, cam.goalZoom));
}
function zoomBy(factor) {
  cam.goalZoom *= factor;
  clampZoom();
  cam.resetting = false;
}
const world = createWorld(canvas, refit);
const sim = createSim();
const audio = createAudio();

const state = {
  type: 'rocky',
  mode: 'throw',
  paused: false,
  timeScale: TIME_SLIDER.value
};

function placeCamera() {
  // Target eases onto the hole as the camera closes in. At the
  // framed view it sits below the hole, so the hole is above the
  // middle of the screen and the labels sit on sky.
  const close = Math.min(1, Math.max(0, (cam.zoom - 0.16) / 0.55));
  const ty = cam.targetY * close;
  const cp = Math.cos(cam.pitch);
  world.camera.position.set(
    cam.dist * cp * Math.sin(cam.yaw),
    ty + cam.dist * Math.sin(cam.pitch),
    cam.dist * cp * Math.cos(cam.yaw)
  );
  world.camera.lookAt(0, ty, 0);
}

// Reset eases back to the framed view instead of snapping.
function resetCamera() {
  cam.resetting = true;
  cam.goalZoom = 1;
  cam.yawVel = 0;
  cam.pitchVel = 0;
}

function updateCamera(dt) {
  if (cam.resetting) {
    const k = 1 - Math.exp(-dt * 3.2);
    // Shortest way round for yaw.
    let dyaw = (HOME.yaw - cam.yaw) % (Math.PI * 2);
    if (dyaw > Math.PI) dyaw -= Math.PI * 2;
    if (dyaw < -Math.PI) dyaw += Math.PI * 2;
    cam.yaw += dyaw * k;
    cam.pitch += (HOME.pitch - cam.pitch) * k;
    if (Math.abs(dyaw) < 0.002 && Math.abs(HOME.pitch - cam.pitch) < 0.002
        && Math.abs(cam.zoom - 1) < 0.004) cam.resetting = false;
  } else if (cam.yawVel || cam.pitchVel) {
    // Look-mode inertia: keep drifting, decay fast.
    cam.yaw += cam.yawVel * dt;
    cam.pitch = Math.min(1.35, Math.max(-1.35, cam.pitch + cam.pitchVel * dt));
    const decay = Math.exp(-dt * 3.5);
    cam.yawVel *= decay;
    cam.pitchVel *= decay;
    if (Math.abs(cam.yawVel) < 0.001) cam.yawVel = 0;
    if (Math.abs(cam.pitchVel) < 0.001) cam.pitchVel = 0;
  }
  const kz = 1 - Math.exp(-dt * 7);
  cam.zoom += (cam.goalZoom - cam.zoom) * kz;
  cam.dist = cam.fit * cam.zoom;
}

// Screen point to a point on the plane through the hole facing the camera.
// Throws happen in that plane, so the aim line matches what you see.
const raycaster = new THREE.Raycaster();
function screenToPlane(x, y) {
  const ndc = new THREE.Vector2(
    (x / window.innerWidth) * 2 - 1,
    -(y / window.innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(ndc, world.camera);
  const normal = new THREE.Vector3();
  world.camera.getWorldDirection(normal);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, new THREE.Vector3());
  const hit = new THREE.Vector3();
  return raycaster.ray.intersectPlane(plane, hit) ? vec(hit.x, hit.y, hit.z) : null;
}

let aimStart = null;
function aimVelocity(current) {
  const drag = vec(current.x - aimStart.x, current.y - aimStart.y, current.z - aimStart.z);
  const speed = aimSpeed(length(drag), length(aimStart), muOf(sim));
  if (length(drag) < 0.001) return vec();
  const s = speed / length(drag);
  return vec(drag.x * s, drag.y * s, drag.z * s);
}

function refreshAim(current) {
  if (!aimStart || !current) return;
  const vel = aimVelocity(current);
  const points = predictPath(aimStart, vel, muOf(sim), horizonOf(sim));
  world.setAim(points, aimStart, state.type);
}

function setPaused(paused) {
  state.paused = paused;
  ui.setPaused(paused);
}
const ui = createUi({
  onType: (key) => { state.type = key; ui.setType(key); audio.ensure(); },
  onPause: () => setPaused(!state.paused),
  onGravity: (value) => { sim.gravityScale = value; },
  onTime: (value) => { state.timeScale = value; },
  onClear: () => clearPlanets(sim),
  // Reset keeps the slider settings: gravity in resetSim, time here.
  onReset: () => { resetSim(sim); resetCamera(); },
  onPostcard: () => postcard(),
  onSound: () => { audio.ensure(); return audio.toggleMute(); },
  onMode: (mode) => { state.mode = mode; ui.setMode(mode); audio.ensure(); }
});
ui.setMode(state.mode);
ui.setType(state.type);
ui.showCaption('Drag anywhere to throw a planet. The dashed line is its path.');

// G and T nudge the sliders and wrap round, waking them as they go.
function nudgeGravity() {
  sim.gravityScale = nudgeSlider(sim.gravityScale, GRAVITY_SLIDER);
  ui.setSliders(sim.gravityScale, state.timeScale);
  ui.showCaption(`Gravity ${sim.gravityScale.toFixed(2)}x. Orbits will notice.`);
}
function nudgeTime() {
  state.timeScale = nudgeSlider(state.timeScale, TIME_SLIDER);
  ui.setSliders(sim.gravityScale, state.timeScale);
  ui.showCaption(`Time ${state.timeScale.toFixed(2)}x.`);
}
function postcard() {
  world.renderer.render(world.scene, world.camera);
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'event-horizon.png';
    a.click();
    URL.revokeObjectURL(a.href);
  });
}

attachInput(canvas, {
  isLook: () => state.mode === 'look',
  onFirstTouch: () => audio.ensure(),
  onAimStart: (x, y) => {
    aimStart = screenToPlane(x, y);
    if (aimStart) {
      // Do not start a throw inside the hole.
      const r = length(aimStart);
      const min = horizonOf(sim) + 1.2;
      if (r < min && r > 0.001) {
        const s = min / r;
        aimStart = vec(aimStart.x * s, aimStart.y * s, aimStart.z * s);
      }
      refreshAim(aimStart);
    }
  },
  onAimMove: (x, y) => refreshAim(screenToPlane(x, y)),
  onAimEnd: (x, y) => {
    const current = screenToPlane(x, y);
    if (aimStart && current) {
      const vel = aimVelocity(current);
      if (length(vel) > 0.7) throwPlanet(sim, state.type, aimStart, vel);
    }
    aimStart = null;
    world.clearAim();
  },
  onAimCancel: () => { aimStart = null; world.clearAim(); },
  onOrbitStart: () => { cam.yawVel = 0; cam.pitchVel = 0; cam.resetting = false; },
  onOrbit: (dx, dy) => {
    cam.yaw -= dx * 0.005;
    cam.pitch = Math.min(1.35, Math.max(-1.35, cam.pitch + dy * 0.005));
    // Remember the flick for inertia. Smoothed so one jittery
    // move event does not fling the camera.
    cam.yawVel = cam.yawVel * 0.7 + (-dx * 0.005 * 60) * 0.3;
    cam.pitchVel = cam.pitchVel * 0.7 + (dy * 0.005 * 60) * 0.3;
  },
  onOrbitEnd: () => {
    // Inertia only from a real flick, not a slow drag let go.
    if (Math.abs(cam.yawVel) < 0.25) cam.yawVel = 0;
    if (Math.abs(cam.pitchVel) < 0.25) cam.pitchVel = 0;
  },
  onZoom: (factor) => zoomBy(factor)
});

window.addEventListener('keydown', (e) => {
  audio.ensure();
  const key = e.key.toLowerCase();
  if (key >= '1' && key <= '4') {
    state.type = TYPE_KEYS[Number(key) - 1];
    ui.setType(state.type);
  } else if (e.code === 'Space') { setPaused(!state.paused); e.preventDefault(); }
  else if (key === 'r') { resetSim(sim); resetCamera(); }
  else if (key === 'c') clearPlanets(sim);
  else if (key === 'g') nudgeGravity();
  else if (key === 't') nudgeTime();
  else if (key === 'm') audio.toggleMute();
  else if (key === 'l') {
    state.mode = state.mode === 'look' ? 'throw' : 'look';
    ui.setMode(state.mode);
  }
  else if (key === '+' || key === '=') zoomBy(0.78);
  else if (key === '-' || key === '_') zoomBy(1.28);
  else if (e.key.startsWith('Arrow')) {
    e.preventDefault();
    cam.resetting = false;
    if (e.key === 'ArrowLeft') cam.yaw += 0.14;
    if (e.key === 'ArrowRight') cam.yaw -= 0.14;
    if (e.key === 'ArrowUp') cam.pitch = Math.min(1.35, cam.pitch + 0.1);
    if (e.key === 'ArrowDown') cam.pitch = Math.max(-1.35, cam.pitch - 0.1);
  }
});

// Two planets already in orbit, so the scene is alive on arrival.
throwPlanet(sim, 'ocean', vec(13, 0, 0), vec(0, 0.6, 4.35));
throwPlanet(sim, 'moon', vec(-17, 3, 0), vec(0, -0.4, -3.75));
sim.thrown = 0;
sim.events.length = 0;

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if (!state.paused) stepSim(sim, dt * state.timeScale);

  for (const event of sim.events.splice(0)) {
    if (event.kind === 'caption') ui.showCaption(event.text);
    else if (event.kind === 'throw') audio.blip();
    else if (event.kind === 'eaten') { audio.swell(); world.flash(event.at); }
    else if (event.kind === 'merged') world.flash(event.at, '#F3EFE6');
  }

  // Hum follows the planet nearest the hole.
  let nearest = Infinity;
  for (const p of sim.planets) nearest = Math.min(nearest, length(p.pos));
  const nearness = nearest === Infinity ? 0
    : Math.min(1, Math.max(0, 1 - (nearest - horizonOf(sim)) / 16));
  audio.setNearness(nearness);

  updateCamera(dt);
  placeCamera();
  world.syncPlanets(sim, state.paused ? 0 : dt);
  world.update(sim, dt);
  ui.update(sim, state);
  world.renderer.render(world.scene, world.camera);
}
placeCamera();
requestAnimationFrame(frame);
