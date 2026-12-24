// main.js: boot, renderer, lights and the frame loop.
// Wiring only. Terrain lives in world.js, walking in movement.js,
// sky numbers in sky.js, weather in weather.js.
import * as THREE from 'three';
import { DAY_SECONDS } from './config.js';
import { makeTerrain } from './height.js';
import { createWorld } from './world.js';
import { buildCharacter, poseCharacter } from './character.js';
import { createMover, stepMover, jump } from './movement.js';
import { skyAt, sunDirection } from './sky.js';
import { createSkyView } from './skyView.js';
import { createWeather, stepWeather, weatherLabel } from './weather.js';
import { createToolState, useTool } from './tools.js';
import { createInput } from './input.js';
import { caption, setStats, setActiveTool, setNightUi, setSoundLabel, savePostcard } from './ui.js';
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

const sun = new THREE.DirectionalLight('#FFF1D6', 2.7);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -26; sun.shadow.camera.right = 26;
sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
sun.shadow.camera.far = 160;
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);
const moon = new THREE.DirectionalLight('#B9C8E8', 0);
scene.add(moon, moon.target);
const hemi = new THREE.HemisphereLight('#EAF2EE', '#8A7A5F', 1.0);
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
  setActiveTool(toolState.tool);
  history.replaceState(null, '', '?seed=' + seed);
}

function doJump() { if (jump(mover)) blipJump(); }

function doUse() {
  const ahead = 0.9;
  const x = mover.x + Math.sin(mover.heading) * ahead;
  const z = mover.z + Math.cos(mover.heading) * ahead;
  const result = useTool(toolState, weather, x, z, terrain.heightAt(x, z));
  if (result.plantAt) { world.plantTree(...result.plantAt); blipPlant(); }
  if (result.flagAt) { world.plantFlag(result.flagAt[0], result.flagAt[1], mover.heading); blipFlag(); }
  caption(result.caption);
}

const input = createInput(canvas, {
  jump: doJump,
  use: doUse,
  tool: t => { toolState.tool = t; setActiveTool(t); },
  mute: () => setSoundLabel(toggleMute()),
  interacted: initAudio
});

document.querySelectorAll('#tools button').forEach(b =>
  b.addEventListener('click', () => {
    initAudio();
    if (toolState.tool === b.dataset.tool) doUse();
    else { toolState.tool = b.dataset.tool; setActiveTool(b.dataset.tool); }
  }));
document.getElementById('useBtn').addEventListener('click', () => { initAudio(); doUse(); });
document.getElementById('jumpBtn').addEventListener('click', () => { initAudio(); doJump(); });
document.getElementById('newHills').addEventListener('click', () => {
  startWorld(Math.floor(Math.random() * 900000) + 10000);
  caption('New hills. Seed ' + seed + '.');
});
document.getElementById('postcardBtn').addEventListener('click', () =>
  savePostcard(renderer, scene, camera, seed));
document.getElementById('soundBtn').addEventListener('click', () => {
  initAudio(); setSoundLabel(toggleMute());
});

// Camera: follows behind at the player's chosen yaw and pitch.
// The yaw only changes when dragged, so held keys walk straight.
const camPos = new THREE.Vector3(6, 6, 10);
function updateCamera(dt) {
  const dist = 11.5;
  const cx = mover.x + Math.sin(input.camYaw) * Math.cos(input.camPitch) * dist;
  const cz = mover.z + Math.cos(input.camYaw) * Math.cos(input.camPitch) * dist;
  let cy = mover.y + 1.4 + Math.sin(input.camPitch) * dist;
  cy = Math.max(cy, terrain.heightAt(cx, cz) + 0.7);
  const ease = 1 - Math.exp(-5.5 * dt);       // frame-rate independent
  camPos.x += (cx - camPos.x) * ease;
  camPos.y += (cy - camPos.y) * ease;
  camPos.z += (cz - camPos.z) * ease;
  camera.position.copy(camPos);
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
caption('Walk anywhere. The hills keep going.');
camPos.set(mover.x + 6, mover.y + 5, mover.z + 9);

let last = performance.now(), elapsed = 0, chirpTimer = 6, statTimer = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  elapsed += dt;

  const vector = input.vector();
  stepMover(mover, vector, input.camYaw, input.yawDelta, dt, terrain.heightAt);
  input.yawDelta = 0;
  resolveColliders();
  world.update(mover.x, mover.z);
  world.animate(dt, elapsed);
  poseCharacter(character, mover, dt, elapsed);
  checkFinds();

  timeOfDay = (timeOfDay + dt / DAY_SECONDS) % 1;
  stepWeather(weather, dt);
  const snowing = weather.intensity > 0.03 && mover.y > 6.2;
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
  }

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
