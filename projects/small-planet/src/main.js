// main.js: boot, renderer, scene, lights and the frame loop.
// Wiring only. Feature logic lives in the other modules.
//
// Small Planet. One seeded planet, one small character, gravity to
// the centre. Start with docs/architecture.md for the module map and
// docs/planet-maths.md for the maths worth reading.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, SUN_BASE, BOARD_H, angleForUnits } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, initSky, snapCamera, updateCamera, updateSky, fireflies } from './planet.js';
import { FOG_DENSITY } from './atmosphere.js';
import { PHYS_STEP, advanceAccumulator, updateSunCycle, sunAxisFor,
  sailVisible, stonePickupRadius } from './movement.js';
import { buildPlanet } from './world.js';
import { char, buildCharacter, moveCharacter, updateJump, placeCharacter, snapshotPrev } from './character.js';
import { boat, wake, buildBoat, placeBoat, boardBoat, toggleSail } from './boat.js';
import { jump } from './tools.js';
import { initInput } from './input.js';
import { caption, setStonesLabel, setFoundLabel, toast,
  updateSailUI } from './ui.js';
import { blip, setMuted, isMuted } from './audio.js';
import { checkDiscoveries, resetCurrentDiscoveries,
  LANDMARK_COUNT } from './explore.js';

/* ---------- renderer and scene ---------- */

const canvas = document.getElementById('scene');
S.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
S.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
S.renderer.shadowMap.enabled = true;
S.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// ACES tone mapping rolls highlights off gently instead of
// clipping to white, which was half the washed-out look.
S.renderer.toneMapping = THREE.ACESFilmicToneMapping;
S.renderer.toneMappingExposure = 1.08;

S.scene = new THREE.Scene();
// Fallback behind the sky dome, and haze that matches the sky
// horizon so the far side of the planet melts into it.
S.scene.background = new THREE.Color('#F2E3C2');
S.scene.fog = new THREE.FogExp2('#DCE8DC', FOG_DENSITY);
S.camera = new THREE.PerspectiveCamera(42, 1, 0.25, 400);

S.sun = new THREE.DirectionalLight('#FFF1D6', 2.6);
S.sun.position.copy(SUN_DIR).multiplyScalar(40);
S.sun.castShadow = true;
S.sun.shadow.mapSize.set(2048, 2048);
S.sun.shadow.camera.left = -15; S.sun.shadow.camera.right = 15;
S.sun.shadow.camera.top = 15; S.sun.shadow.camera.bottom = -15;
S.sun.shadow.camera.near = 12;
S.sun.shadow.camera.far = 80;
S.sun.shadow.bias = -0.0002;
S.sun.shadow.normalBias = 0.03;
S.sun.shadow.radius = 4;
S.scene.add(S.sun);
// Moonlight from the opposite side, so the night side is lit
// enough to read terrain, water and the boat. No shadows.
S.moon = new THREE.DirectionalLight('#B9C8E8', 0);
S.moon.position.copy(SUN_DIR).multiplyScalar(-40);
S.scene.add(S.moon);
S.hemi = new THREE.HemisphereLight('#BFD9EA', '#8A7A5F', 1.0);
S.scene.add(S.hemi);
// Cool fill from the opposite side, no shadows. It lifts the
// shadow side of trees and houses so shading reads soft, not
// black on one side and blown out on the other.
S.fill = new THREE.DirectionalLight('#B9D2E8', 0.45);
S.fill.position.copy(SUN_DIR).multiplyScalar(-30);
S.fill.position.y += 18;
S.scene.add(S.fill);

function resize() {
  S.renderer.setSize(window.innerWidth, window.innerHeight);
  S.camera.aspect = window.innerWidth / window.innerHeight;
  S.camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

initSky();
buildCharacter();
buildBoat();
initInput(canvas, {
  jump, toggleSail,
  newPlanet() {
    buildPlanet(Math.floor(Math.random() * 900000) + 100000);
    snapCamera();
    caption('New planet. Seed ' + S.seed + '.');
  },
  resetFound() {
    resetCurrentDiscoveries();
    setFoundLabel(0, LANDMARK_COUNT);
    caption('Discoveries reset for this planet.');
  },
  toggleSound() {
    return setMuted(!isMuted());
  },
  postcard() {
    // Render one frame, then capture it. No UI in the picture.
    S.renderer.render(S.scene, S.camera);
    S.renderer.domElement.toBlob(blob => {
      if (!blob) { caption('Postcard failed.'); return; }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'small-planet-' + S.seed + '.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      caption('Postcard saved.');
    }, 'image/png');
  }
});

/* ---------- main loop ---------- */

const clock = new THREE.Clock();
const SUN_AXIS = sunAxisFor(SUN_BASE);
let physAcc = 0;
let moving = false;

function physicsStep() {
  // Snapshot for render interpolation before the step moves
  // anything; placeCharacter renders between prev and current.
  snapshotPrev();
  moving = S.interacted ? moveCharacter(PHYS_STEP) : false;
  updateJump(PHYS_STEP);
  // Boarding threshold, checked every physics step: wade below
  // BOARD_H and the boat is under you that step. Walking back
  // into deep water near a moored boat re-boards with its own
  // caption. Standing on the rock islet suppresses boarding
  // until you are clear of the rocks.
  const islet = S.colliders.find(c => c.kind === 'islet');
  if (S.suppressBoard &&
      (!islet || char.dir.angleTo(islet.dir) >= angleForUnits(2.4))) {
    S.suppressBoard = false;
  }
  if (S.interacted && !S.sailing && !S.suppressBoard &&
      char.grounded && heightAt(char.dir) < BOARD_H) {
    const nearMoored = boat.group.visible &&
      boat.dir.angleTo(char.dir) < angleForUnits(2.0);
    boardBoat(nearMoored ? 'Back in the boat.' : 'Boat. Obviously.');
  }
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Number.isFinite(rawDt)
    ? Math.min(Math.max(rawDt, 0), 0.1) : 0;
  const time = performance.now();

  // The sun cycles on its own. SUN_DIR rotates in place, so
  // lights, discs and shader uniforms follow it round.
  S.sunTime += dt;
  updateSunCycle(S.sunTime, SUN_DIR, SUN_BASE, SUN_AXIS);

  // Fixed-step physics: same movement at any frame rate.
  const adv = advanceAccumulator(physAcc, rawDt);
  physAcc = adv.acc;
  for (let i = 0; i < adv.steps; i++) physicsStep();
  const alpha = Math.min(1, physAcc / PHYS_STEP);

  // Sail is contextual: sailing, near the boat, or wading.
  updateSailUI(sailVisible({
    sailing: S.sailing,
    boatAngle: boat.group && boat.group.visible
      ? boat.dir.angleTo(char.dir) : Infinity,
    height: heightAt(char.dir)
  }));

  placeBoat(dt, time);
  placeCharacter(dt, moving, alpha);
  if (S.oceanMat) S.oceanMat.uniforms.uTime.value = time * 0.001;
  if (S.foam) S.foam.material.opacity = (0.42 + Math.sin(time * 0.0022) * 0.18) * S.foamDay;
  // Wake quads fade and spread.
  for (let i = wake.length - 1; i >= 0; i--) {
    const w = wake[i];
    w.life -= dt * 0.55;
    w.quad.material.opacity = Math.max(0, w.life) * (w.base || 0.3);
    w.quad.scale.multiplyScalar(1 + dt * 0.7);
    if (w.life <= 0) {
      S.scene.remove(w.quad);
      w.quad.geometry.dispose(); w.quad.material.dispose();
      wake.splice(i, 1);
    }
  }
  // Message bottle bobs near the islet; sail close to pick it up.
  if (S.bottle && !S.bottle.userData.taken) {
    const bd = S.bottle.userData.dir;
    S.bottle.position.copy(bd).multiplyScalar(
      R + SEA + 0.06 + Math.sin(time * 0.002 + S.bottle.userData.phase) * 0.05);
    alignToNormal(S.bottle, bd);
    S.bottle.rotateY(time * 0.0004);
    if (S.interacted &&
        char.dir.angleTo(bd) < angleForUnits(0.7)) {
      S.bottle.userData.taken = true;
      S.bottle.visible = false;
      caption('A bottle. The note says: nice planet.');
      blip(740, 0.2, 0.05, 'triangle');
    }
  }

  // Stones: collect by angular distance, spin and bob while waiting.
  for (const stone of S.stones) {
    if (stone.taken) continue;
    stone.gem.rotation.y += dt * 1.6;
    stone.gem.position.y = 0.62 + Math.sin(time * 0.002 + stone.dir.x * 9) * 0.07;
    if (S.interacted && char.dir.angleTo(stone.dir) < stonePickupRadius(stone)) {
      stone.taken = true;
      stone.group.visible = false;
      S.stonesFound++;
      setStonesLabel(S.stonesFound, 5);
      blip(880, 0.22, 0.05, 'triangle');
      caption(S.stonesFound === 5
        ? 'All five stones. The planet is yours.'
        : 'Stone ' + S.stonesFound + ' of 5.');
    }
  }

  // Discoveries: walking close to a named place finds it.
  // Saved per seed, counter ticks, toast names it.
  if (S.interacted && !S.sailing) {
    const place = checkDiscoveries(char.dir);
    if (place) {
      setFoundLabel(S.foundCount, LANDMARK_COUNT);
      blip(660, 0.25, 0.05, 'triangle');
      toast(S.foundCount === LANDMARK_COUNT
        ? 'Found: ' + place.name + '. Every place on the planet.'
        : 'Found: ' + place.name + ' (' + S.foundCount +
          ' / ' + LANDMARK_COUNT + ')');
    }
  }

  // Planting pop: scale up with a small overshoot.
  for (let i = S.popAnims.length - 1; i >= 0; i--) {
    const anim = S.popAnims[i];
    anim.t += dt * 2.6;
    const t = Math.min(1, anim.t);
    // Ease out with a small overshoot, like a cork popping.
    const ease = 1 - Math.pow(1 - t, 3) + Math.sin(t * Math.PI) * 0.1;
    anim.obj.scale.setScalar(Math.max(0.01, anim.target * ease));
    if (t >= 1) { anim.obj.scale.setScalar(anim.target); S.popAnims.splice(i, 1); }
  }

  // Chimney smoke loops up and fades by scaling.
  for (const house of S.houses) {
    for (const puff of house.smoke) {
      const phase = (time * 0.00012 + puff.userData.phase) % 1;
      const o = house.smokeOrigin || { x: 1.25, y: 3.78, z: -0.55 };
      puff.position.y = o.y + phase * 1.5;
      puff.position.x = o.x + phase * 0.45;
      puff.position.z = o.z;
      puff.scale.setScalar(0.7 + phase * 1.3);
    }
  }

  // Clouds drift around their own axes.
  for (const cloud of S.clouds) {
    cloud.position.applyAxisAngle(cloud.userData.axis, cloud.userData.speed * dt);
    alignToNormal(cloud, cloud.position.clone().normalize());
    const blob = cloud.userData.blob;
    if (blob) {
      const dir = cloud.position.clone().normalize();
      blob.position.copy(dir).multiplyScalar(
        R + Math.max(heightAt(dir), SEA) + 0.06);
      alignToNormal(blob, dir);
    }
  }

  fireflies.rotation.y += dt * 0.01;
  updateSky();
  updateCamera(dt, time, alpha);
  S.renderer.render(S.scene, S.camera);
}

buildPlanet(S.seed);
placeCharacter(0, false);
snapCamera();
animate();
