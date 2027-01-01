// explore.js: bigger-world places, 1 Jan 2027.
//
// Eight named landmarks, one per short walk, placed by rule
// on the seeded planet: standing stones near the village,
// then a lighthouse, a waterfall, a forest clearing, a high
// cairn, a beach cove, an old dock and a crystal cave mouth
// spread round the rest. Walking close discovers a place:
// a caption names it, the counter ticks, and the find is
// saved per seed in localStorage. Reset lives in the Menu.
//
// Placement is physical units, not angles, so radius 13, 16
// and 20 keep the same spacing in the world. Every landmark
// sits on ground he can stand on, with scatter cleared from
// its footprint and its approach.
import * as THREE from 'three';
import { R, SEA, COL, angleForUnits } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, biomeAt } from './planet.js';
import { clearScatterForLandmarks } from './scatter.js';

export const LANDMARKS = [
  { id: 'standing-stones', name: 'The Standing Stones',
    kind: 'stones', clear: 3.4, discover: 4.2 },
  { id: 'lighthouse', name: 'The Old Lighthouse',
    kind: 'lighthouse', clear: 3.2, discover: 5.0 },
  { id: 'waterfall', name: 'The Waterfall',
    kind: 'waterfall', clear: 3.6, discover: 5.0 },
  { id: 'clearing', name: 'The Forest Clearing',
    kind: 'clearing', clear: 3.8, discover: 4.6 },
  { id: 'cairn', name: 'The High Cairn',
    kind: 'cairn', clear: 2.8, discover: 4.4 },
  { id: 'cove', name: 'The Beach Cove',
    kind: 'cove', clear: 3.8, discover: 5.0 },
  { id: 'old-dock', name: 'The Old Dock',
    kind: 'dock', clear: 3.4, discover: 5.0 },
  { id: 'crystal-cave', name: 'The Crystal Cave',
    kind: 'cave', clear: 3.6, discover: 4.8 }
];
export const LANDMARK_COUNT = LANDMARKS.length;
export const LANDMARK_MIN_GAP = 9;   // units between landmarks
export const HOUSE_MIN_GAP = 6.5;    // units from a house

/* ---------- save: seed plus discoveries ---------- */

export const SAVE_KEY = 'tiny-worlds-small-planet-v1';
export const SAVE_VERSION = 1;

export function emptySave(seed) {
  return { version: SAVE_VERSION, seed, bySeed: {} };
}
export function parseSave(text, seed) {
  try {
    const data = JSON.parse(text);
    if (!data || data.version !== SAVE_VERSION ||
        typeof data.bySeed !== 'object' || !data.bySeed) {
      return emptySave(seed);
    }
    const bySeed = {};
    for (const key of Object.keys(data.bySeed)) {
      const list = data.bySeed[key];
      if (!Array.isArray(list)) continue;
      bySeed[key] = [...new Set(list.filter(id =>
        LANDMARKS.some(l => l.id === id)))];
    }
    return { version: SAVE_VERSION, seed, bySeed };
  } catch (e) {
    return emptySave(seed);
  }
}
export function discoveriesFor(save, seed) {
  return [...((save && save.bySeed[String(seed)]) || [])];
}
export function recordDiscovery(save, seed, id) {
  if (!LANDMARKS.some(l => l.id === id)) return false;
  const key = String(seed);
  if (!save.bySeed[key]) save.bySeed[key] = [];
  if (save.bySeed[key].includes(id)) return false;
  save.bySeed[key].push(id);
  save.seed = seed;
  return true;
}
export function resetDiscoveries(save, seed) {
  save.bySeed[String(seed)] = [];
  save.seed = seed;
  return save;
}
function storageOrNull(storage) {
  if (storage) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch (e) { return null; }
}
export function loadSave(seed, storage) {
  const store = storageOrNull(storage);
  if (!store) return emptySave(seed);
  try { return parseSave(store.getItem(SAVE_KEY), seed); }
  catch (e) { return emptySave(seed); }
}
export function writeSave(save, storage) {
  const store = storageOrNull(storage);
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch (e) { return false; }
}

/* ---------- placement ---------- */

// Small deterministic rng for placement only, seeded from
// the planet seed, so landmark choice does not depend on
// how much scatter happened to draw before it.
function placementRng(seed) {
  let a = (seed ^ 0x9E3779B9) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function sampleDirs(rng, count) {
  const dirs = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const offset = rng() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const rad = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i + offset;
    dirs.push(new THREE.Vector3(
      Math.cos(theta) * rad, y, Math.sin(theta) * rad));
  }
  return dirs;
}
function unitsBetween(a, b) { return a.angleTo(b) * R; }
function tangentOf(dir) {
  const seed = Math.abs(dir.y) < 0.9
    ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  return seed.addScaledVector(dir, -seed.dot(dir)).normalize();
}
function nearWater(dir, units) {
  const t = tangentOf(dir);
  const w = dir.clone().cross(t).normalize();
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const cand = dir.clone()
      .addScaledVector(t, Math.cos(a) * angleForUnits(units))
      .addScaledVector(w, Math.sin(a) * angleForUnits(units))
      .normalize();
    if (heightAt(cand) < SEA - 0.12) return true;
  }
  return false;
}
function lowerGroundNear(dir, units) {
  const here = heightAt(dir);
  const t = tangentOf(dir);
  const w = dir.clone().cross(t).normalize();
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const cand = dir.clone()
      .addScaledVector(t, Math.cos(a) * angleForUnits(units))
      .addScaledVector(w, Math.sin(a) * angleForUnits(units))
      .normalize();
    const h = heightAt(cand);
    if (h > 0.05 && h < here - 0.25) return true;
  }
  return false;
}

// Score one candidate for one kind. Negative rejects.
// Higher is a better example of the place.
export function landmarkScore(kind, dir, relax = 0) {
  const h = heightAt(dir);
  const slope = slopeAt(dir);
  const b = biomeAt(dir);
  const loose = relax * 0.12;
  switch (kind) {
    case 'stones':
      if (h < 0.14 - loose || h > 0.8 + loose ||
          slope > 0.42 + loose) return -1;
      return 2 - Math.abs(h - 0.38) - slope + b.lush * 0.2;
    case 'lighthouse':
      if (h < 0.10 - loose || h > 0.75 + loose ||
          slope > 0.55 + loose) return -1;
      if (!nearWater(dir, 4.5)) return -1;
      return 2 + h - slope;
    case 'waterfall':
      if (h < 0.42 - loose || h > 1.15 + loose ||
          slope < 0.18 - loose || slope > 0.85 + loose) return -1;
      if (!lowerGroundNear(dir, 3.2)) return -1;
      return 2 + slope + b.lush * 0.5;
    case 'clearing':
      if (h < 0.14 - loose || h > 0.75 + loose ||
          slope > 0.4 + loose) return -1;
      return 1.4 + b.lush * 1.6 - slope;
    case 'cairn':
      if (h < 0.72 - loose || slope > 0.85 + loose) return -1;
      return h * 2 - slope * 0.5 + b.cold * 0.4;
    case 'cove':
      if (h < -0.02 - loose || h > 0.24 + loose ||
          slope > 0.4 + loose) return -1;
      if (!nearWater(dir, 3.2)) return -1;
      return 2 - Math.abs(h - 0.08) + b.dry * 0.3;
    case 'dock':
      if (h < 0.04 - loose || h > 0.4 + loose ||
          slope > 0.45 + loose) return -1;
      if (!nearWater(dir, 3.4)) return -1;
      return 2 - slope - Math.abs(h - 0.16);
    case 'cave':
      if (h < 0.3 - loose || h > 1.0 + loose ||
          slope < 0.22 - loose || slope > 0.9 + loose) return -1;
      return 2 + slope + b.cold * 0.4;
    default:
      return -1;
  }
}

export function placeLandmarks(seed, houseDirs, villageDir) {
  const rng = placementRng(seed);
  const candidates = sampleDirs(rng, 1400);
  const placed = [];
  for (const def of LANDMARKS) {
    let best = null;
    for (let relax = 0; relax < 4 && !best; relax++) {
      const gap = LANDMARK_MIN_GAP - relax * 1.4;
      const houseGap = HOUSE_MIN_GAP - relax * 0.8;
      for (const dir of candidates) {
        const score = landmarkScore(def.kind, dir, relax);
        if (score < 0) continue;
        if (placed.some(p => unitsBetween(p.dir, dir) < gap)) {
          continue;
        }
        if ((houseDirs || []).some(h =>
            unitsBetween(h, dir) < houseGap)) continue;
        // The standing stones are the first find: a short
        // walk from the village, not on its doorstep.
        let total = score;
        if (def.kind === 'stones' && villageDir) {
          const d = unitsBetween(villageDir, dir);
          if (d < 8 || d > 19 + relax * 4) continue;
          total += 2 - Math.abs(d - 13) * 0.12;
        }
        if (!best || total > best.total) {
          best = { def, dir: dir.clone(), total };
        }
      }
    }
    if (best) {
      placed.push({ ...def, dir: best.dir,
        height: heightAt(best.dir), biome: biomeAt(best.dir).name });
    }
  }
  return placed;
}

/* ---------- building the places ---------- */

const mat = (colour, extra = {}) => new THREE.MeshStandardMaterial({
  color: colour, roughness: 1, flatShading: true, ...extra });
const STONE = mat('#7A6F63');
const STONE_DARK = mat('#5E554B');
const WOOD = mat('#8A5A33');
const WOOD_DARK = mat('#6B4A2E');
const CREAM = mat('#F3EFE6');
const BRICK = mat('#A44A38');
const TEAL = mat('#2E6E7E');
const SAND = mat('#D9C3A3');

function box(group, w, h, d, material, x, y, z, spin = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.rotation.y = spin;
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
function cyl(group, rTop, rBot, h, material, x, y, z, seg = 10) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
function rock(group, r, material, x, y, z, sy = 0.8) {
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0),
    material);
  m.position.set(x, y, z);
  m.scale.y = sy;
  m.rotation.set(x * 1.7, z * 2.3, y);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
function groundDisc(group, r, material, y = 0.03) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

const BUILDERS = {
  stones(g) {
    groundDisc(g, 2.3, mat('#8A9A5E'));
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      const tall = i === 0 ? 2.5 : 1.5 + ((i * 37) % 10) / 14;
      const stone = box(g, 0.42, tall, 0.3,
        i % 2 ? STONE : STONE_DARK,
        Math.cos(a) * 1.65, tall / 2 - 0.08, Math.sin(a) * 1.65,
        -a);
      stone.rotation.z = (i % 3 - 1) * 0.05;
    }
    box(g, 1.5, 0.34, 0.8, STONE_DARK, 0, 0.17, 0, 0.3);
    rock(g, 0.3, STONE, 0.9, 0.12, 0.7);
    rock(g, 0.22, STONE_DARK, -0.8, 0.1, -0.6);
  },
  lighthouse(g) {
    cyl(g, 0.78, 1.0, 0.5, STONE_DARK, 0, 0.25, 0, 12);
    cyl(g, 0.58, 0.78, 1.5, CREAM, 0, 1.2, 0, 12);
    cyl(g, 0.5, 0.62, 1.0, BRICK, 0, 2.42, 0, 12);
    cyl(g, 0.44, 0.54, 1.0, CREAM, 0, 3.4, 0, 12);
    cyl(g, 0.66, 0.66, 0.14, STONE_DARK, 0, 3.97, 0, 12);
    const lamp = cyl(g, 0.34, 0.34, 0.52,
      mat('#FFD98A', { emissive: '#C98F2E',
        emissiveIntensity: 0.55 }), 0, 4.3, 0, 8);
    lamp.castShadow = false;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.62, 10),
      TEAL);
    roof.position.y = 4.86;
    roof.castShadow = true;
    g.add(roof);
    box(g, 0.4, 0.85, 0.08, WOOD_DARK, 0, 0.72, 0.86);
    box(g, 0.22, 0.3, 0.06, TEAL, 0.52, 2.5, 0.42, 0.7);
    rock(g, 0.5, STONE, 1.25, 0.2, 0.5);
    rock(g, 0.38, STONE_DARK, -1.1, 0.15, -0.4);
    rock(g, 0.3, STONE, 0.7, 0.12, -1.15);
  },
  waterfall(g) {
    rock(g, 1.5, STONE_DARK, 0, 1.15, -1.35, 1.25);
    rock(g, 1.05, STONE, -1.25, 0.8, -1.0, 1.1);
    rock(g, 0.95, STONE, 1.3, 0.72, -0.95, 1.05);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 2.5, 1, 6),
      new THREE.MeshStandardMaterial({ color: '#BFE3EA',
        transparent: true, opacity: 0.72, roughness: 0.25,
        side: THREE.DoubleSide }));
    const pos = fall.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setZ(i, Math.pow((1.25 - y) / 2.5, 2) * 0.55);
    }
    pos.needsUpdate = true;
    fall.geometry.computeVertexNormals();
    fall.position.set(0, 1.55, -0.72);
    g.add(fall);
    const pond = groundDisc(g, 1.55,
      mat('#3E8EA6', { roughness: 0.3 }), 0.05);
    pond.position.z = 0.55;
    const foam = groundDisc(g, 0.62,
      mat('#F3EFE6', { transparent: true, opacity: 0.8 }), 0.08);
    foam.position.z = -0.1;
    rock(g, 0.34, STONE, -1.5, 0.14, 0.8);
    rock(g, 0.28, STONE_DARK, 1.45, 0.12, 0.9);
  },
  clearing(g) {
    groundDisc(g, 2.5, mat('#71915A'));
    cyl(g, 0.42, 0.52, 0.55, WOOD, 0, 0.27, 0, 10);
    cyl(g, 0.36, 0.36, 0.06, mat('#D9C3A3'), 0, 0.58, 0, 10);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + 0.2;
      const x = Math.cos(a) * 1.55, z = Math.sin(a) * 1.55;
      cyl(g, 0.05, 0.07, 0.3, CREAM, x, 0.15, z, 6);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.2, 0.2, 8), BRICK);
      cap.position.set(x, 0.38, z);
      cap.castShadow = true;
      g.add(cap);
    }
    box(g, 1.6, 0.24, 0.3, WOOD_DARK, 1.15, 0.18, -0.9, 0.6);
    rock(g, 0.42, STONE, -1.5, 0.18, 0.9);
  },
  cairn(g) {
    groundDisc(g, 1.7, mat('#8A8178'));
    const sizes = [1.15, 0.92, 0.72, 0.54, 0.38, 0.24];
    let y = 0;
    sizes.forEach((r, i) => {
      const h = 0.34 - i * 0.025;
      cyl(g, r * 0.86, r, h, i % 2 ? STONE : STONE_DARK,
        (i % 2 ? 0.05 : -0.04), y + h / 2, 0, 9);
      y += h;
    });
    cyl(g, 0.025, 0.025, 1.25, WOOD_DARK, 0, y + 0.55, 0, 6);
    const flag = box(g, 0.52, 0.3, 0.03, BRICK, 0.28, y + 0.98, 0);
    flag.castShadow = false;
    rock(g, 0.45, STONE_DARK, 1.35, 0.18, 0.6);
    rock(g, 0.34, STONE, -1.25, 0.14, -0.7);
  },
  cove(g) {
    groundDisc(g, 2.7, SAND);
    rock(g, 0.95, STONE, -2.0, 0.42, -0.9, 0.95);
    rock(g, 0.8, STONE_DARK, 2.05, 0.36, -0.8, 0.9);
    rock(g, 0.55, STONE, -1.7, 0.24, 0.85);
    // A beached rowing boat, upside down, ribs showing.
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.3, 2.3, 8, 1), TEAL);
    hull.rotation.z = Math.PI / 2;
    hull.rotation.y = 0.5;
    hull.scale.y = 1;
    hull.position.set(0.25, 0.34, 0.25);
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);
    for (let i = 0; i < 5; i++) {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6), CREAM);
      const a = i * 1.7;
      shell.position.set(Math.cos(a) * 1.35, 0.06,
        Math.sin(a) * 1.25);
      shell.scale.y = 0.45;
      g.add(shell);
    }
    cyl(g, 0.05, 0.07, 1.5, WOOD_DARK, -0.95, 0.72, -0.35, 6)
      .rotation.z = 0.16;
  },
  dock(g) {
    for (let i = 0; i < 7; i++) {
      if (i === 3) continue; // the missing plank
      const plank = box(g, 1.25, 0.08, 0.42,
        i % 2 ? WOOD : WOOD_DARK, 0, 0.42, -1.5 + i * 0.5,
        (i % 3 - 1) * 0.03);
      if (i === 6) plank.rotation.x = 0.22;
    }
    for (const sx of [-0.55, 0.55]) {
      box(g, 0.12, 0.12, 3.4, WOOD_DARK, sx, 0.32, 0);
      for (const z of [-1.45, -0.45, 0.55, 1.45]) {
        const post = cyl(g, 0.07, 0.085, 1.15, WOOD_DARK,
          sx, -0.05, z, 7);
        if (z === 1.45 && sx > 0) post.rotation.z = 0.3;
      }
    }
    const crate = box(g, 0.52, 0.52, 0.52, WOOD, 1.15, 0.26, -1.25, 0.4);
    crate.rotation.z = 0.08;
    cyl(g, 0.3, 0.34, 0.62, TEAL, -1.2, 0.31, -1.05, 10);
    rock(g, 0.4, STONE, 1.5, 0.16, 0.9);
  },
  cave(g) {
    rock(g, 1.7, STONE_DARK, 0, 1.25, -1.25, 1.3);
    rock(g, 1.1, STONE, -1.55, 0.8, -0.8, 1.1);
    rock(g, 1.0, STONE, 1.6, 0.72, -0.75, 1.05);
    const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.92, 18),
      new THREE.MeshBasicMaterial({ color: '#10151C' }));
    mouth.position.set(0, 0.98, 0.02);
    mouth.scale.y = 1.18;
    g.add(mouth);
    const crystal = mat('#7FD4C9', { emissive: '#2E7E76',
      emissiveIntensity: 0.65, roughness: 0.35 });
    const crystal2 = mat('#C9A7E8', { emissive: '#6E4E9E',
      emissiveIntensity: 0.55, roughness: 0.35 });
    const shards = [
      [-0.85, 0.42, 0.35, 0.95, crystal], [0.88, 0.36, 0.3, 0.8, crystal2],
      [-0.55, 0.22, 0.62, 0.55, crystal2], [0.58, 0.2, 0.66, 0.5, crystal],
      [0, 0.16, 0.85, 0.42, crystal]
    ];
    for (const [x, y, z, h, m] of shards) {
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(0.16, h, 6), m);
      shard.position.set(x, y, z);
      shard.rotation.z = x * 0.35;
      shard.castShadow = true;
      g.add(shard);
    }
    groundDisc(g, 1.9, mat('#6E6258'), 0.02).position.z = 0.45;
  }
};

// Circle colliders at local offsets, in physical units.
const COLLIDERS = {
  stones: [[0, 0, 1.15, 0.5]],
  lighthouse: [[0, 0, 1.15, 4.4]],
  waterfall: [[0, -1.2, 1.7, 2.6], [-1.25, -1.0, 0.9, 1.8],
    [1.3, -0.95, 0.85, 1.7]],
  clearing: [[0, 0, 0.72, 0.62]],
  cairn: [[0, 0, 1.3, 1.9]],
  cove: [[0.25, 0.25, 0.95, 0.75], [-2.0, -0.9, 0.95, 1.0],
    [2.05, -0.8, 0.85, 0.9]],
  dock: [[1.15, -1.25, 0.5, 0.6], [-1.2, -1.05, 0.5, 0.7]],
  cave: [[0, -0.85, 1.75, 2.8], [-1.55, -0.8, 1.0, 1.9],
    [1.6, -0.75, 0.95, 1.8]]
};

export function buildLandmarks(seed, villageDir) {
  S.landmarks = [];
  const houseDirs = (S.houses || []).map(h => h.dir);
  const placed = placeLandmarks(seed, houseDirs, villageDir);
  S.discoverySave = loadSave(seed);
  const found = new Set(discoveriesFor(S.discoverySave, seed));
  S.discoveries = [...found];
  S.foundCount = found.size;
  for (const place of placed) {
    const group = new THREE.Group();
    BUILDERS[place.kind](group);
    // Face the village for the first find, outward for the
    // rest: the approach side is local +Z.
    const heading = place.kind === 'stones' && villageDir
      ? villageDir.clone().addScaledVector(place.dir,
          -villageDir.dot(place.dir)).normalize()
      : tangentOf(place.dir);
    const up = place.dir.clone();
    const bz = heading.clone();
    const bx = new THREE.Vector3().crossVectors(up, bz).normalize();
    group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(bx, up, bz));
    group.position.copy(up)
      .multiplyScalar(R + Math.max(place.height, SEA));
    group.userData.landmark = place.id;
    S.world.add(group);
    // Not in S.placed: seatPlaced re-seats placed nature by
    // userData.dir and would lose the landmark heading.
    // The group lives and dies with S.world on rebuild.
    // Local basis for collider offsets is bx/bz above.
    for (const [x, z, radiusUnits, height] of
        COLLIDERS[place.kind] || []) {
      const dir = up.clone().addScaledVector(bx, x / R)
        .addScaledVector(bz, z / R).normalize();
      S.colliders.push({ dir, kind: 'landmark',
        radiusUnits: radiusUnits + 0.22, height });
    }
    S.landmarks.push({ ...place, group,
      found: found.has(place.id) });
  }
  clearScatterForLandmarks(S.landmarks);
  return S.landmarks;
}

// Check the traveller against every undiscovered landmark.
// Returns the newly found place, or null. Caller captions it.
export function checkDiscoveries(charDir) {
  for (const place of S.landmarks || []) {
    if (place.found) continue;
    if (unitsBetween(charDir, place.dir) <= place.discover) {
      place.found = true;
      if (!S.discoverySave) S.discoverySave = loadSave(S.seed);
      recordDiscovery(S.discoverySave, S.seed, place.id);
      writeSave(S.discoverySave);
      S.discoveries = discoveriesFor(S.discoverySave, S.seed);
      S.foundCount = S.discoveries.length;
      return place;
    }
  }
  return null;
}
export function resetCurrentDiscoveries() {
  if (!S.discoverySave) S.discoverySave = loadSave(S.seed);
  resetDiscoveries(S.discoverySave, S.seed);
  writeSave(S.discoverySave);
  S.discoveries = [];
  S.foundCount = 0;
  for (const place of S.landmarks || []) place.found = false;
}
