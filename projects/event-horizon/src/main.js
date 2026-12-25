// main.js: wires it together. Camera, throwing, the frame loop, keys.
// Physics lives in sim.js, drawing in world.js, gestures in input.js.

import * as THREE from 'three';
import { TYPE_KEYS, TIME_MODES, GRAVITY_MODES } from './config.js';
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
// as well as a desktop. zoomFactor is how far the user has zoomed
// from that fit, so a resize or rotation refits round their zoom.
const cam = { yaw: 0.35, pitch: 0.42, dist: 36, fit: 36, zoom: 1, targetY: -1.2 };
function refit(aspect) {
  cam.fit = fitDistance(aspect);
  cam.targetY = targetYFor(aspect);
  cam.dist = cam.fit * cam.zoom;
}
const world = createWorld(canvas, refit);
const sim = createSim();
const audio = createAudio();

const state = {
  type: 'rocky',
  paused: false,
  timeIndex: 1,
  get timeScale() { return TIME_MODES[this.timeIndex]; }
};

function placeCamera() {
  const cp = Math.cos(cam.pitch);
  world.camera.position.set(
    cam.dist * cp * Math.sin(cam.yaw),
    cam.targetY + cam.dist * Math.sin(cam.pitch),
    cam.dist * cp * Math.cos(cam.yaw)
  );
  // Looking below the hole puts it above the middle of the screen.
  world.camera.lookAt(0, cam.targetY, 0);
}

function resetCamera() {
  cam.yaw = 0.35;
  cam.pitch = 0.42;
  cam.zoom = 1;
  refit(window.innerWidth / window.innerHeight);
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

const ui = createUi({
  onType: (key) => { state.type = key; ui.setType(key); audio.ensure(); },
  onPause: () => { state.paused = !state.paused; },
  onGravity: () => cycleGravity(),
  onTime: () => cycleTime(),
  onClear: () => clearPlanets(sim),
  onReset: () => { resetSim(sim); resetCamera(); },
  onPostcard: () => postcard(),
  onSound: () => { audio.ensure(); return audio.toggleMute(); }
});
ui.setType(state.type);
ui.showCaption('Drag anywhere to throw a planet. The dashed line is its path.');

function cycleGravity() {
  sim.gravityIndex = (sim.gravityIndex + 1) % GRAVITY_MODES.length;
  ui.showCaption(`Gravity: ${GRAVITY_MODES[sim.gravityIndex].name}. Orbits will notice.`);
}
function cycleTime() {
  state.timeIndex = (state.timeIndex + 1) % TIME_MODES.length;
  ui.showCaption(`Time x${state.timeScale}.`);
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
  onOrbit: (dx, dy) => {
    cam.yaw -= dx * 0.005;
    cam.pitch = Math.min(1.35, Math.max(-1.35, cam.pitch + dy * 0.005));
  },
  onZoom: (factor) => {
    cam.zoom = Math.min(2.2, Math.max(0.35, cam.zoom * factor));
    cam.dist = cam.fit * cam.zoom;
  }
});

window.addEventListener('keydown', (e) => {
  audio.ensure();
  const key = e.key.toLowerCase();
  if (key >= '1' && key <= '4') {
    state.type = TYPE_KEYS[Number(key) - 1];
    ui.setType(state.type);
  } else if (e.code === 'Space') { state.paused = !state.paused; e.preventDefault(); }
  else if (key === 'r') { resetSim(sim); resetCamera(); }
  else if (key === 'c') clearPlanets(sim);
  else if (key === 'g') cycleGravity();
  else if (key === 't') cycleTime();
  else if (key === 'm') audio.toggleMute();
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

  placeCamera();
  world.syncPlanets(sim, state.paused ? 0 : dt);
  world.update(sim, dt);
  ui.update(sim, state);
  world.renderer.render(world.scene, world.camera);
}
placeCamera();
requestAnimationFrame(frame);
