// main.js: boot, renderer, lights and the frame loop.
// Wiring only. Terrain lives in world.js, walking in movement.js,
// sky numbers in sky.js, weather in weather.js.
import * as THREE from 'three';
import { DAY_SECONDS, SNOW_Y, PLANT_REPEAT, CAM_DIST } from './config.js';
import { makeTerrain } from './height.js';
import { createWorld } from './world.js';
import { buildCharacter, poseCharacter } from './character.js';
import { createMover, stepMover, jump, createStepper, advanceStepper, createCameraSpring, stepCameraSpring } from './movement.js';
import { skyAt, sunDirection } from './sky.js';
import { createSkyView } from './skyView.js';
import { createWeather, stepWeather, weatherLabel } from './weather.js';
import { createToolState, applyTool, rainLit } from './tools.js';
import { createInput } from './input.js';
import { caption, setStats, initHint, setRainLit, setNightUi, setSoundLabel, toggleMenu, savePostcard } from './ui.js';
import { initAudio, setRainLevel, blipPlant, blipFlag, blipFind, blipJump, chirp, toggleMute } from './audio.js';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#DCE9E4');
scene.fog = new THREE.Fog('#DCE9E4', 55, 125);
const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 600);

const sun = new THREE.DirectionalLight('#FFF1D6', 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight('#B9C8E8', 0);
scene.add(moon, moon.target);
const hemi = new THREE.HemisphereLight('#EAF2EE', '#8A7A5F', 0.8);
scene.add(hemi);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const skyView = createSkyView(scene);
const character = buildCharacter();
scene.add(character.root);

// Seed from the URL so a world can be shared as a link.
const urlSeed = parseInt(new URLSearchParams(location.search).get('seed'), 10);
let seed = Number.isFinite(urlSeed) ? urlSeed : 481516;
let terrain, world, mover, weather, toolState, findsFound, timeOfDay;

function startWorld(newSeed) {
  seed = newSeed;
  if (world) world.dispose();
  terrain = makeTerrain(seed);
  world = createWorld(scene, terrain, seed);
  mover = createMover(0, 0);
  mover.y = terrain.heightAt(0, 0);
  mover.heading = Math.atan2(-Math.sin(0.6), -Math.cos(0.6));
  weather = createWeather();
  toolState = createToolState();
  findsFound = 0;
  timeOfDay = 0.36;                    // mid-morning
  world.update(0, 0);
  setRainLit(false);
  history.replaceState(null, '', '?seed=' + seed);
}

function doJump() { if (jump(mover)) blipJump(); }

// Tools apply at once, in front of the traveller. Holding Plant
// repeats with a scatter, so a held key grows a small grove.
function doTool(tool, scatter = 0) {
  const ahead = 0.9;
  let x = mover.x + Math.sin(mover.heading) * ahead;
  let z = mover.z + Math.cos(mover.heading) * ahead;
  if (scatter) {
    x += (Math.random() - 0.5) * 2 * scatter;
    z += (Math.random() - 0.5) * 2 * scatter;
  }
  const result = applyTool(toolState, weather, tool, x, z, terrain.heightAt(x, z));
  if (result.plantAt) { world.plantTree(...result.plantAt); blipPlant(); }
  if (result.flagAt) { world.plantFlag(result.flagAt[0], result.flagAt[1], mover.heading); blipFlag(); }
  if (tool === 'rain') setRainLit(rainLit(weather));
  if (!scatter) caption(result.caption);
}
let plantHeld = false, plantTimer = 0;

const input = createInput(canvas, {
  jump: doJump,
  tool: t => doTool(t),
  plantHold: held => { plantHeld = held; plantTimer = 0; },
  menu: () => toggleMenu(),
  interacted: initAudio
});

document.querySelectorAll('#tools button').forEach(b => {
  b.addEventListener('pointerdown', e => {
    e.preventDefault(); initAudio(); doTool(b.dataset.tool);
    if (b.dataset.tool === 'plant') { plantHeld = true; plantTimer = 0; }
  });
  const release = () => { if (b.dataset.tool === 'plant') plantHeld = false; };
  b.addEventListener('pointerup', release);
  b.addEventListener('pointerleave', release);
  b.addEventListener('pointercancel', release);
});
document.getElementById('jumpBtn').addEventListener('click', () => { initAudio(); doJump(); });
document.getElementById('menuBtn').addEventListener('click', () => { initAudio(); toggleMenu(); });
document.getElementById('helpBtn').addEventListener('click', () => {
  const help = document.getElementById('help');
  help.hidden = !help.hidden;
});
document.getElementById('newHills').addEventListener('click', () => {
  startWorld(Math.floor(Math.random() * 900000) + 10000);
  toggleMenu(false);
  caption('New hills. Seed ' + seed + '.');
});
document.getElementById('postcardBtn').addEventListener('click', () =>
  savePostcard(renderer, scene, camera, seed));
document.getElementById('soundBtn').addEventListener('click', () => {
  initAudio(); setSoundLabel(toggleMute());
});

// Camera: follows behind at the player's chosen yaw and pitch.
// The yaw only changes when dragged, so held keys walk straight.
const camSpring = createCameraSpring(6, 6, 10);
function updateCamera(dt) {
  const cx = mover.x + Math.sin(input.camYaw) * Math.cos(input.camPitch) * CAM_DIST;
  const cz = mover.z + Math.cos(input.camYaw) * Math.cos(input.camPitch) * CAM_DIST;
  let cy = mover.y + 1.4 + Math.sin(input.camPitch) * CAM_DIST;
  cy = Math.max(cy, terrain.heightAt(cx, cz) + 0.7);
  stepCameraSpring(camSpring, [cx, cy, cz], [mover.x, mover.y + 1.25, mover.z], dt);
  camera.position.set(camSpring.x, camSpring.y, camSpring.z);
  camera.lookAt(mover.x, mover.y + 1.25, mover.z);
}

function resolveColliders() {
  for (const c of world.allColliders()) {
    const dx = mover.x - c.x, dz = mover.z - c.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.001 && d < c.r) {
      mover.x = c.x + (dx / d) * c.r;
      mover.z = c.z + (dz / d) * c.r;
    }
  }
}

function checkFinds() {
  for (const f of world.allFinds()) {
    if (f.found) continue;
    if (Math.hypot(mover.x - f.x, mover.z - f.z) < f.radius) {
      f.found = true;
      findsFound++;
      caption(f.caption, 6000);
      blipFind();
    }
  }
}

startWorld(seed);
initHint();
caption('Walk anywhere. The hills keep going.');
camSpring.x = mover.x + 6; camSpring.y = mover.y + 5; camSpring.z = mover.z + 9;

let last = performance.now(), elapsed = 0, chirpTimer = 6, statTimer = 0;
const stepper = createStepper();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;

  if (plantHeld) {
    plantTimer += dt;
    if (plantTimer >= PLANT_REPEAT) { plantTimer = 0; doTool('plant', 0.7); }
  }
  const vector = input.vector();
  const yawDelta = input.yawDelta;
  input.yawDelta = 0;
  let firstStep = true;
  advanceStepper(stepper, dt, h => {
    stepMover(mover, vector, input.camYaw, firstStep ? yawDelta : 0, h, terrain.heightAt);
    firstStep = false;
    resolveColliders();
  });
  world.update(mover.x, mover.z);
  world.animate(dt, elapsed);
  poseCharacter(character, mover, dt, elapsed);
  checkFinds();

  timeOfDay = (timeOfDay + dt / DAY_SECONDS) % 1;
  stepWeather(weather, dt);
  const snowing = weather.intensity > 0.03 && mover.y > SNOW_Y;
  const sunDir = sunDirection(timeOfDay);
  const sky = skyAt(sunDir[1], weather.cloud);

  scene.background.setRGB(...sky.sky);
  scene.fog.color.setRGB(...sky.fog);
  scene.fog.near = sky.fogNear;
  scene.fog.far = sky.fogFar;
  sun.position.set(mover.x + sunDir[0] * 70, mover.y + Math.max(sunDir[1], 0.04) * 70, mover.z + sunDir[2] * 70);
  sun.target.position.set(mover.x, mover.y, mover.z);
  sun.color.setRGB(...sky.sunColour);
  sun.intensity = sky.sunIntensity;
  moon.position.set(mover.x - sunDir[0] * 60, mover.y + 45, mover.z - sunDir[2] * 60);
  moon.target.position.set(mover.x, mover.y, mover.z);
  moon.intensity = sky.moonIntensity;
  hemi.color.setRGB(...sky.hemiSky);
  hemi.groundColor.setRGB(...sky.hemiGround);
  hemi.intensity = sky.hemiIntensity;
  world.windowMat.emissiveIntensity = sky.windowGlow * 1.6;
  world.water.material.opacity = 0.68 + sky.day * 0.16;
  setNightUi(sky.nightUi);
  setRainLevel(snowing ? weather.intensity * 0.3 : weather.intensity);

  skyView.update(sky, sunDir, weather, mover, snowing, dt, elapsed, terrain.heightAt);
  updateCamera(dt);

  chirpTimer -= dt;
  if (chirpTimer <= 0) {
    chirpTimer = 5 + Math.random() * 9;
    if (sky.day > 0.7 && weather.intensity < 0.1) chirp();
  }
  statTimer -= dt;
  if (statTimer <= 0) {
    statTimer = 0.25;
    setStats(mover.distance, findsFound, seed, weatherLabel(weather, snowing));
    setRainLit(rainLit(weather));
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
