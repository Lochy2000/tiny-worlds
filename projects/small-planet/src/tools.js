// tools.js: Plant, Raise and Rain, plus jump.
// Tools change the world through planet.js height and placed objects.
import * as THREE from 'three';
import { SEA } from './config.js';
import { S } from './state.js';
import { heightAt, alignToNormal, randomTangent, updateTerrain } from './planet.js';
import { seatInstanced, seatPlaced, makeTree, makeFlower } from './scatter.js';
import { char } from './character.js';
import { caption } from './ui.js';
import { blip } from './audio.js';

/* ---------- tools ---------- */


export function jump() {
  if (S.sailing) { caption('Not from the boat.'); return; }
  if (!char.grounded) return;
  char.grounded = false;
  char.jumpV = 3.4;
  blip(300, 0.14, 0.04);
}

export function useToolStart() {
  if (S.sailing && S.tool !== 'rain') { caption('Not from the boat.'); return; }
  if (S.tool === 'plant') plant();
  else if (S.tool === 'raise') S.raiseHeld = true;
  else if (S.tool === 'rain') startRain();
}
export function useToolEnd() { S.raiseHeld = false; }

export function plant() {
  const side = char.dir.clone().cross(char.heading).normalize();
  const dir = char.dir.clone()
    .addScaledVector(char.heading, 0.055)
    .addScaledVector(side, (S.rand() - 0.5) * 0.05).normalize();
  if (heightAt(dir) < SEA + 0.05) { caption('Too wet to plant there.'); return; }
  const obj = S.rand() < 0.65 ? makeTree(0.8 + S.rand() * 0.5) : makeFlower();
  obj.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
  S.placed.push(obj);
  S.world.add(obj);
  seatPlaced();
  S.popAnims.push({ obj, t: 0, target: obj.scale.x });
  obj.scale.setScalar(0.01);
  blip(520, 0.1, 0.05, 'triangle');
  caption(obj.children.length > 2 ? 'Planted.' : 'A flower.');
}

export function startRain() {
  if (S.rainCloud) { caption('Already raining.'); return; }
  S.rainCloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: '#5E6B72', flatShading: true, roughness: 1 });
  for (let k = 0; k < 4; k++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5 + S.rand() * 0.3, 0), mat);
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
  S.rainUntil = performance.now() + 4200;
  blip(220, 0.3, 0.03, 'triangle');
  caption('Rain.');
}

export function finishRain() {
  S.scene.remove(S.rainCloud);
  S.rainCloud = null; S.rainDrops = null;
  // Flowers pop where the rain fell.
  let grown = 0;
  for (let i = 0; i < 7; i++) {
    const dir = char.dir.clone()
      .addScaledVector(randomTangent(char.dir), S.rand() * 0.14).normalize();
    if (heightAt(dir) < SEA + 0.05) continue;
    const flower = makeFlower();
    flower.userData = { dir, lift: 0, spin: S.rand() * Math.PI * 2 };
    S.placed.push(flower);
    S.world.add(flower);
    S.popAnims.push({ obj: flower, t: 0, target: 1 });
    flower.scale.setScalar(0.01);
    grown++;
  }
  seatPlaced();
  caption(grown ? 'Green already.' : 'Nothing grew in the sea.');
  blip(660, 0.14, 0.04, 'triangle');
}


// Raise grows a gaussian bump under the character. One bump per
// hold, amplitude grows while held, capped so hills stay hills.
// Terrain and everything seated on it recompute from heightAt,
// so the character and nearby trees ride the hill up.
export function updateRaise(dt) {
  if (!S.raiseHeld) { S.activeBump = null; return; }
  if (!S.activeBump) {
    S.activeBump = { dir: char.dir.clone(), amp: 0, radius: 0.16 };
    S.bumps.push(S.activeBump);
    caption('Raising ground.');
  }
  if (S.activeBump.amp < 1.1) {
    S.activeBump.amp = Math.min(1.1, S.activeBump.amp + dt * 0.45);
    updateTerrain();
    for (const entry of S.instanced) seatInstanced(entry);
    seatPlaced();
  }
}
