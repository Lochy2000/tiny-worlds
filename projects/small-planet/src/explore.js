// explore.js: named places, biomes and landmarks pass,
// 1 Jan 2027.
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
    kind: 'stones', clear: 3.6, discover: 4.2 },
  { id: 'lighthouse', name: 'The Old Lighthouse',
    kind: 'lighthouse', clear: 3.4, discover: 5.0 },
  { id: 'waterfall', name: 'The Waterfall',
    kind: 'waterfall', clear: 3.9, discover: 5.0 },
  { id: 'clearing', name: 'The Forest Clearing',
    kind: 'clearing', clear: 4.0, discover: 4.6 },
  { id: 'cairn', name: 'The High Cairn',
    kind: 'cairn', clear: 3.0, discover: 4.4 },
  { id: 'cove', name: 'The Beach Cove',
    kind: 'cove', clear: 4.1, discover: 5.0 },
  { id: 'old-dock', name: 'The Old Dock',
    kind: 'dock', clear: 3.7, discover: 5.0 },
  { id: 'crystal-cave', name: 'The Crystal Cave',
    kind: 'cave', clear: 3.9, discover: 4.8 }
];
export const LANDMARK_COUNT = LANDMARKS.length;
export const LANDMARK_MIN_GAP = 9;   // units between landmarks
// Apron radius per place: the dressed ground round it,
// 2.5 to 4.5 units for the major places. Scatter clears
// to clear (apron plus margin) in LANDMARKS above.
export const LANDMARK_APRONS = {
  stones: 3.0, lighthouse: 2.8, waterfall: 3.3,
  clearing: 3.4, cairn: 2.4, cove: 3.6, dock: 3.0, cave: 3.3
};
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
  const candidates = sampleDirs(rng, 1800);
  const placed = [];
  const report = { placed: 0, relaxed: {}, fallbacks: [] };
  for (const def of LANDMARKS) {
    let best = null;
    // Relax in steps: score bands widen, spacing shrinks.
    // A place is never silently dropped: after the relaxed
    // rounds a fallback picks the best standable candidate
    // left, spacing as a penalty rather than a gate, and
    // the report says which places needed it.
    for (let relax = 0; relax < 6 && !best; relax++) {
      const gap = Math.max(5.5, LANDMARK_MIN_GAP - relax * 0.7);
      const houseGap = Math.max(4.0, HOUSE_MIN_GAP - relax * 0.5);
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
          best = { def, dir: dir.clone(), total, relax };
        }
      }
    }
    if (!best) {
      for (const dir of candidates) {
        const h = heightAt(dir), slope = slopeAt(dir);
        if (h < -0.05 || h > 1.15 || slope > 1.05) continue;
        let total = 1 - slope - Math.abs(h - 0.4);
        for (const p of placed) {
          total -= Math.max(0, 7 - unitsBetween(p.dir, dir)) * 0.4;
        }
        for (const hd of houseDirs || []) {
          total -= Math.max(0, 5 - unitsBetween(hd, dir)) * 0.4;
        }
        if (!best || total > best.total) {
          best = { def, dir: dir.clone(), total, relax: 99 };
        }
      }
      if (best) report.fallbacks.push(def.kind);
    }
    if (best) {
      if (best.relax > 0 && best.relax < 99) {
        report.relaxed[def.kind] = best.relax;
      }
      placed.push({ ...def, dir: best.dir,
        height: heightAt(best.dir),
        biome: biomeAt(best.dir).name,
        relax: best.relax });
    }
  }
  report.placed = placed.length;
  placed.report = report;
  return placed;
}

// Downhill tangent at a direction, from height samples
// either side. Waterfall and cave face downhill, out of
// the slope; dock and cove face the water.
export function downhillDir(dir) {
  const t = tangentOf(dir);
  const w = dir.clone().cross(t).normalize();
  const e = angleForUnits(0.6);
  const sample = (axis, sign) => heightAt(dir.clone()
    .addScaledVector(axis, sign * e).normalize());
  const dhT = sample(t, 1) - sample(t, -1);
  const dhW = sample(w, 1) - sample(w, -1);
  const down = t.multiplyScalar(-dhT).addScaledVector(w, -dhW);
  if (down.lengthSq() < 1e-8) return tangentOf(dir);
  return down.normalize();
}
export function waterDir(dir) {
  const t = tangentOf(dir);
  const w = dir.clone().cross(t).normalize();
  let best = null, bestH = Infinity;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const cand = dir.clone()
      .addScaledVector(t, Math.cos(a) * angleForUnits(3.2))
      .addScaledVector(w, Math.sin(a) * angleForUnits(3.2))
      .normalize();
    const h = heightAt(cand);
    if (h < bestH) { bestH = h; best = cand; }
  }
  if (best && bestH < 0.08) {
    const toward = best.addScaledVector(dir, -best.dot(dir));
    if (toward.lengthSq() > 1e-8) return toward.normalize();
  }
  return downhillDir(dir);
}
// Local +Z for a place: the way its front faces.
export function headingForLandmark(kind, dir, villageDir) {
  const towardVillage = () => {
    if (!villageDir) return tangentOf(dir);
    const v = villageDir.clone()
      .addScaledVector(dir, -villageDir.dot(dir));
    return v.lengthSq() > 1e-8 ? v.normalize() : tangentOf(dir);
  };
  switch (kind) {
    case 'waterfall':
    case 'cave':
      return downhillDir(dir);
    case 'dock':
    case 'cove':
      return waterDir(dir);
    case 'lighthouse':
      // Door and hut face land, uphill from the water.
      return waterDir(dir).negate();
    default:
      return towardVillage();
  }
}
// Footprint grounding: sample the apron disc in the place
// frame. Heights are local Y relative to the centre plane,
// curvature included, so a builder can sink its base and
// seat its apron on the real ground instead of floating
// a flat disc over the downhill side.
export function footprintGrounding(dir, heading, radius) {
  const up = dir.clone().normalize();
  const bz = heading.clone()
    .addScaledVector(up, -heading.dot(up)).normalize();
  const bx = new THREE.Vector3().crossVectors(up, bz).normalize();
  const centreH = heightAt(up);
  const localY = (x, z) => {
    const sampleDir = up.clone()
      .addScaledVector(bx, x / R).addScaledVector(bz, z / R)
      .normalize();
    return heightAt(sampleDir) - centreH -
      (x * x + z * z) / (2 * R);
  };
  let minLocalY = Infinity, maxLocalY = -Infinity, samples = 0;
  for (let ring = 0; ring <= 4; ring++) {
    const r = radius * ring / 4;
    const n = ring === 0 ? 1 : 12;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const y = localY(Math.cos(a) * r, Math.sin(a) * r);
      minLocalY = Math.min(minLocalY, y);
      maxLocalY = Math.max(maxLocalY, y);
      samples++;
    }
  }
  // Sink toward the low side, clamped: the apron mesh
  // itself follows the terrain, the sink just keeps prop
  // bases and skirts buried on the downhill edge.
  const lift = Math.max(-0.28, Math.min(0.02,
    minLocalY * 0.35)) - 0.02;
  return { bx, bz, centreH, minLocalY, maxLocalY,
    range: maxLocalY - minLocalY, lift, samples, localY };
}

/* ---------- building the places ---------- */

// Shared materials: one program, no per-mesh material
// churn. Animated parts (beam, lamp, fireflies, mist,
// waterfall) get their own material and register in
// S.landmarkAnims for planet.js updateSky. Glow is
// emissive plus additive halos, never point lights.
const mat = (colour, extra = {}) => new THREE.MeshStandardMaterial({
  color: colour, roughness: 1, flatShading: true, ...extra });
const STONE = mat('#7A6F63');
const STONE_DARK = mat('#5E554B');
const STONE_PALE = mat('#9A9186');
const WOOD = mat('#8A5A33');
const WOOD_DARK = mat('#6B4A2E');
const CREAM = mat('#F3EFE6');
const RUST = mat('#A44A38');
const TEAL = mat('#2E6E7E');
const SAND = mat('#D9C3A3');
const GRAVEL = mat('#A79B8A');
const MOSS = mat('#6E8A52');
const PINE = mat('#2F5D4A');
const BROAD = mat('#3E7D4E');
const SNOWM = mat('#EEF3F5');
const DARK = new THREE.MeshBasicMaterial({ color: '#10151C' });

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
// Rock seated on the real ground at (x, z), sunk by sink.
function rockAt(g, ctx, r, material, x, z, sink = 0.35, sy = 0.85) {
  return rock(g, r, material, x,
    ctx.gy(x, z) + r * sy * (1 - sink), z, sy);
}
function groundDisc(group, r, material, y = 0.03) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 24), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  group.add(m);
  return m;
}
// Terrain-seated apron: a disc whose vertices follow the
// ground, so the dressed area round a place never floats
// over the downhill side or clips through the uphill side
// the way the old centre-seated flat discs did.
function apron(g, ctx, radius, material) {
  const rings = 4, segs = 20;
  const positions = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    const r = radius * ring / rings;
    const n = ring === 0 ? 1 : segs;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      positions.push(x, ctx.gy(x, z) + 0.045, z);
    }
  }
  // Centre fan, then ring quads. Vertex offsets: centre 0,
  // ring k starts at 1 + (k - 1) * segs.
  for (let i = 0; i < segs; i++) {
    indices.push(0, 1 + (i + 1) % segs, 1 + i);
  }
  for (let ring = 1; ring < rings; ring++) {
    const inner = 1 + (ring - 1) * segs;
    const outer = 1 + ring * segs;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % segs;
      indices.push(inner + i, outer + j, outer + i);
      indices.push(inner + i, inner + j, outer + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  g.add(m);
  return m;
}
// Short worn path from the apron edge, seated segment by
// segment. Sparing: one per place that has an approach.
function pathStrip(g, ctx, sign, length, material, x0 = 0) {
  const segs = 5, halfW = 0.30;
  const positions = [], indices = [];
  for (let i = 0; i <= segs; i++) {
    const z = sign * (1.6 + length * i / segs);
    const x = x0 + Math.sin(i * 1.3) * 0.14;
    positions.push(x - halfW, ctx.gy(x - halfW, z) + 0.05, z);
    positions.push(x + halfW, ctx.gy(x + halfW, z) + 0.05, z);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, material);
  m.receiveShadow = true;
  g.add(m);
  return m;
}
function signpost(g, ctx, x, z, spin) {
  const y = ctx.gy(x, z);
  cyl(g, 0.035, 0.045, 0.85, WOOD_DARK, x, y + 0.42, z, 6);
  const board = box(g, 0.62, 0.18, 0.05, WOOD,
    x, y + 0.78, z, spin);
  board.rotation.z = 0.05;
  return board;
}
// Lantern on a post: emissive bulb, additive halo disc.
// Registers a lamp anim; planet.js drives it by night.
function lantern(g, ctx, x, z) {
  const y = ctx.gy(x, z);
  cyl(g, 0.04, 0.055, 1.35, WOOD_DARK, x, y + 0.67, z, 6);
  box(g, 0.26, 0.05, 0.26, WOOD_DARK, x, y + 1.52, z);
  const bulbMat = mat('#FFD98A', { emissive: '#C98F2E',
    emissiveIntensity: 0.3 });
  const bulb = box(g, 0.17, 0.22, 0.17, bulbMat, x, y + 1.36, z);
  bulb.castShadow = false;
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#FFD98A', transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending });
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16),
    haloMat);
  halo.position.set(x, y + 1.36, z);
  g.add(halo);
  ctx.anim({ type: 'lamp', mat: bulbMat, halo: haloMat });
  return { x, z, height: 1.55 };
}
function glowPoints(g, ctx, radius, count, colour, type, lift) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = ctx.rand() * Math.PI * 2;
    const r = 0.4 + ctx.rand() * radius;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    positions.set([x, ctx.gy(x, z) + lift +
      ctx.rand() * 0.9, z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(positions, 3));
  const pointsMat = new THREE.PointsMaterial({
    color: colour, size: 0.09, transparent: true,
    opacity: 0, depthWrite: false });
  const points = new THREE.Points(geo, pointsMat);
  g.add(points);
  ctx.anim({ type, mat: pointsMat, group: points,
    phase: ctx.rand() * 6 });
  return points;
}
function mushrooms(g, ctx, count, radius) {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    const y = ctx.gy(x, z);
    cyl(g, 0.05, 0.07, 0.3, CREAM, x, y + 0.15, z, 6);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.2, 8), RUST);
    cap.position.set(x, y + 0.38, z);
    cap.castShadow = true;
    g.add(cap);
  }
}

const BUILDERS = {
  stones(g, ctx) {
    apron(g, ctx, LANDMARK_APRONS.stones, MOSS);
    pathStrip(g, ctx, 1, 2.4, GRAVEL);
    signpost(g, ctx, 0.85, 2.9, 0.5);
    // Uneven ring, one tall stone, a lintel across the two
    // back stones: a silhouette from any side.
    const ring = [];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + 0.25;
      const tall = i === 3 ? 2.6 : 1.35 + ctx.rand() * 0.85;
      const x = Math.cos(a) * 1.65, z = Math.sin(a) * 1.65;
      const stone = box(g, 0.44, tall, 0.32,
        i % 2 ? STONE : STONE_DARK,
        x, ctx.gy(x, z) + tall / 2 - 0.18, z, -a);
      stone.rotation.z = (ctx.rand() - 0.5) * 0.09;
      ring.push({ x, z, tall });
    }
    const lintel = box(g, 1.7, 0.3, 0.5, STONE_PALE,
      (ring[2].x + ring[3].x) / 2,
      ctx.gy(ring[3].x, ring[3].z) + ring[3].tall - 0.05,
      (ring[2].z + ring[3].z) / 2, 0.9);
    lintel.rotation.z = 0.07;
    box(g, 1.5, 0.34, 0.8, STONE_DARK, 0,
      ctx.gy(0, 0) + 0.12, 0, 0.3);
    rockAt(g, ctx, 0.3, STONE, 0.95, 0.75);
    rockAt(g, ctx, 0.22, STONE_DARK, -0.85, -0.65);
    mushrooms(g, ctx, 5, 2.25);
    glowPoints(g, ctx, 2.1, 26, '#FFD98A', 'fireflies', 0.5);
  },
  lighthouse(g, ctx) {
    apron(g, ctx, LANDMARK_APRONS.lighthouse, GRAVEL);
    pathStrip(g, ctx, 1, 2.4, SAND);
    signpost(g, ctx, -0.9, 2.8, -0.4);
    // Cream and rust bands, gallery with a rail ring, lamp
    // room, keeper hut beside. Base skirt sinks to the low
    // side of the footprint.
    const baseY = ctx.minY(1.1);
    const ty = ctx.gy(0, 0);
    cyl(g, 0.82, 1.05, 0.9, STONE_DARK, 0, baseY + 0.35, 0, 12);
    cyl(g, 0.60, 0.82, 1.95, CREAM, 0, ty + 1.22, 0, 12);
    cyl(g, 0.52, 0.64, 0.95, RUST, 0, ty + 2.62, 0, 12);
    cyl(g, 0.45, 0.55, 0.9, CREAM, 0, ty + 3.52, 0, 12);
    cyl(g, 0.47, 0.50, 0.28, RUST, 0, ty + 4.08, 0, 12);
    cyl(g, 0.70, 0.70, 0.13, STONE_DARK, 0, ty + 4.28, 0, 12);
    const rail = new THREE.Mesh(
      new THREE.TorusGeometry(0.64, 0.03, 6, 20), WOOD_DARK);
    rail.rotation.x = Math.PI / 2;
    rail.position.y = ty + 4.62;
    g.add(rail);
    const lampMat = mat('#FFD98A', { emissive: '#C98F2E',
      emissiveIntensity: 0.4 });
    const lamp = cyl(g, 0.34, 0.34, 0.52, lampMat, 0, ty + 4.62, 0, 8);
    lamp.castShadow = false;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(0.60, 0.66, 10), TEAL);
    roof.position.y = ty + 5.2;
    roof.castShadow = true;
    g.add(roof);
    box(g, 0.42, 0.9, 0.09, WOOD_DARK, 0, ty + 0.72, 0.82);
    box(g, 0.7, 0.16, 0.42, STONE_PALE, 0, ctx.gy(0, 1.05) + 0.08, 1.05);
    box(g, 0.22, 0.32, 0.07, TEAL, 0.5, ty + 2.65, 0.40, 0.7);
    box(g, 0.22, 0.32, 0.07, TEAL, -0.42, ty + 3.55, 0.32, -0.8);
    // Keeper hut, landward side.
    const hx = 1.65, hz = 0.9, hy = ctx.gy(hx, hz);
    box(g, 1.15, 0.85, 0.95, CREAM, hx, hy + 0.42, hz, 0.25);
    const hutRoof = new THREE.Mesh(
      new THREE.ConeGeometry(0.95, 0.55, 4), RUST);
    hutRoof.position.set(hx, hy + 1.12, hz);
    hutRoof.rotation.y = Math.PI / 4 + 0.25;
    hutRoof.castShadow = true;
    g.add(hutRoof);
    box(g, 0.34, 0.62, 0.07, WOOD_DARK, hx - 0.2, hy + 0.32,
      hz + 0.5, 0.25);
    rockAt(g, ctx, 0.55, STONE, -1.35, -0.9);
    rockAt(g, ctx, 0.42, STONE_DARK, 1.15, -1.25);
    rockAt(g, ctx, 0.34, STONE, -0.7, -1.7);
    // Rotating beam at night, additive fake, no light.
    const pivot = new THREE.Group();
    pivot.position.y = ty + 4.62;
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#FFE9B0', transparent: true, opacity: 0,
      depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending });
    const beam = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 7.5, 12, 1, true), beamMat);
    beam.rotation.z = Math.PI / 2;
    beam.position.x = 3.75;
    pivot.add(beam);
    const beam2 = beam.clone();
    beam2.rotation.z = -Math.PI / 2;
    beam2.position.x = -3.75;
    pivot.add(beam2);
    g.add(pivot);
    ctx.anim({ type: 'beam', group: pivot, mat: beamMat,
      phase: ctx.rand() * 6 });
    ctx.anim({ type: 'lamp', mat: lampMat });
  },
  waterfall(g, ctx) {
    apron(g, ctx, LANDMARK_APRONS.waterfall, MOSS);
    signpost(g, ctx, 1.7, 2.2, 0.7);
    // Cliff mass behind, three animated ribbons over it,
    // pond and foam in front, mist breathing at the base.
    rockAt(g, ctx, 1.55, STONE_DARK, 0, -1.45, 0.18, 1.3);
    rockAt(g, ctx, 1.05, STONE, -1.35, -1.05, 0.2, 1.12);
    rockAt(g, ctx, 0.95, STONE, 1.4, -1.0, 0.2, 1.05);
    rockAt(g, ctx, 0.7, STONE_PALE, -0.8, -1.9, 0.25, 1.0);
    const fallMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix *
            vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float stripes = 0.5 + 0.5 *
            sin((vUv.y * 7.0 + uTime * 1.6) * 6.2831);
          float edge = smoothstep(0.0, 0.22, vUv.x) *
            smoothstep(1.0, 0.78, vUv.x);
          vec3 c = mix(vec3(0.55, 0.78, 0.85),
            vec3(0.92, 0.98, 1.0), stripes);
          gl_FragColor = vec4(c, (0.38 + stripes * 0.4) * edge);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const ribbons = [[0, 0.62, 2.9], [-0.42, 0.34, 2.45],
      [0.44, 0.28, 2.2]];
    for (const [x, w, h] of ribbons) {
      const fall = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h, 1, 6), fallMat);
      const pos = fall.geometry.attributes.position;
      if (pos && pos.count && pos.getY && pos.setZ) {
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          pos.setZ(i, Math.pow((h / 2 - y) / h, 2) * 0.6);
        }
        pos.needsUpdate = true;
        fall.geometry.computeVertexNormals();
      }
      fall.position.set(x, ctx.gy(0, 0.4) + h / 2 + 0.12, -0.38);
      fall.rotation.x = 0.10;
      g.add(fall);
    }
    ctx.anim({ type: 'fall', mat: fallMat });
    const pond = groundDisc(g, 1.6,
      mat('#3E8EA6', { roughness: 0.3 }), ctx.gy(0, 0.9) + 0.07);
    pond.position.z = 0.9;
    pond.scale.set(1.15, 1, 0.9);
    const foamMat = new THREE.MeshBasicMaterial({
      color: '#F3EFE6', transparent: true, opacity: 0.75,
      depthWrite: false });
    const foam = groundDisc(g, 0.7, foamMat, ctx.gy(0, 0.1) + 0.1);
    foam.position.z = 0.05;
    ctx.anim({ type: 'mist', mat: foamMat, mesh: foam,
      base: 0.75, phase: 1 });
    const mistMat = new THREE.MeshBasicMaterial({
      color: '#EAF4F2', transparent: true, opacity: 0.28,
      depthWrite: false, side: THREE.DoubleSide });
    const mist = groundDisc(g, 1.25, mistMat, ctx.gy(0, 0.3) + 0.42);
    mist.position.z = 0.3;
    ctx.anim({ type: 'mist', mat: mistMat, mesh: mist,
      base: 0.28, phase: 3 });
    // Ferns at the wet edges.
    for (const [x, z] of [[-1.8, 0.5], [1.85, 0.4],
        [-1.5, 1.5], [1.6, 1.6]]) {
      const fern = new THREE.Mesh(
        new THREE.ConeGeometry(0.42, 0.55, 6), BROAD);
      fern.position.set(x, ctx.gy(x, z) + 0.22, z);
      fern.scale.y = 0.75;
      fern.castShadow = true;
      g.add(fern);
    }
    rockAt(g, ctx, 0.36, STONE, -1.7, 1.1);
    rockAt(g, ctx, 0.3, STONE_DARK, 1.65, 1.2);
  },
  clearing(g, ctx) {
    // Negative space is the landmark: open lush apron, a
    // ring of mushrooms and stones, stump and lantern in
    // the middle, trees owned by the place round the edge
    // so the clearing always has a forest to clear from.
    apron(g, ctx, LANDMARK_APRONS.clearing,
      mat('#4C8A57'));
    pathStrip(g, ctx, 1, 2.2, GRAVEL);
    signpost(g, ctx, 0.95, 3.0, 0.4);
    mushrooms(g, ctx, 9, 1.9);
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + 0.7;
      rockAt(g, ctx, 0.2 + ctx.rand() * 0.14, STONE_PALE,
        Math.cos(a) * 2.45, Math.sin(a) * 2.45, 0.45);
    }
    const stumpY = ctx.gy(0, 0);
    cyl(g, 0.44, 0.55, 0.58, WOOD, 0, stumpY + 0.29, 0, 10);
    cyl(g, 0.38, 0.38, 0.07, SAND, 0, stumpY + 0.61, 0, 10);
    lantern(g, ctx, 0.85, -0.55);
    const log = cyl(g, 0.17, 0.19, 1.7, WOOD_DARK,
      -1.15, ctx.gy(-1.15, -0.95) + 0.18, -0.95, 8);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = 0.6;
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.35;
      if (Math.abs(a - Math.PI / 2) < 0.55) continue;
      const x = Math.cos(a) * 3.35, z = Math.sin(a) * 3.35;
      const y = ctx.gy(x, z);
      cyl(g, 0.07, 0.11, 0.8, WOOD_DARK, x, y + 0.4, z, 6);
      const crown = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.85, 0),
        i % 2 ? BROAD : PINE);
      crown.position.set(x, y + 1.55, z);
      crown.scale.set(1.25, 0.85, 1.25);
      crown.castShadow = true;
      crown.userData.fadePart = 'canopy';
      g.add(crown);
      ctx.extraCollider(x, z, 0.42, 2.2);
      ctx.extraOccluder(x, z, 1.5, 1.0);
    }
    glowPoints(g, ctx, 2.4, 30, '#FFD98A', 'fireflies', 0.45);
  },
  cairn(g, ctx) {
    const cold = ctx.biome && ctx.biome.cold > 0.4;
    apron(g, ctx, LANDMARK_APRONS.cairn, cold ? SNOWM : GRAVEL);
    signpost(g, ctx, 1.15, 1.9, 0.6);
    // Stacked uneven stones, not discs: each layer a
    // squashed rock, offset, shrinking to the flag.
    const sizes = [1.05, 0.86, 0.68, 0.52, 0.38, 0.26];
    let y = ctx.gy(0, 0);
    sizes.forEach((r, i) => {
      const stone = rock(g, r,
        i % 2 ? STONE : STONE_DARK,
        (ctx.rand() - 0.5) * 0.16, y + r * 0.34,
        (ctx.rand() - 0.5) * 0.16, 0.55);
      if (cold && i > 2) stone.material = STONE_PALE;
      y += r * 0.58;
    });
    cyl(g, 0.025, 0.025, 1.3, WOOD_DARK, 0, y + 0.55, 0, 6);
    const flag = box(g, 0.56, 0.32, 0.03, RUST, 0.3, y + 1.02, 0);
    flag.castShadow = false;
    ctx.anim({ type: 'flag', mesh: flag });
    rockAt(g, ctx, 0.46, STONE_DARK, 1.45, 0.65);
    rockAt(g, ctx, 0.36, STONE, -1.35, -0.75);
    rockAt(g, ctx, 0.28, STONE_PALE, -0.9, 1.25);
    if (cold) {
      glowPoints(g, ctx, 2.0, 22, '#FFFFFF', 'sparkle', 0.35);
    }
  },
  cove(g, ctx) {
    // Sand apron to the water, rock arms curving round it,
    // foam arcs at the waterline, beached boat in the
    // middle. Local +Z is the water.
    apron(g, ctx, LANDMARK_APRONS.cove, SAND);
    const arms = [[-2.15, -0.7, 1.0], [-2.45, 0.55, 0.8],
      [-2.3, 1.7, 0.6], [2.2, -0.75, 0.9], [2.5, 0.5, 0.75],
      [2.35, 1.65, 0.55]];
    for (const [x, z, r] of arms) {
      rockAt(g, ctx, r, z > 1 ? STONE_DARK : STONE, x, z, 0.3, 0.95);
      ctx.extraCollider(x, z, r * 0.95, 1.1);
      ctx.extraOccluder(x, z, r * 0.7, r * 0.95);
    }
    const seaY = ctx.seaY();
    for (let i = 0; i < 3; i++) {
      const foamMat = new THREE.MeshBasicMaterial({
        color: '#F7F1E2', transparent: true,
        opacity: 0.55 - i * 0.12, depthWrite: false });
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(1.5 + i * 0.55, 0.07, 6, 24,
          Math.PI * 0.85), foamMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = Math.PI * 0.08;
      arc.position.set(0, seaY + 0.06 + i * 0.015, 1.15);
      arc.scale.set(1.25, 1, 1);
      g.add(arc);
      ctx.anim({ type: 'mist', mat: foamMat, base: 0.55 - i * 0.12,
        phase: i * 1.7 });
    }
    const hullY = ctx.gy(0.2, -0.2);
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.32, 2.4, 8, 1), TEAL);
    hull.rotation.z = Math.PI / 2;
    hull.rotation.y = 0.5;
    hull.position.set(0.2, hullY + 0.36, -0.2);
    hull.castShadow = true;
    hull.receiveShadow = true;
    g.add(hull);
    box(g, 1.9, 0.09, 0.16, WOOD, 0.2, hullY + 0.72, -0.2, 0.5);
    for (let i = 0; i < 6; i++) {
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 8, 6), CREAM);
      const a = i * 1.7;
      const x = Math.cos(a) * 1.45, z = Math.sin(a) * 1.3 - 0.3;
      shell.position.set(x, ctx.gy(x, z) + 0.06, z);
      shell.scale.y = 0.45;
      g.add(shell);
    }
    lantern(g, ctx, -1.55, -1.55);
    const crateY = ctx.gy(1.35, -1.5);
    box(g, 0.52, 0.52, 0.52, WOOD, 1.35, crateY + 0.26, -1.5, 0.4);
  },
  dock(g, ctx) {
    // Old dock reaching into the water (+Z): uneven planks,
    // one missing, one broken and tilted, posts in the
    // water, rope between posts, crates and a lantern at
    // the land end.
    apron(g, ctx, LANDMARK_APRONS.dock, SAND);
    const deckY = ctx.seaY() + 0.48;
    for (let i = 0; i < 8; i++) {
      if (i === 4) continue;
      const z = -1.55 + i * 0.5;
      const plank = box(g, 1.3, 0.09, 0.44,
        i % 2 ? WOOD : WOOD_DARK,
        (ctx.rand() - 0.5) * 0.07,
        deckY + (ctx.rand() - 0.5) * 0.045, z,
        (ctx.rand() - 0.5) * 0.07);
      if (i === 7) { plank.rotation.x = 0.24; plank.position.y -= 0.08; }
      if (i === 2) plank.rotation.z = 0.045;
    }
    for (const sx of [-0.58, 0.58]) {
      box(g, 0.13, 0.13, 4.0, WOOD_DARK, sx, deckY - 0.11, 0.2);
      for (const z of [-1.5, -0.5, 0.5, 1.5, 2.1]) {
        const post = cyl(g, 0.075, 0.09, 1.7, WOOD_DARK,
          sx, deckY - 0.55, z, 7);
        if (z === 2.1 && sx > 0) post.rotation.z = 0.28;
        if (z === 1.5 && sx < 0) post.rotation.x = -0.12;
      }
      // Rope swags along the side, sagging cylinders.
      for (const z of [-1.0, 0.0, 1.0]) {
        const rope = cyl(g, 0.028, 0.028, 1.06, SAND,
          sx, deckY + 0.30, z, 5);
        rope.rotation.x = Math.PI / 2 - 0.18;
      }
      cyl(g, 0.05, 0.06, 0.75, WOOD_DARK, sx, deckY + 0.37, -1.5, 6);
      cyl(g, 0.05, 0.06, 0.75, WOOD_DARK, sx, deckY + 0.37, 0.5, 6);
    }
    const crateY = ctx.gy(1.3, -1.45);
    const crate = box(g, 0.55, 0.55, 0.55, WOOD,
      1.3, crateY + 0.27, -1.45, 0.4);
    crate.rotation.z = 0.06;
    box(g, 0.42, 0.42, 0.42, WOOD_DARK,
      1.22, crateY + 0.74, -1.5, 0.9);
    cyl(g, 0.31, 0.35, 0.64, TEAL, -1.3, ctx.gy(-1.3, -1.2) + 0.32,
      -1.2, 10);
    lantern(g, ctx, -1.05, -1.95);
    rockAt(g, ctx, 0.42, STONE, 1.7, 0.6);
    signpost(g, ctx, 1.0, -2.15, -0.5);
  },
  cave(g, ctx) {
    apron(g, ctx, LANDMARK_APRONS.cave, GRAVEL);
    pathStrip(g, ctx, 1, 2.3, GRAVEL);
    signpost(g, ctx, -1.15, 2.7, -0.6);
    // Dark mouth in a rock mass, glow crystals either side,
    // sparkles in the air. Local +Z faces downhill, out of
    // the slope, so the mouth meets the approach.
    rockAt(g, ctx, 1.75, STONE_DARK, 0, -1.35, 0.16, 1.32);
    rockAt(g, ctx, 1.12, STONE, -1.65, -0.85, 0.2, 1.12);
    rockAt(g, ctx, 1.02, STONE, 1.7, -0.8, 0.2, 1.06);
    rockAt(g, ctx, 0.65, STONE_PALE, 0.9, -2.0, 0.25, 1.0);
    const mouthY = ctx.gy(0, 0.1);
    const mouth = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 20), DARK);
    mouth.position.set(0, mouthY + 1.02, 0.30);
    mouth.scale.y = 1.2;
    g.add(mouth);
    const glowMat = new THREE.MeshBasicMaterial({
      color: '#7FD4C9', transparent: true, opacity: 0.22,
      depthWrite: false, blending: THREE.AdditiveBlending });
    const glowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.72, 18), glowMat);
    glowDisc.position.set(0, mouthY + 0.95, 0.34);
    glowDisc.scale.y = 1.15;
    g.add(glowDisc);
    ctx.anim({ type: 'mist', mat: glowMat, base: 0.22, phase: 2 });
    const crystal = mat('#7FD4C9', { emissive: '#2E7E76',
      emissiveIntensity: 0.8, roughness: 0.35 });
    const crystal2 = mat('#C9A7E8', { emissive: '#6E4E9E',
      emissiveIntensity: 0.7, roughness: 0.35 });
    const shards = [
      [-1.0, 0.45, 1.05, crystal], [1.02, 0.4, 0.92, crystal2],
      [-0.68, 0.78, 0.62, crystal2], [0.72, 0.82, 0.58, crystal],
      [-1.3, 0.95, 0.5, crystal], [0.1, 1.05, 0.46, crystal2]
    ];
    for (const [x, z, h, m] of shards) {
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(0.17, h, 6), m);
      shard.position.set(x, ctx.gy(x, z) + h / 2 - 0.06, z);
      shard.rotation.z = x * 0.32;
      shard.rotation.x = -0.08;
      shard.castShadow = true;
      g.add(shard);
      ctx.extraCollider(x, z, 0.34, h);
    }
    glowPoints(g, ctx, 1.7, 24, '#BFEFE8', 'sparkle', 0.5);
    rockAt(g, ctx, 0.34, STONE_DARK, -1.9, 0.7);
    rockAt(g, ctx, 0.3, STONE, 2.0, 0.85);
  }
};

// Circle colliders at local offsets, in physical units:
// [x, z, radius, height]. Coverage follows the built
// silhouette: ring stones individually, hut as well as
// tower, arms as well as hull. Builders add more through
// ctx.extraCollider where placement is generated.
export const LANDMARK_COLLIDERS = {
  stones: [[0, 0, 0.95, 0.55],
    ...Array.from({ length: 7 }, (_, i) => {
      const a = i / 7 * Math.PI * 2 + 0.25;
      return [Math.cos(a) * 1.65, Math.sin(a) * 1.65, 0.42, 2.2];
    })],
  lighthouse: [[0, 0, 1.12, 5.2], [1.65, 0.9, 0.85, 1.5],
    [-1.35, -0.9, 0.6, 0.9], [1.15, -1.25, 0.5, 0.8]],
  waterfall: [[0, -1.35, 1.75, 2.8], [-1.35, -1.0, 1.05, 1.9],
    [1.4, -0.95, 0.95, 1.8], [-1.8, 0.5, 0.4, 0.6],
    [1.85, 0.4, 0.4, 0.6]],
  clearing: [[0, 0, 0.72, 0.65], [0.85, -0.55, 0.3, 1.55],
    [-1.15, -0.95, 0.75, 0.45]],
  cairn: [[0, 0, 1.22, 1.9], [1.45, 0.65, 0.5, 0.7],
    [-1.35, -0.75, 0.42, 0.6]],
  cove: [[0.2, -0.2, 1.0, 0.85], [1.35, -1.5, 0.48, 0.6],
    [-1.55, -1.55, 0.3, 1.55]],
  dock: [[1.3, -1.45, 0.55, 1.0], [-1.3, -1.2, 0.5, 0.7],
    [-1.05, -1.95, 0.3, 1.55], [1.7, 0.6, 0.48, 0.6],
    [-0.58, 2.1, 0.24, 1.0], [0.58, 2.1, 0.24, 1.0]],
  cave: [[0, -0.9, 1.85, 3.0], [-1.65, -0.8, 1.05, 2.0],
    [1.7, -0.75, 0.98, 1.9]]
};
// Camera occluders per place: [x, z, lift, radius]. Solid
// blockers, no fade: canopy-only fade stays canopy-only,
// the camera routes round a lighthouse instead.
export const LANDMARK_OCCLUDERS = {
  stones: [[0, 0, 1.1, 1.9]],
  lighthouse: [[0, 0, 1.6, 1.15], [0, 0, 3.4, 0.95],
    [0, 0, 4.9, 0.75], [1.65, 0.9, 0.8, 0.95]],
  waterfall: [[0, -1.2, 1.5, 1.9]],
  clearing: [[0, 0, 0.7, 0.8]],
  cairn: [[0, 0, 1.0, 1.25]],
  cove: [[0.2, -0.2, 0.55, 1.0]],
  dock: [[1.3, -1.45, 0.6, 0.65]],
  cave: [[0, -1.0, 1.6, 2.0]]
};

export function buildLandmarks(seed, villageDir) {
  S.landmarks = [];
  S.landmarkAnims = [];
  const houseDirs = (S.houses || []).map(h => h.dir);
  const placed = placeLandmarks(seed, houseDirs, villageDir);
  S.landmarkReport = placed.report || null;
  S.discoverySave = loadSave(seed);
  const found = new Set(discoveriesFor(S.discoverySave, seed));
  S.discoveries = [...found];
  S.foundCount = found.size;
  for (const place of placed) {
    const heading = headingForLandmark(
      place.kind, place.dir, villageDir);
    const ground = footprintGrounding(place.dir, heading,
      LANDMARK_APRONS[place.kind] || 3);
    const group = new THREE.Group();
    const extraColliders = [];
    const extraOccluders = [];
    const ctx = {
      biome: biomeAt(place.dir),
      rand: placementRng(seed ^ (place.kind.length * 7919) ^
        place.kind.charCodeAt(0) * 104729),
      // Ground height in group local Y at (x, z).
      gy: (x, z) => ground.localY(x, z) - ground.lift,
      minY: radius => footprintGrounding(place.dir, heading,
        radius).minLocalY - ground.lift,
      seaY: () => SEA - ground.centreH - ground.lift,
      anim: entry => {
        S.landmarkAnims.push({ ...entry, dir: place.dir });
      },
      extraCollider: (x, z, radiusUnits, height) =>
        extraColliders.push([x, z, radiusUnits, height]),
      extraOccluder: (x, z, lift, radius) =>
        extraOccluders.push([x, z, lift, radius])
    };
    BUILDERS[place.kind](group, ctx);
    const up = place.dir.clone();
    group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(ground.bx, up, ground.bz));
    group.position.copy(up)
      .multiplyScalar(R + ground.centreH + ground.lift);
    group.userData.landmark = place.id;
    group.userData.grounding = {
      minLocalY: ground.minLocalY, maxLocalY: ground.maxLocalY,
      range: ground.range, lift: ground.lift,
      apron: LANDMARK_APRONS[place.kind]
    };
    S.world.add(group);
    // Not in S.placed: seatPlaced re-seats placed nature by
    // userData.dir and would lose the landmark heading.
    // The group lives and dies with S.world on rebuild.
    const toDir = (x, z) => up.clone()
      .addScaledVector(ground.bx, x / R)
      .addScaledVector(ground.bz, z / R).normalize();
    const colliders = [...(LANDMARK_COLLIDERS[place.kind] || []),
      ...extraColliders];
    for (const [x, z, radiusUnits, height] of colliders) {
      S.colliders.push({ dir: toDir(x, z), kind: 'landmark',
        group, radiusUnits: radiusUnits + 0.22, height });
    }
    const occluders = [...(LANDMARK_OCCLUDERS[place.kind] || []),
      ...extraOccluders];
    for (const [x, z, lift, radius] of occluders) {
      (S.cameraOccluders || (S.cameraOccluders = [])).push({
        dir: toDir(x, z), lift, radius, group,
        kind: 'landmark' });
    }
    let meshes = 0;
    group.traverse(o => { if (o.geometry) meshes++; });
    S.landmarks.push({ ...place, group, heading,
      grounding: group.userData.grounding, meshes,
      colliders: colliders.length,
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
