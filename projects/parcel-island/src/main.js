// main.js: boot, renderer, lights, camera and the frame loop.
// Wiring and game triggers only. Driving maths is in
// driving.js, the round in deliveries.js, secrets in
// secrets.js, the island in island.js and buildings.js.
import * as THREE from 'three';
import { COL, SPAWN, RAMPS, BELL_ROPE, BOTTLE, GOLDEN,
  RING_R } from './config.js';
import { surfaceAt, heightAt } from './terrain.js';
import { newTrike, stepTrike, resolveCollisions, forwardOf } from './driving.js';
import { newRound, pickup, deliver, applyBanked, tickRound,
  objectiveOf } from './deliveries.js';
import { newSecrets, award, secretCount, check } from './secrets.js';
import { skyState, sunFaceAtCycle } from './sky.js';
import { newCamera, stepCamera, clampDt, springStep } from './movement.js';
import { buildBuildings, updateBuildings, colliders, ringBell } from './buildings.js';
import { buildIsland, updateIsland, knockables, islandDyn } from './island.js';
import { buildTrike, updateTrike, trikeDyn } from './trike.js';
import { initInput, keys } from './input.js';
import { initAudio, setMuted, engineSound, sounds } from './audio.js';
import * as ui from './ui.js';
import { S } from './state.js';

/* ---------- renderer, scene, lights ---------- */
const canvas = document.getElementById('scene');
S.renderer = new THREE.WebGLRenderer({
  canvas, antialias: true, preserveDrawingBuffer: true
});
S.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
S.renderer.shadowMap.enabled = true;
S.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
S.renderer.toneMapping = THREE.ACESFilmicToneMapping;
S.renderer.toneMappingExposure = 1.08;

S.scene = new THREE.Scene();
S.scene.background = new THREE.Color('#F2E3C2');
S.scene.fog = new THREE.FogExp2('#DCE8DC', 0.0042);
S.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 700);

S.sun = new THREE.DirectionalLight('#FFF1D6', 2.6);
S.sun.castShadow = true;
S.sun.shadow.mapSize.set(2048, 2048);
S.sun.shadow.camera.left = -34; S.sun.shadow.camera.right = 34;
S.sun.shadow.camera.top = 34; S.sun.shadow.camera.bottom = -34;
S.sun.shadow.camera.near = 10; S.sun.shadow.camera.far = 220;
S.sun.shadow.bias = -0.0002;
S.sun.shadow.normalBias = 0.04;
S.sun.shadow.radius = 4;
S.scene.add(S.sun, S.sun.target);
S.moon = new THREE.DirectionalLight('#B9C8E8', 0);
S.moon.position.set(-60, 80, 50);
S.scene.add(S.moon);
S.hemi = new THREE.HemisphereLight('#BFD9EA', '#8A7A5F', 1.0);
S.scene.add(S.hemi);
S.fill = new THREE.DirectionalLight('#B9D2E8', 0.4);
S.fill.position.set(-50, 40, 60);
S.scene.add(S.fill);

function resize() {
  S.renderer.setSize(window.innerWidth, window.innerHeight);
  S.camera.aspect = window.innerWidth / window.innerHeight;
  S.camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

buildIsland();
buildBuildings();
buildTrike();

/* ---------- game state ---------- */
const trike = newTrike(SPAWN.x, SPAWN.z, SPAWN.heading);
trike.y = surfaceAt(trike.x, trike.z).h;
// Spring camera from movement.js, framed behind the trike
// from the first frame. snapCamera re-frames after a reset.
let camState = newCamera(cameraTarget());
function cameraTarget() {
  return {
    x: trike.x, y: trike.y, z: trike.z, heading: trike.heading,
    vx: trike.vx, vz: trike.vz, speed: trike.speed
  };
}
function snapCamera() {
  S.camYaw = 0;
  camState = newCamera(cameraTarget(), 0, S.camPitch);
}
const round = newRound();
const secrets = newSecrets();
let bellCooldown = 0, gullStopTime = 0, driftHold = 0;
let rampCooldown = 0, bottleFound = false, goldenFound = false;
let splashCooldown = 0;

function awardSecret(id) {
  const def = award(secrets, id);
  if (!def) return;
  ui.toast('Secret found: ' + def.name);
  sounds.pop();
  ui.renderSecrets(secrets);
  refreshCounters();
}
function refreshCounters() {
  ui.setCounters(round.delivered, round.streak,
    secretCount(secrets), secrets.total);
}
ui.renderSecrets(secrets);
refreshCounters();
ui.caption('Pick up a parcel at the depot. The beacon shows the way.');

function startRound() {
  if (S.started) return;
  S.started = true;
  ui.caption('The round is on. Depot first.');
  // The hint has done its job once you are moving.
  setTimeout(() => ui.fadeHint(), 6500);
}
function resetTrike() {
  const a = Math.atan2(trike.z, trike.x);
  trike.x = Math.cos(a) * RING_R;
  trike.z = Math.sin(a) * RING_R;
  // Tangent heading: forward (sin h, -cos h) along the ring,
  // same direction as spawn travel.
  trike.heading = Math.atan2(-Math.sin(a), -Math.cos(a));
  trike.vx = 0; trike.vz = 0; trike.vy = 0;
  trike.airborne = false;
  trike.y = surfaceAt(trike.x, trike.z).h;
  snapCamera();
  ui.caption('Back on the ring road.');
}

/* ---------- splash particles ---------- */
const SPLASH_N = 240;
const splashPos = new Float32Array(SPLASH_N * 3);
const splashVel = new Float32Array(SPLASH_N * 3);
const splashLife = new Float32Array(SPLASH_N);
const splashGeo = new THREE.BufferGeometry();
splashGeo.setAttribute('position',
  new THREE.BufferAttribute(splashPos, 3));
const splash = new THREE.Points(splashGeo, new THREE.PointsMaterial({
  color: '#DFF2F5', size: 0.22, transparent: true, opacity: 0.9
}));
splash.frustumCulled = false;
S.scene.add(splash);
let splashIdx = 0;
function spawnSplash(x, y, z, n, spread) {
  for (let i = 0; i < n; i++) {
    const j = splashIdx = (splashIdx + 1) % SPLASH_N;
    splashPos[j * 3] = x; splashPos[j * 3 + 1] = y; splashPos[j * 3 + 2] = z;
    splashVel[j * 3] = (Math.random() - 0.5) * spread;
    splashVel[j * 3 + 1] = 2 + Math.random() * 3;
    splashVel[j * 3 + 2] = (Math.random() - 0.5) * spread;
    splashLife[j] = 0.7;
  }
}
function updateSplash(dt) {
  for (let j = 0; j < SPLASH_N; j++) {
    if (splashLife[j] <= 0) { splashPos[j * 3 + 1] = -50; continue; }
    splashLife[j] -= dt;
    splashVel[j * 3 + 1] -= 12 * dt;
    splashPos[j * 3] += splashVel[j * 3] * dt;
    splashPos[j * 3 + 1] += splashVel[j * 3 + 1] * dt;
    splashPos[j * 3 + 2] += splashVel[j * 3 + 2] * dt;
  }
  splashGeo.attributes.position.needsUpdate = true;
}

/* ---------- input and buttons ---------- */
initInput(canvas, {
  onFirstInput() { initAudio(); startRound(); },
  reset: resetTrike,
  mute() { toggleSound(); }
});
function toggleSound() {
  initAudio();
  setMuted(!S.muted);
  document.querySelector('[data-action="sound"]').textContent =
    S.muted ? 'Sound off' : 'Sound on';
}
document.getElementById('menuBtn').addEventListener('click', () => {
  initAudio();
  ui.renderSecrets(secrets);
  ui.toggleMenu(!ui.menuOpen());
});
document.getElementById('menuClose').addEventListener('click', () => {
  ui.toggleMenu(false);
});
document.querySelectorAll('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => {
    initAudio();
    const action = btn.dataset.action;
    if (action === 'sound') toggleSound();
    else if (action === 'reset') { resetTrike(); ui.toggleMenu(false); }
    else if (action === 'postcard') savePostcard();
    else if (action === 'how') {
      const how = document.getElementById('howText');
      how.hidden = !how.hidden;
    }
  });
});
function savePostcard() {
  S.renderer.render(S.scene, S.camera);
  canvas.toBlob(blob => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'parcel-island-postcard.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    awardSecret('postcard');
    ui.caption('Postcard saved.');
  }, 'image/png');
}

/* ---------- secrets and triggers ---------- */
function checkTriggers(dt, surf, sky) {
  bellCooldown = Math.max(0, bellCooldown - dt);
  const distTo = (x, z) => Math.hypot(trike.x - x, trike.z - z);
  if (bellCooldown === 0 && distTo(BELL_ROPE.x, BELL_ROPE.z) < 3.4 &&
      Math.abs(trike.speed) < 4.5) {
    bellCooldown = 6;
    ringBell();
    sounds.bell();
    islandDyn.gullMode = 'scatter';
    islandDyn.gullTimer = 5;
    awardSecret('bell');
    ui.caption('The bell tolls. Gulls everywhere.');
  }
  if (surf.kind === 'quay' && Math.abs(trike.speed) < 0.6) {
    gullStopTime += dt;
    if (gullStopTime > 1.6 && islandDyn.gullMode !== 'gather') {
      islandDyn.gullMode = 'gather';
      islandDyn.gullTimer = 7;
      sounds.gull();
      awardSecret('gulls');
      ui.caption('Crumbs out. The gulls approve.');
    }
  } else gullStopTime = 0;
  if (!bottleFound && distTo(BOTTLE.x, BOTTLE.z) < 2.6) {
    bottleFound = true;
    islandDyn.bottle.visible = false;
    awardSecret('bottle');
    ui.caption('Note in the bottle: "Mind the cones. - B"');
  }
  if (!goldenFound && distTo(GOLDEN.x, GOLDEN.z) < 2.8) {
    goldenFound = true;
    islandDyn.golden.visible = false;
    awardSecret('golden');
    ui.caption('The golden parcel. Heavy, probably biscuits.');
  }
  if (check.drift(trike.driftAngle, trike.speed)) {
    driftHold += dt;
    if (driftHold > 1.1) awardSecret('drift');
  } else driftHold = 0;
  splashCooldown = Math.max(0, splashCooldown - dt);
  if (surf.kind === 'water' && Math.abs(trike.speed) > 4) {
    spawnSplash(trike.x, 0.25, trike.z, 3, 3.5);
    if (check.splash(surf.kind, Math.abs(trike.speed))) {
      awardSecret('splash');
      if (splashCooldown === 0) { sounds.splash(); splashCooldown = 2; }
    }
  }
  const cones = knockables.filter(k => k.kind === 'cone');
  if (check.cones(cones.filter(k => k.down).length, cones.length)) {
    awardSecret('cones');
  }
  void sky;
}

function checkDelivery(sky) {
  const obj = objectiveOf(round);
  const d = Math.hypot(trike.x - obj.x, trike.z - obj.z);
  if (d > 3.4 || trike.airborne) return;
  if (round.phase === 'toDepot') {
    const target = pickup(round);
    const banked = applyBanked(round);
    sounds.pickup();
    ui.caption('Parcel for ' + target.name + '.' +
      (banked ? ' Combo time +' + banked + ' s.' : '') +
      (round.special ? ' The keeper is waiting.' : ''));
  } else {
    const wasNight = check.night(sky.day);
    const res = deliver(round);
    sounds.chime();
    ui.caption('Delivered to ' + obj.label.replace('Deliver to ', '') +
      '. Streak ' + res.streak + '.');
    if (res.wasSpecial) awardSecret('keeper');
    if (wasNight) awardSecret('night');
    if (check.streak5(res.streak)) awardSecret('streak5');
    if (check.streak10(res.streak)) awardSecret('streak10');
    if (check.ten(res.delivered)) awardSecret('ten');
    refreshCounters();
  }
}

/* ---------- knockables ---------- */
function updateKnockables(dt) {
  for (const k of knockables) {
    const dx = trike.x - k.x, dz = trike.z - k.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.15 && Math.abs(trike.speed) > 2 && !trike.airborne) {
      const push = Math.min(9, Math.abs(trike.speed) * 0.75);
      const inv = 1 / (d || 1);
      k.vx = -dx * inv * push + trike.vx * 0.35;
      k.vz = -dz * inv * push + trike.vz * 0.35;
      if (!k.down) {
        k.down = true;
        k.tipDir = dx > 0 ? -1 : 1;
        sounds.thud();
      }
    }
    k.x += k.vx * dt; k.z += k.vz * dt;
    const damp = Math.exp(-3.2 * dt);
    k.vx *= damp; k.vz *= damp;
    k.y = surfaceAt(k.x, k.z).h;
    k.tip = Math.min(1, k.tip + (k.down ? dt * 3.4 : 0));
    k.group.position.set(k.x, k.y, k.z);
    k.group.rotation.z = k.tip * k.tipDir * 1.35;
    k.group.rotation.y += (Math.abs(k.vx) + Math.abs(k.vz)) * dt * 0.4;
  }
}

/* ---------- sky application ---------- */
function applySky(sky) {
  const set = (colour, c) =>
    colour.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
  set(S.scene.fog.color, sky.fog);
  set(S.scene.background, sky.horizon);
  set(S.sun.color, sky.sunColour);
  S.sun.intensity = sky.sunIntensity;
  S.moon.intensity = sky.moonIntensity;
  set(S.hemi.color, sky.hemiSky);
  set(S.hemi.groundColor, sky.hemiGround);
  S.hemi.intensity = sky.hemiIntensity;
  S.fill.intensity = 0.14 + sky.day * 0.3;
  // Sun arcs west as sunFace falls; shadows follow the trike.
  const elev = Math.asin(Math.max(-0.25, Math.min(1, S.sunFace)));
  const azim = 0.7 + (1 - S.sunFace) * 0.9;
  const sunDir = new THREE.Vector3(
    Math.cos(elev) * Math.sin(azim), Math.sin(elev),
    -Math.cos(elev) * Math.cos(azim));
  S.sun.position.copy(trikePos()).addScaledVector(sunDir, 95);
  S.sun.target.position.copy(trikePos());
  S.skyMat.uniforms.uSunDir.value.copy(sunDir);
  S.sunDisc.position.copy(trikePos()).addScaledVector(sunDir, 290);
}
function trikePos() {
  return new THREE.Vector3(trike.x, trike.y, trike.z);
}

/* ---------- frame loop ---------- */
// Physics runs at a fixed 120 Hz whatever the display does,
// so steering and acceleration feel the same on a 30 Hz phone
// and a 120 Hz desktop. Rendering and the day cycle use the
// frame time, clamped so a hitch cannot leap the world.
const clock = new THREE.Clock();
const STEP = 1 / 120;
let accumulator = 0;
const suspY = { x: trike.y, v: 0 };
const slopePitch = { x: 0, v: 0 };
const slopeRoll = { x: 0, v: 0 };
const squashSpring = { x: 0, v: 0 };

function physicsStep(input) {
  const surf = surfaceAt(trike.x, trike.z);
  const env = surf.kind === 'water'
    ? { gripMul: 0.55, dragMul: 14, topMul: 0.45 }
    : surf.kind === 'grass'
      ? { gripMul: 0.82, dragMul: 5, topMul: 0.74 }
      : { gripMul: 1, dragMul: 1, topMul: 1 };
  stepTrike(trike, input, STEP, env);
  resolveCollisions(trike, colliders);
  // Keep the trike on the island shelf.
  const rr = Math.hypot(trike.x, trike.z);
  if (rr > 86) {
    trike.x *= 86 / rr; trike.z *= 86 / rr;
    trike.vx *= 0.4; trike.vz *= 0.4;
  }
  // Vertical: ramps launch, gravity lands, squash on touchdown.
  rampCooldown = Math.max(0, rampCooldown - STEP);
  const groundH = surfaceAt(trike.x, trike.z).h;
  if (!trike.airborne && rampCooldown === 0 && trike.speed > 9) {
    for (const ramp of RAMPS) {
      if (Math.hypot(trike.x - ramp.x, trike.z - ramp.z) < 2.3) {
        const f = forwardOf(trike.heading);
        const rf = forwardOf(ramp.heading);
        if (f.x * rf.x + f.z * rf.z > 0.72) {
          trike.airborne = true;
          trike.airTime = 0;
          trike.vy = trike.speed * 0.36;
          rampCooldown = 2.5;
        }
      }
    }
  }
  if (trike.airborne) {
    trike.airTime += STEP;
    trike.vy -= 23 * STEP;
    trike.y += trike.vy * STEP;
    if (trike.y <= groundH) {
      trike.y = groundH;
      trike.airborne = false;
      squashSpring.x = 1; squashSpring.v = 0;
      if (check.bigAir(trike.airTime)) awardSecret('bigair');
      spawnSplash(trike.x, groundH + 0.2, trike.z, 8, 2.5);
      sounds.thud();
    }
  } else {
    trike.y = groundH;
  }
  return surf;
}

function animate() {
  requestAnimationFrame(animate);
  const dt = clampDt(clock.getDelta());
  S.time += dt;
  const t = S.time;

  // The island cycles on its own: 270 seconds, morning first.
  S.cycleT += dt;
  S.sunFace = sunFaceAtCycle(S.cycleT);
  const sky = skyState(S.sunFace);

  const input = S.started ? keys
    : { throttle: 0, steer: 0, handbrake: false };
  accumulator = Math.min(accumulator + dt, 0.25);
  let surf = surfaceAt(trike.x, trike.z);
  let steps = 0;
  while (accumulator >= STEP && steps < 30) {
    surf = physicsStep(input);
    accumulator -= STEP;
    steps++;
  }
  if (steps === 30) accumulator = 0;

  if (tickRound(round, dt) === 'timeout') {
    ui.caption('Out of time. The parcel still counts, streak over.');
    refreshCounters();
  }
  checkDelivery(sky);
  checkTriggers(dt, surf, sky);
  updateKnockables(dt);
  updateSplash(dt);

  // Place the trike mesh. Height, slope pitch and roll all
  // ride springs, so bumps read as suspension, not jitter.
  const f = forwardOf(trike.heading);
  const aheadH = heightAt(trike.x + f.x * 2, trike.z + f.z * 2);
  const behindH = heightAt(trike.x - f.x * 2, trike.z - f.z * 2);
  const sideH = heightAt(trike.x - f.z * 2, trike.z + f.x * 2);
  const otherSideH = heightAt(trike.x + f.z * 2, trike.z - f.x * 2);
  if (trike.airborne) {
    suspY.x = trike.y; suspY.v = 0;
  } else {
    springStep(suspY, trike.y, 14, dt);
  }
  springStep(slopePitch, trike.airborne
    ? Math.max(-0.4, Math.min(0.45, -trike.vy * 0.028))
    : Math.atan2(behindH - aheadH, 4) * 0.8, 10, dt);
  springStep(slopeRoll, trike.airborne ? 0
    : Math.atan2(sideH - otherSideH, 4) * 0.55, 10, dt);
  springStep(squashSpring, 0, 11, dt);
  trikeDyn.group.position.set(trike.x, suspY.x, trike.z);
  trikeDyn.group.rotation.order = 'YXZ';
  trikeDyn.group.rotation.y = -trike.heading;
  trikeDyn.group.rotation.x = slopePitch.x;
  trikeDyn.group.rotation.z = slopeRoll.x +
    trike.steer * Math.min(0.34, Math.abs(trike.speed) * 0.016) +
    trike.driftAngle * 0.22;
  const sq = 1 - squashSpring.x * 0.16;
  const sqSide = Math.min(1.08, 2 - sq);
  trikeDyn.body.scale.set(sqSide, sq, sqSide);
  updateTrike(dt, t, trike, round.phase === 'carrying');

  // Beacon and chevron point at the objective.
  const obj = objectiveOf(round);
  const objDist = Math.hypot(trike.x - obj.x, trike.z - obj.z);
  islandDyn.beacon.position.set(obj.x, surfaceAt(obj.x, obj.z).h, obj.z);
  const toObj = Math.atan2(obj.x - trike.x, -(obj.z - trike.z));
  const chevDist = Math.min(7, Math.max(3.4, objDist - 2.5));
  const cx = trike.x + Math.sin(toObj) * chevDist;
  const cz = trike.z - Math.cos(toObj) * chevDist;
  islandDyn.chevron.position.set(cx, surfaceAt(cx, cz).h + 0.16, cz);
  islandDyn.chevron.rotation.z = -toObj;
  islandDyn.chevron.visible = objDist > 4.5;

  updateIsland(dt, t, sky);
  updateBuildings(dt, t, sky);
  applySky(sky);

  // Camera: spring chase from movement.js. Drag look decays
  // back behind the trike while driving. Distance, lookahead
  // and FOV are clamped in the spring step, and corrupt state
  // re-snaps to spawn framing instead of zooming away.
  if (Math.abs(trike.speed) > 3) {
    S.camYaw *= Math.exp(-dt * 0.55);
  }
  const groundUnderCam = heightAt(camState.pos.x, camState.pos.z);
  stepCamera(camState, cameraTarget(), dt, {
    yaw: S.camYaw, pitch: S.camPitch, groundY: groundUnderCam
  });
  S.camera.position.set(camState.pos.x, camState.pos.y, camState.pos.z);
  S.camera.lookAt(camState.look.x, camState.look.y, camState.look.z);
  if (Math.abs(S.camera.fov - camState.fov) > 0.01) {
    S.camera.fov = camState.fov;
    S.camera.updateProjectionMatrix();
  }

  // HUD.
  ui.setObjective(obj.label, objDist);
  ui.setTimer(round.timerMax ? round.timer / round.timerMax : 0,
    round.timer, round.phase === 'carrying');
  ui.setSpeed(Math.abs(trike.speed) * 1.85);
  engineSound(S.started ? trike.speed : 0, input.throttle);

  S.renderer.render(S.scene, S.camera);
}
animate();
