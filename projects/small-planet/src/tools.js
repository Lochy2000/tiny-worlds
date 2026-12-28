// tools.js: Plant, Raise and Rain, plus jump. Pressing a tool
// uses it straight away. There is no selected tool and no Use
// button: 1, 2 and 3 on PC, tap or hold on touch. Tools change
// the world through planet.js height and placed objects.
import * as THREE from 'three';
import { SEA } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, randomTangent, updateTerrain } from './planet.js';
import { seatInstanced, seatPlaced, makeTree, makeFlower } from './scatter.js';
import { char } from './character.js';
import { caption, setRainActive } from './ui.js';
import { PLANT_REPEAT_MS, RAIN_MS, RAISE_REBUILD_DELTA } from './movement.js';
import { blip } from './audio.js';

/* ---------- tools ---------- */


export function jump() {
  if (S.sailing) { caption('Not from the boat.'); return; }
  if (!char.grounded) return;
  char.grounded = false;
  char.jumpV = 3.4;
  blip(300, 0.14, 0.04);
}

// Immediate tools. Plant and Raise refuse from the boat, Rain
// works anywhere. Holding Plant keeps planting, holding Raise
// keeps raising, Rain toggles.
export function applyTool(name) {
  if (S.sailing && name !== 'rain') { caption('Not from the boat.'); return false; }
  if (name === 'plant') { plant(); return true; }
  if (name === 'raise') { startRaise(); return true; }
  if (name === 'rain') { toggleRain(); return true; }
  return false;
}
export function toolPressStart(name) {
  if (name === 'plant') {
    if (!applyTool('plant')) return;
    S.plantHeld = true;
    S.plantTimer = 0;
  } else if (name === 'raise') {
    applyTool('raise');
  } else if (name === 'rain') {
    applyTool('rain');
  }
}
export function toolPressEnd(name) {
  if (name === 'plant') { S.plantHeld = false; S.plantTimer = 0; }
  if (name === 'raise') endRaise();
}
// Called on the fixed physics step so hold timing is the same
// at any frame rate.
export function updateToolHold(dt) {
  if (!S.plantHeld) return;
  if (S.sailing) { S.plantHeld = false; return; }
  S.plantTimer += dt * 1000;
  while (S.plantTimer >= PLANT_REPEAT_MS) {
    S.plantTimer -= PLANT_REPEAT_MS;
    plant();
  }
}

export function plant() {
  const side = char.dir.clone().cross(char.heading).normalize();
  const dir = char.dir.clone()
    .addScaledVector(char.heading, 0.11)
    .addScaledVector(side, (S.rand() - 0.5) * 0.08).normalize();
  if (heightAt(dir) < SEA + 0.05) { caption('Too wet to plant there.'); return; }
  const obj = S.rand() < 0.65 ? makeTree(1.9 + S.rand() * 0.6) : makeFlower();
  obj.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
  if (obj.children.length <= 2) obj.scale.setScalar(1.35);
  S.placed.push(obj);
  S.world.add(obj);
  seatPlaced();
  S.popAnims.push({ obj, t: 0, target: obj.scale.x });
  obj.scale.setScalar(0.01);
  blip(520, 0.1, 0.05, 'triangle');
  caption(obj.children.length > 2 ? 'Planted.' : 'A flower.');
}

export function toggleRain() {
  if (S.rainCloud) { finishRain(true); return; }
  startRain();
}
export function startRain() {
  if (S.rainCloud) { caption('Already raining.'); return; }
  S.rainCloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#5E6B72', flatShading: true, roughness: 1 });
  for (let k = 0; k < 4; k++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + S.rand() * 0.3, 1), mat);
    puff.position.set(k * 0.55 - 0.8, S.rand() * 0.15, S.rand() * 0.3 - 0.15);
    puff.scale.y = 0.55;
    S.rainCloud.add(puff);
  }
  // Drops as points in cloud-local space, falling down local -Y.
  // The cloud group is aligned to the surface normal, so local
  // down is always towards the planet centre.
  const dropCount = 220;
  const positions = new Float32Array(dropCount * 3);
  for (let i = 0; i < dropCount; i++) {
    positions.set([(S.rand() - 0.5) * 2.2, -S.rand() * 2.4, (S.rand() - 0.5) * 1.2], i * 3);
  }
  const dropGeo = new THREE.BufferGeometry();
  dropGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  S.rainDrops = new THREE.Points(dropGeo, new THREE.PointsMaterial({
    color: '#7FB3C4', size: 0.07, transparent: true, opacity: 0.85 }));
  S.rainCloud.add(S.rainDrops);
  S.scene.add(S.rainCloud);
  S.rainStartedAt = performance.now();
  S.rainUntil = S.rainStartedAt + RAIN_MS;
  setRainActive(true);
  blip(220, 0.3, 0.03, 'triangle');
  caption('Rain.');
}

export function finishRain(early = false) {
  if (!S.rainCloud) return;
  S.scene.remove(S.rainCloud);
  S.rainCloud = null; S.rainDrops = null;
  setRainActive(false);
  // Flowers pop where the rain fell. Toggling rain off early
  // grows fewer, scaled to how long it fell.
  const frac = early
    ? Math.min(1, Math.max(0,
        (performance.now() - S.rainStartedAt) / RAIN_MS))
    : 1;
  const attempts = early ? Math.max(1, Math.round(7 * frac)) : 7;
  let grown = 0;
  for (let i = 0; i < attempts; i++) {
    const dir = char.dir.clone()
      .addScaledVector(randomTangent(char.dir), S.rand() * 0.14).normalize();
    if (heightAt(dir) < SEA + 0.05) continue;
    const flower = makeFlower();
    flower.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
    S.placed.push(flower);
    S.world.add(flower);
    S.popAnims.push({ obj: flower, t: 0, target: 1.35 });
    flower.scale.setScalar(0.01);
    grown++;
  }
  seatPlaced();
  caption(early
    ? (grown ? 'Rain stopped. Green already.' : 'Rain stopped.')
    : (grown ? 'Green already.' : 'Nothing grew in the sea.'));
  blip(660, 0.14, 0.04, 'triangle');
}
// New planet while it rains: take the cloud with the old world.
export function cancelRain() {
  if (S.rainCloud) S.scene.remove(S.rainCloud);
  S.rainCloud = null; S.rainDrops = null;
  S.plantHeld = false; S.raiseHeld = false;
  setRainActive(false);
}

// Raise grows a gaussian bump under the character. One bump per
// hold, amplitude grows while held, capped so hills stay hills.
// Terrain and everything seated on it recompute from heightAt,
// so the character and nearby trees ride the hill up.
let lastBuiltAmp = 0;
function rebuildRaised() {
  updateTerrain();
  for (const entry of S.instanced) seatInstanced(entry);
  seatPlaced();
  lastBuiltAmp = S.activeBump ? S.activeBump.amp : 0;
}
export function startRaise() {
  S.raiseHeld = true;
  // A quick tap still leaves a small mound.
  updateRaise(0.12);
}
export function endRaise() {
  if (!S.raiseHeld) return;
  S.raiseHeld = false;
  if (S.activeBump && S.activeBump.amp !== lastBuiltAmp) rebuildRaised();
  S.activeBump = null;
}
export function updateRaise(dt) {
  if (!S.raiseHeld) { S.activeBump = null; return; }
  if (!S.activeBump) {
    S.activeBump = { dir: char.dir.clone(), amp: 0, radius: 0.16 };
    S.bumps.push(S.activeBump);
    lastBuiltAmp = 0;
    caption('Raising ground.');
  }
  if (S.activeBump.amp < 1.1) {
    S.activeBump.amp = Math.min(1.1, S.activeBump.amp + dt * 0.45);
    // Terrain rebuild is the expensive part. At 120 physics
    // steps a second it only needs redoing when the hill has
    // grown by a visible amount.
    if (S.activeBump.amp - lastBuiltAmp >= RAISE_REBUILD_DELTA) {
      rebuildRaised();
    }
  }
}
