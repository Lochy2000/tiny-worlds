// main.js: boot, renderer, scene, lights and the frame loop.
// Wiring only. Feature logic lives in the other modules.
//
// Small Planet. One seeded planet, one small character, gravity to
// the centre. Start with docs/architecture.md for the module map and
// docs/planet-maths.md for the maths worth reading.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, BOARD_H } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, initSky, updateCamera, updateSky, fireflies } from './planet.js';
import { buildPlanet } from './world.js';
import { char, buildCharacter, moveCharacter, updateJump, placeCharacter } from './character.js';
import { boat, wake, buildBoat, placeBoat, boardBoat } from './boat.js';
import { jump, useToolStart, useToolEnd, updateRaise, finishRain } from './tools.js';
import { initInput } from './input.js';
import { caption, setStonesLabel } from './ui.js';
import { blip } from './audio.js';

/* ---------- renderer and scene ---------- */

const canvas = document.getElementById('scene');
S.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
S.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
S.renderer.shadowMap.enabled = true;
S.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

S.scene = new THREE.Scene();
S.scene.background = new THREE.Color('#E8EFEA');
S.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);

S.sun = new THREE.DirectionalLight('#FFF1D6', 2.6);
S.sun.position.copy(SUN_DIR).multiplyScalar(40);
S.sun.castShadow = true;
S.sun.shadow.mapSize.set(2048, 2048);
S.sun.shadow.camera.left = -16; S.sun.shadow.camera.right = 16;
S.sun.shadow.camera.top = 16; S.sun.shadow.camera.bottom = -16;
S.sun.shadow.camera.far = 90;
S.sun.shadow.bias = -0.0005;
S.scene.add(S.sun);
// Moonlight from the opposite side, so the night side is lit
// enough to read terrain, water and the boat. No shadows.
S.moon = new THREE.DirectionalLight('#B9C8E8', 0);
S.moon.position.copy(SUN_DIR).multiplyScalar(-40);
S.scene.add(S.moon);
S.hemi = new THREE.HemisphereLight('#EAF2EE', '#8A7A5F', 0.85);
S.scene.add(S.hemi);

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
  jump, useToolStart, useToolEnd,
  newPlanet() {
    buildPlanet(Math.floor(Math.random() * 900000) + 100000);
    caption('New planet. Seed ' + S.seed + '.');
  }
});

/* ---------- main loop ---------- */

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = performance.now();

  const moving = S.interacted ? moveCharacter(dt) : false;
  updateJump(dt);
  updateRaise(dt);
  // Boarding threshold, checked every frame: wade below BOARD_H
  // and the boat is under you this frame. Walking back into deep
  // water near a moored boat re-boards with its own caption.
  if (S.interacted && !S.sailing && char.grounded &&
      heightAt(char.dir) < BOARD_H) {
    const nearMoored = boat.group.visible &&
      boat.dir.angleTo(char.dir) < 0.14;
    boardBoat(nearMoored ? 'Back in the boat.' : 'Boat. Obviously.');
  }
  placeBoat(dt, time);
  placeCharacter(dt, moving);
  if (S.oceanMat) S.oceanMat.uniforms.uTime.value = time * 0.001;
  if (S.foam) S.foam.material.opacity = (0.42 + Math.sin(time * 0.0022) * 0.18) * S.foamDay;
  // Wake quads fade and spread.
  for (let i = wake.length - 1; i >= 0; i--) {
    const w = wake[i];
    w.life -= dt * 0.55;
    w.quad.material.opacity = Math.max(0, w.life) * 0.3;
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
    if (S.interacted && char.dir.angleTo(bd) < 0.07) {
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
    if (S.interacted && char.dir.angleTo(stone.dir) < 0.075) {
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
      puff.position.y = 1.3 + phase * 0.9;
      puff.position.x = 0.28 + phase * 0.25;
      puff.scale.setScalar(0.6 + phase * 1.1);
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

  // Rain cloud hovers over the character until its time is up.
  if (S.rainCloud) {
    const above = char.dir.clone()
      .multiplyScalar(R + Math.max(heightAt(char.dir), SEA) + 2.6);
    S.rainCloud.position.lerp(above, 1 - Math.exp(-dt * 3));
    alignToNormal(S.rainCloud, char.dir);
    const pos = S.rainDrops.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 3.2;
      if (y < -2.5) y = 0;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
    if (time > S.rainUntil) finishRain();
  }

  fireflies.rotation.y += dt * 0.01;
  updateSky();
  updateCamera(dt, time);
  S.renderer.render(S.scene, S.camera);
}

buildPlanet(S.seed);
placeCharacter(0, false);
animate();
