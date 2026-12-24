// world.js: chunk meshes, scatter, ponds and finds.
// Terrain is built a chunk at a time around the character and
// recycled behind them, so the hills never end and the mesh count
// never grows. Scatter is instanced: one draw call per type per
// chunk. Everything is placed from the shared height function.
import * as THREE from 'three';
import { CHUNK, SEG, WATER_Y } from './config.js';
import { neededChunks, diffChunks, parseKey } from './chunks.js';
import { mulberry32, hash2 } from './noise.js';

const mat = (c, flat = true) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: flat });

// Shared geometry and materials, built once.
const GEO = {
  trunk: new THREE.CylinderGeometry(0.09, 0.13, 0.7, 6).translate(0, 0.35, 0),
  pine: new THREE.ConeGeometry(0.62, 1.7, 7).translate(0, 1.45, 0),
  round: new THREE.IcosahedronGeometry(0.62, 0).translate(0, 1.25, 0),
  rock: new THREE.DodecahedronGeometry(0.34, 0).translate(0, 0.14, 0),
  tuft: new THREE.ConeGeometry(0.13, 0.34, 5).translate(0, 0.15, 0),
  flower: new THREE.IcosahedronGeometry(0.09, 0).translate(0, 0.22, 0)
};
const MAT = {
  trunk: mat('#6B4A2E'), pine: mat('#3E5C38'), round: mat('#55763F'),
  rock: mat('#8A8178'), tuft: mat('#6E8B57'), flower: mat('#FFFFFF'),
  stone: mat('#8A8178'), moss: mat('#55763F'), cabinWall: mat('#8A6844'),
  cabinRoof: mat('#5C4630'), door: mat('#4A3421')
};
const FLOWER_COLOURS = ['#A63A2A', '#C98A1B', '#F3EFE6', '#D98A6B']
  .map(c => new THREE.Color(c));
const TUFT_COLOURS = ['#6E8B57', '#4A6B3F', '#9AA05C'].map(c => new THREE.Color(c));

const dummy = new THREE.Object3D();

function instanced(geo, material, placements, colours) {
  if (!placements.length) return null;
  const mesh = new THREE.InstancedMesh(geo, material, placements.length);
  placements.forEach((p, i) => {
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.tilt || 0, p.yaw, p.tiltZ || 0);
    dummy.scale.setScalar(p.s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colours) mesh.setColorAt(i, colours[i % colours.length]);
  });
  mesh.castShadow = geo === GEO.pine || geo === GEO.round;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

// One chunk of flat-shaded terrain. Non-indexed triangles so each
// face gets one colour from its average height and slope.
function terrainMesh(terrain, seed, cx, cz) {
  const x0 = cx * CHUNK, z0 = cz * CHUNK, step = CHUNK / SEG;
  const heights = new Float32Array((SEG + 1) * (SEG + 1));
  for (let j = 0; j <= SEG; j++)
    for (let i = 0; i <= SEG; i++)
      heights[j * (SEG + 1) + i] = terrain.heightAt(x0 + i * step, z0 + j * step);

  const pos = [], col = [];
  const H = (i, j) => heights[j * (SEG + 1) + i];
  for (let j = 0; j < SEG; j++) {
    for (let i = 0; i < SEG; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      const corners = [
        [x, H(i, j), z], [x + step, H(i + 1, j), z],
        [x, H(i, j + 1), z + step], [x + step, H(i + 1, j + 1), z + step]
      ];
      // Alternate the diagonal by hash so facets do not line up.
      const flip = hash2(seed, cx * 131 + i, cz * 137 + j) > 0.5;
      const tris = flip ? [[0, 2, 1], [1, 2, 3]] : [[0, 2, 3], [0, 3, 1]];
      for (const tri of tris) {
        const cxp = (corners[tri[0]][0] + corners[tri[1]][0] + corners[tri[2]][0]) / 3;
        const czp = (corners[tri[0]][2] + corners[tri[1]][2] + corners[tri[2]][2]) / 3;
        const ch = (corners[tri[0]][1] + corners[tri[1]][1] + corners[tri[2]][1]) / 3;
        const slope = terrain.slopeAt(cxp, czp);
        const vary = hash2(seed ^ 0x51, Math.round(cxp * 2), Math.round(czp * 2));
        const c = terrain.colourAt(cxp, czp, ch, slope, vary);
        for (const k of tri) { pos.push(...corners[k]); col.push(...c); }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, flatShading: true
  }));
  mesh.receiveShadow = true;
  return mesh;
}

// Deterministic scatter for one chunk. Same seed and chunk always
// grow the same trees, whichever direction you arrive from.
function scatter(terrain, seed, cx, cz) {
  const rand = mulberry32((seed ^ Math.imul(cx, 0x9E3779B1) ^ Math.imul(cz, 0x85EBCA6B)) >>> 0);
  const x0 = cx * CHUNK, z0 = cz * CHUNK;
  const pines = [], rounds = [], trunks = [], rocks = [], tufts = [], flowers = [];
  const tryPlace = (list, count, ok, sMin, sMax) => {
    for (let n = 0; n < count; n++) {
      const x = x0 + rand() * CHUNK, z = z0 + rand() * CHUNK;
      const h = terrain.heightAt(x, z);
      if (!ok(h, terrain.slopeAt(x, z))) continue;
      list.push({ x, y: h - 0.04, z, yaw: rand() * Math.PI * 2, s: sMin + rand() * (sMax - sMin) });
    }
  };
  const treeOk = (h, s) => h > WATER_Y + 0.25 && h < 7.4 && s < 0.75;
  tryPlace(pines, 11, (h, s) => treeOk(h, s) && h > 2.6, 0.9, 1.7);
  tryPlace(rounds, 11, (h, s) => treeOk(h, s) && h <= 4.2, 0.8, 1.5);
  for (const t of [...pines, ...rounds]) trunks.push(t);
  tryPlace(rocks, 9, (h, s) => h > WATER_Y - 0.3, 0.5, 1.6);
  tryPlace(tufts, 110, (h, s) => h > WATER_Y + 0.12 && h < 7.6 && s < 0.9, 0.7, 1.5);
  tryPlace(flowers, 34, (h, s) => h > WATER_Y + 0.2 && h < 5.5 && s < 0.55, 0.8, 1.3);
  // Give tufts and flowers a stable colour choice per instance.
  tufts.forEach((p, i) => { p.colour = Math.floor(rand() * 3); });
  flowers.forEach(p => { p.colour = Math.floor(rand() * 4); });

  const group = new THREE.Group();
  const add = (geo, material, list, colours) => {
    const m = instanced(geo, material, list,
      colours ? list.map(p => colours[p.colour || 0]) : null);
    if (m) group.add(m);
  };
  add(GEO.trunk, MAT.trunk, trunks);
  add(GEO.pine, MAT.pine, pines);
  add(GEO.round, MAT.round, rounds);
  add(GEO.rock, MAT.rock, rocks);
  add(GEO.tuft, MAT.tuft, tufts, TUFT_COLOURS);
  add(GEO.flower, MAT.flower, flowers, FLOWER_COLOURS);
  return group;
}

function standingStone() {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 2.1, 5), MAT.stone);
  stone.position.y = 0.95; stone.rotation.z = 0.06; stone.castShadow = true; g.add(stone);
  const moss = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.22, 5), MAT.moss);
  moss.position.y = 1.95; moss.rotation.z = 0.06; g.add(moss);
  return g;
}

export function buildCabin(windowMat) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.7, 2.1), MAT.cabinWall);
  walls.position.y = 0.85; walls.castShadow = true; walls.receiveShadow = true; g.add(walls);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.15, 1.15, 4), MAT.cabinRoof);
  roof.position.y = 2.28; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.82;
  roof.castShadow = true; g.add(roof);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.05, 0.06), MAT.door);
  door.position.set(-0.55, 0.53, 1.06); g.add(door);
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.06), windowMat);
  win.position.set(0.6, 1.0, 1.06); g.add(win);
  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.8, 0.34), MAT.stone);
  chimney.position.set(0.8, 2.5, -0.3); chimney.castShadow = true; g.add(chimney);
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.14, 0.4), MAT.stone);
  step.position.set(-0.55, 0.07, 1.3); g.add(step);
  return g;
}

function messageBottle() {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({
    color: '#2E6E7E', roughness: 0.25, transparent: true, opacity: 0.85 });
  const bodyM = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.34, 8), glass);
  bodyM.position.y = 0.1; bodyM.rotation.z = 1.25; g.add(bodyM);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 0.16, 8), glass);
  neck.position.set(0.2, 0.16, 0); neck.rotation.z = 1.25; g.add(neck);
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.07, 8), mat('#D9C3A3'));
  cork.position.set(0.28, 0.2, 0); cork.rotation.z = 1.25; g.add(cork);
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 6), mat('#F3EFE6'));
  paper.position.y = 0.1; paper.rotation.z = 1.25; g.add(paper);
  return g;
}

export function createWorld(scene, terrain, seed) {
  const group = new THREE.Group();
  scene.add(group);
  const live = new Map();       // key -> { group, finds, colliders }
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#3A3630', emissive: new THREE.Color('#FFC46B'), emissiveIntensity: 0 });
  const stats = { built: 0, recycled: 0 };

  // One pond surface for the whole view. It follows the character
  // in whole-metre steps so it does not swim against the terrain.
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({
      color: '#2E6E7E', roughness: 0.3, metalness: 0.05,
      transparent: true, opacity: 0.82 }));
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  scene.add(water);

  // Guaranteed finds near spawn, so the first walk has something
  // to come across. Positions are searched, not assumed.
  const finds = [];
  const addFind = (kind, mesh, x, z, caption, radius) => {
    mesh.position.set(x, terrain.heightAt(x, z) - 0.03, z);
    group.add(mesh);
    const f = { kind, x, z, caption, found: false, radius: radius || 2.2 };
    finds.push(f);
    return f;
  };
  const colliders = [];
  {
    // Standing stone on a rise to the north-east.
    let best = null;
    for (let a = 0; a < 40 && !best; a++) {
      const x = 24 + a * 0.7, z = -18 - a * 0.4;
      if (terrain.heightAt(x, z) > 1.2) best = [x, z];
    }
    const [sx, sz] = best || [26, -18];
    addFind('stone', standingStone(), sx, sz,
      'A standing stone. Someone was here long before flags.');
    colliders.push({ x: sx, z: sz, r: 0.75 });
  }
  {
    // Cabin to the south-west, on dry flattish ground if the
    // first spot is in a pond or on a steep slope.
    let cx = -32, cz = 24;
    for (let r = 0; r < 30; r += 3) {
      let found = false;
      for (let a = 0; a < Math.PI * 2 && !found; a += 0.4) {
        const x = -32 + Math.cos(a) * r, z = 24 + Math.sin(a) * r;
        const h = terrain.heightAt(x, z);
        if (h > 0.6 && h < 5.5 && terrain.slopeAt(x, z) < 0.45) {
          cx = x; cz = z; found = true;
        }
      }
      if (found) break;
    }
    const cabin = buildCabin(windowMat);
    cabin.rotation.y = 0.7;
    addFind('cabin', cabin, cx, cz,
      'A cabin. Smoke in the chimney, nobody home. Probably.', 3.4);
    colliders.push({ x: cx, z: cz, r: 1.9 });
  }
  {
    // Bottle at the edge of the nearest pond, searched in rings.
    let spot = null;
    outer: for (let r = 8; r < 90; r += 2) {
      for (let a = 0; a < Math.PI * 2; a += 0.25) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const h = terrain.heightAt(x, z);
        if (h > WATER_Y - 0.05 && h < WATER_Y + 0.35) { spot = [x, z]; break outer; }
      }
    }
    if (spot) addFind('bottle', messageBottle(), spot[0], spot[1],
      'A bottle by the pond. The note says: keep walking.');
  }

  // Rare procedural finds in far chunks: a stone here, a cabin
  // there. Deterministic from the chunk hash.
  function chunkFinds(cx, cz, chunkGroup) {
    const roll = hash2(seed ^ 0xF17D, cx, cz);
    const dist = Math.hypot(cx, cz);
    const out = { finds: [], colliders: [] };
    if (dist < 3) return out;
    const rand = mulberry32((seed ^ Math.imul(cx, 7919) ^ Math.imul(cz, 104729)) >>> 0);
    const x = cx * CHUNK + 6 + rand() * (CHUNK - 12);
    const z = cz * CHUNK + 6 + rand() * (CHUNK - 12);
    const h = terrain.heightAt(x, z);
    if (roll < 0.05 && h > WATER_Y + 0.3 && h < 7.5) {
      const s = standingStone();
      s.position.set(x, h - 0.03, z); s.rotation.y = rand() * 3;
      chunkGroup.add(s);
      out.finds.push({ kind: 'stone', x, z, found: false, radius: 2.2,
        caption: 'Another standing stone. The hills are dotted with them.' });
      out.colliders.push({ x, z, r: 0.75 });
    } else if (roll > 0.975 && h > WATER_Y + 0.4 && h < 6) {
      const cabin = buildCabin(windowMat);
      cabin.position.set(x, h - 0.03, z); cabin.rotation.y = rand() * Math.PI * 2;
      chunkGroup.add(cabin);
      out.finds.push({ kind: 'cabin', x, z, found: false, radius: 3.4,
        caption: 'Another cabin. Same smoke. Same nobody.' });
      out.colliders.push({ x, z, r: 1.9 });
    }
    return out;
  }

  function buildChunk(key) {
    const [cx, cz] = parseKey(key);
    const g = new THREE.Group();
    g.add(terrainMesh(terrain, seed, cx, cz));
    g.add(scatter(terrain, seed, cx, cz));
    const extra = chunkFinds(cx, cz, g);
    group.add(g);
    live.set(key, { group: g, finds: extra.finds, colliders: extra.colliders });
    stats.built++;
  }

  function recycleChunk(key) {
    const entry = live.get(key);
    if (!entry) return;
    group.remove(entry.group);
    entry.group.traverse(o => {
      if (o.geometry && !Object.values(GEO).includes(o.geometry)) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
    });
    live.delete(key);
    stats.recycled++;
  }

  // Planted trees and flags live outside chunks so they stay put
  // when chunks recycle. They grow and wave in update().
  const plantedGroup = new THREE.Group();
  scene.add(plantedGroup);
  const growing = [], flags = [];

  function plantTree(x, z) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(GEO.trunk, MAT.trunk);
    const canopy = new THREE.Mesh(
      terrain.heightAt(x, z) > 2.6 ? GEO.pine : GEO.round,
      terrain.heightAt(x, z) > 2.6 ? MAT.pine : MAT.round);
    canopy.castShadow = true;
    g.add(trunk, canopy);
    g.position.set(x, terrain.heightAt(x, z) - 0.04, z);
    g.scale.setScalar(0.15);
    plantedGroup.add(g);
    growing.push({ g, age: 0 });
  }

  function plantFlag(x, z, heading) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.15, 6), MAT.trunk);
    pole.position.y = 0.57; pole.castShadow = true; g.add(pole);
    const clothGeo = new THREE.BufferGeometry();
    clothGeo.setAttribute('position', new THREE.Float32BufferAttribute(
      [0, 0, 0, 0.52, -0.1, 0, 0, -0.26, 0], 3));
    clothGeo.computeVertexNormals();
    const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({
      color: '#A63A2A', roughness: 1, side: THREE.DoubleSide }));
    cloth.position.y = 1.12; g.add(cloth);
    const stones = new THREE.Mesh(GEO.rock, MAT.rock);
    stones.scale.setScalar(0.55); g.add(stones);
    g.position.set(x, terrain.heightAt(x, z) - 0.02, z);
    g.rotation.y = heading;
    plantedGroup.add(g);
    flags.push({ cloth, phase: Math.random() * 6 });
  }

  return {
    stats, finds, windowMat, water,
    update(x, z) {
      const needed = neededChunks(x, z);
      const { build, recycle } = diffChunks(new Set(live.keys()), needed);
      for (const k of recycle) recycleChunk(k);
      for (const k of build) buildChunk(k);
      water.position.x = Math.round(x);
      water.position.z = Math.round(z);
    },
    liveCount: () => live.size,
    allFinds() {
      const out = [...finds];
      for (const e of live.values()) out.push(...e.finds);
      return out;
    },
    allColliders() {
      const out = [...colliders];
      for (const e of live.values()) out.push(...e.colliders);
      return out;
    },
    plantTree, plantFlag,
    animate(dt, t) {
      for (let i = growing.length - 1; i >= 0; i--) {
        const p = growing[i];
        p.age += dt;
        const s = Math.min(1, 0.15 + p.age * 0.5);
        p.g.scale.setScalar(s * (1 + Math.sin(Math.min(p.age, 1) * Math.PI) * 0.06));
        if (p.age > 2.2) growing.splice(i, 1);
      }
      for (const f of flags) f.cloth.rotation.y = Math.sin(t * 5 + f.phase) * 0.35;
    },
    dispose() {
      for (const k of [...live.keys()]) recycleChunk(k);
      scene.remove(group, plantedGroup, water);
    }
  };
}
