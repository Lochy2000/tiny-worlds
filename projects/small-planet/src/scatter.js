// scatter.js: instanced nature. Trees, rocks, tufts, flowers, bushes.
// Owns seating instances on the ground after seating. Registers
// trunk and big-rock colliders plus camera occluders as it
// scatters; collision.js enforces them. Canopies, bushes,
// tufts and flowers stay walk-through: only what would stop a
// body at ground level blocks.
import * as THREE from 'three';
import { COL, SEA, R, scaledCount, angleForUnits } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, groundPoint, randomDir, findLand, randomTangent, alignToNormal, biomeAt, UP_Y } from './planet.js';
import { varyColour, hexColour, biomeWeights } from './atmosphere.js';
import { SCALE } from '../../../shared/scale.js';

// Camera occluder contract lives in state.js.
function scatterOccluder(entry) {
  (S.cameraOccluders || (S.cameraOccluders = [])).push(entry);
}

// Per-instance fade for camera occlusion. Instanced trees
// cannot use material opacity without ghosting the whole
// forest, so each instance carries aFade and the shader
// multiplies alpha by it. DoubleSide means a camera inside a
// canopy sees a ghost shell, not black hollow geometry.
export function fadeableInstanced(geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  const fade = new Float32Array(count).fill(1);
  if (THREE.InstancedBufferAttribute) {
    geometry.setAttribute('aFade',
      new THREE.InstancedBufferAttribute(fade, 1));
  }
  material.transparent = true;
  material.depthWrite = true;
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float aFade;\n' +
      'varying float vFade;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n vFade = aFade;');
    shader.fragmentShader = 'varying float vFade;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.a *= vFade;');
  };
  material.customProgramCacheKey = () => 'instanced-fade';
  mesh.userData.fadeAttr = geometry.getAttribute
    ? geometry.getAttribute('aFade') : null;
  return mesh;
}
export function setInstanceFade(mesh, index, fade) {
  const attr = mesh && mesh.userData && mesh.userData.fadeAttr;
  if (!attr || !attr.array || index < 0 || index >= attr.array.length) return;
  attr.array[index] = fade;
  attr.needsUpdate = true;
}

// Instancing: hundreds of trees in two draw calls. Each instance
// matrix is position on the sphere, rotation from local up to the
// surface normal, random spin and scale. Items are kept so seating
// can re-seat them on the new ground height.
export function scatter(geometry, material, count, accept, scaleRange, lift = 0, tint = null, register = null) {
  const mesh = fadeableInstanced(geometry, material, count);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const items = [];
  let placedCount = 0, guard = 0;
  while (placedCount < count && guard++ < count * 40) {
    const dir = randomDir();
    const h = heightAt(dir);
    if (!accept(h, slopeAt(dir), dir)) continue;
    items.push({
      index: placedCount,
      dir, lift,
      scale: scaleRange[0] + S.rand() * (scaleRange[1] - scaleRange[0]),
      rot: S.rand() * Math.PI * 2
    });
    placedCount++;
  }
  mesh.count = placedCount;
  if (tint) {
    // Per-instance colour so a field of trees is not one stamp.
    // Material colour is white where tint is used; the instance
    // colour carries the base, varied per item.
    const c = new THREE.Color();
    items.forEach((item, i) => {
      // Tint may be a hex, an [r,g,b] array, or a function
      // of the item (biome species pick their own colour).
      const chosen = typeof tint === 'function' ? tint(item) : tint;
      const base = Array.isArray(chosen) ? chosen
        : hexColour(chosen);
      const v = varyColour(base, S.rand);
      c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }
  const entry = { mesh, items };
  S.instanced.push(entry);
  seatInstanced(entry);
  // Colliders and occluders keep the item reference, so an
  // item cleared round a house or spawn stops blocking and
  // occluding at the same moment it stops being drawn.
  if (register) for (const item of items) register(item, entry);
  return entry;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(),
      _qs = new THREE.Quaternion(), _s = new THREE.Vector3();
export function seatInstanced(entry) {
  entry.items.forEach((item, i) => {
    const p = groundPoint(item.dir, item.lift * item.scale);
    _q.setFromUnitVectors(UP_Y, item.dir);
    _qs.setFromAxisAngle(UP_Y, item.rot);
    _q.multiply(_qs);
    _s.setScalar(item.cleared ? 0 : item.scale);
    _m.compose(p, _q, _s);
    entry.mesh.setMatrixAt(i, _m);
  });
  entry.mesh.instanceMatrix.needsUpdate = true;
}

// House grounding, 29 Dec 2026. A house is a flat rectangle
// seated on a curved, sloping planet. Seating only the centre
// left the downhill plinth hanging in the air with its
// underside showing. Sample the whole footprint, porch and
// door step, in the house's own tangent frame: localY is the
// terrain height under that point relative to the house base
// plane, in unscaled house units.
export function houseGrounding(dir, spin, dims) {
  const q = new THREE.Quaternion().setFromUnitVectors(UP_Y, dir);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(UP_Y, spin || 0));
  const axisX = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const axisZ = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  const origin = dir.clone().multiplyScalar(R + heightAt(dir));
  const pts = [];
  const hw = dims.width / 2 + 0.14, hd = dims.depth / 2 + 0.14;
  for (let i = 0; i <= 6; i++) {
    const x = -hw + (2 * hw * i) / 6;
    pts.push([x, -hd], [x, hd]);
  }
  for (let i = 1; i < 6; i++) {
    const z = -hd + (2 * hd * i) / 6;
    pts.push([-hw, z], [hw, z]);
  }
  pts.push([0, 0], [-hw, 0], [hw, 0], [0, -hd], [0, hd]);
  // Porch posts and the ground in front of the door step.
  const doorX = -1.05 * dims.scale;
  pts.push([doorX, hd + 0.42], [doorX - 0.45, hd + 0.42],
    [doorX + 0.45, hd + 0.42]);
  let minLocalY = Infinity, maxLocalY = -Infinity;
  let minH = Infinity, water = 0, doorLocalY = 0;
  const samples = pts.map(([x, z], i) => {
    const tangent = origin.clone()
      .addScaledVector(axisX, x).addScaledVector(axisZ, z);
    const sampleDir = tangent.clone().normalize();
    const h = heightAt(sampleDir);
    const terrain = sampleDir.multiplyScalar(R + h);
    const localY = terrain.sub(origin).dot(dir) / dims.scaleY;
    minLocalY = Math.min(minLocalY, localY);
    maxLocalY = Math.max(maxLocalY, localY);
    minH = Math.min(minH, h);
    if (h < SEA + 0.03) water++;
    if (i === pts.length - 3) doorLocalY = localY;
    return { x, z, h, localY };
  });
  // Spin choice score: flat, dry footprint first, door ground
  // near the base plane second. Lower is better.
  const score = (maxLocalY - minLocalY) * dims.scaleY * 2.2 +
    water * 1.5 + Math.max(0, 0.10 - minH) * 3 +
    Math.abs(doorLocalY) * dims.scaleY * 0.55;
  return { samples, minLocalY, maxLocalY, doorLocalY, minH,
    water, score, range: (maxLocalY - minLocalY) * dims.scaleY };
}

export function seatPlaced() {
  for (const obj of S.placed) {
    const ud = obj.userData;
    let lift = ud.lift || 0;
    if (ud.houseGround && ud.dims) {
      // Meet the ground at the door first, within reason, then
      // let the stepped foundation skirt reach the lowest
      // sampled corner. Recomputed on every seat, so seating
      // cannot reopen a gap under the house.
      const ground = houseGrounding(ud.dir, ud.spin, ud.dims);
      const shift = Math.max(-0.20, Math.min(0.24,
        ground.doorLocalY * ud.dims.scaleY + 0.02));
      lift = shift - 0.03;
      ud.grounding = { ...ground, shift,
        skirtBottom: ground.minLocalY -
          (shift + 0.22) / ud.dims.scaleY };
      const top = 0.22;
      const bottom = Math.min(0.02, ud.grounding.skirtBottom);
      const layers = ud.foundationLayers || [];
      layers.forEach((layer, i) => {
        const layerTop = top - ((top - bottom) * i) / layers.length;
        const layerBottom = top -
          ((top - bottom) * (i + 1)) / layers.length;
        layer.scale.y = Math.max(0.02, layerTop - layerBottom);
        layer.position.y = (layerTop + layerBottom) / 2;
      });
      ud.grounding.gap = Math.max(0,
        (bottom - ud.grounding.skirtBottom) * ud.dims.scaleY);
    }
    obj.position.copy(groundPoint(ud.dir, lift));
    alignToNormal(obj, ud.dir);
    if (ud.spin) obj.rotateY(ud.spin);
  }
}

// Grown trees are 3.20 tall with wide canopies. Clear big
// scatter round houses so a canopy does not swallow a roof
// or the door. Cleared items seat at scale zero, and their
// colliders and occluders skip them via the item reference.
export function clearScatterAround(dirs, radius) {
  let changed = false;
  for (const entry of S.instanced) {
    for (const item of entry.items) {
      if (item.scale < 1.4 || item.cleared) continue;
      if (dirs.some(d => d.angleTo(item.dir) < radius)) {
        item.cleared = true;
        changed = true;
      }
    }
  }
  // Trunk, canopy and crown entries share one items array.
  // Re-seat every entry, not just the first that changed, or
  // cleared canopies stay drawn at full scale round houses
  // and spawn while their occluders are already gone.
  if (changed) for (const entry of S.instanced) seatInstanced(entry);
}

// House clearing, 30 Dec 2026. The old clear was a circle
// round the house centre and only for instanced items with
// scale >= 1.4, so small rocks, bushes, tufts and flowers
// spawned inside the walls, and the placed groups (bare
// trees, flower patches) were never cleared at all. That is
// the tree Lochlann found in a house blocking the door:
// a bare tree is a placed group, not instanced scatter.
// Now every nature item carries a kind and a clear radius
// (how far its geometry reaches from its centre), and the
// clear zone is the real footprint plus the door approach,
// in the house frame, expanded by that radius. Nothing
// nature overlaps the walls or the run in
// from the door, at any seed.
export const HOUSE_CLEAR_MARGIN = 0.22;
export const DOOR_APPROACH = Object.freeze(
  { halfWidth: 0.55, length: 2.3 });
export function houseFrameLocal(house, dir) {
  const off = dir.clone()
    .addScaledVector(house.dir, -dir.dot(house.dir))
    .multiplyScalar(R / Math.max(0.5, dir.dot(house.dir)));
  return { x: off.dot(house.basisX), z: off.dot(house.basisZ) };
}
// True when a centre at dir with the given reach would touch
// the footprint or the door approach of this house.
export function inHouseClearZone(house, dir, reach = 0) {
  // Gnomonic local coords wrap round the far side of the
  // planet: a point opposite the village projects back into
  // the footprint. The zone reaches about 0.4 rad, so
  // anything past 0.55 rad is out before projecting.
  if (dir.dot(house.dir) < Math.cos(angleForUnits(5.5))) return false;
  const l = houseFrameLocal(house, dir);
  const halfW = house.dims.width / 2, halfD = house.dims.depth / 2;
  const m = HOUSE_CLEAR_MARGIN + reach;
  if (Math.abs(l.x) < halfW + m && Math.abs(l.z) < halfD + m) {
    return true;
  }
  const doorX = -1.05 * house.dims.scale;
  return Math.abs(l.x - doorX) < DOOR_APPROACH.halfWidth + m &&
    l.z > halfD - 0.1 && l.z < halfD + DOOR_APPROACH.length + m;
}
export function clearScatterForHouses(houses) {
  let cleared = 0;
  for (const entry of S.instanced) {
    for (const item of entry.items) {
      if (item.cleared) continue;
      const reach = item.clearRadius ?? 0.35 * item.scale;
      if (houses.some(h => inHouseClearZone(h, item.dir, reach))) {
        item.cleared = true;
        cleared++;
      }
    }
  }
  // Re-seat every entry: trunk, canopy and crown share one
  // items array, and a cleared item must vanish from all.
  for (const entry of S.instanced) seatInstanced(entry);
  // Placed nature groups: bare trees and flower patches.
  // Anything tagged with a clear radius in userData counts,
  // which also covers a planted tree if planting returns.
  const keep = [];
  for (const obj of S.placed) {
    const ud = obj.userData || {};
    const reach = ud.clearRadius;
    if (ud.dir && Number.isFinite(reach) &&
        houses.some(h => inHouseClearZone(h, ud.dir, reach))) {
      ud.cleared = true;
      obj.visible = false;
      if (S.world && S.world.remove) S.world.remove(obj);
      for (const c of S.colliders) {
        if (c.group === obj) c.disabled = true;
      }
      for (const o of S.cameraOccluders || []) {
        if (o.group === obj) o.cleared = true;
      }
      cleared++;
    } else keep.push(obj);
  }
  S.placed = keep;
  return cleared;
}

// Landmark clearing, 1 Jan 2027. Every nature item whose
// reach touches a landmark footprint goes, instanced and
// placed alike, so no tree stands in the standing stones
// and no bush blocks the cave mouth. Places carry a clear
// radius in physical units.
export function clearScatterForLandmarks(places) {
  let cleared = 0;
  const touches = (dir, reach) => (places || []).some(place =>
    dir.angleTo(place.dir) * R < place.clear + reach);
  for (const entry of S.instanced) {
    for (const item of entry.items) {
      if (item.cleared) continue;
      const reach = item.clearRadius ?? 0.35 * item.scale;
      if (touches(item.dir, reach)) {
        item.cleared = true;
        cleared++;
      }
    }
  }
  for (const entry of S.instanced) seatInstanced(entry);
  const keep = [];
  for (const obj of S.placed) {
    const ud = obj.userData || {};
    const reach = ud.clearRadius;
    if (ud.dir && Number.isFinite(reach) && touches(ud.dir, reach)) {
      ud.cleared = true;
      obj.visible = false;
      if (S.world && S.world.remove) S.world.remove(obj);
      for (const c of S.colliders) {
        if (c.group === obj) c.disabled = true;
      }
      for (const o of S.cameraOccluders || []) {
        if (o.group === obj) o.cleared = true;
      }
      cleared++;
    } else keep.push(obj);
  }
  S.placed = keep;
  return cleared;
}

export function makeTree(scale = SCALE.treeHeight / 1.42) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6),
    new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 }));
  trunk.position.y = 0.25; trunk.castShadow = true;
  trunk.userData.fadePart = 'trunk';
  const top = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: COL.grassA, flatShading: true, roughness: 1 }));
  top.position.y = 0.85; top.castShadow = true;
  top.userData.fadePart = 'canopy';
  // Second, smaller crown offset to one side. One ball on a
  // stick reads as a lollipop; two reads as a tree.
  const crown2 = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({
      color: COL.grassB, flatShading: true, roughness: 1 }));
  crown2.position.set(0.20, 1.14, 0.10); crown2.castShadow = true;
  crown2.userData.fadePart = 'canopy';
  g.add(trunk, top, crown2);
  g.scale.setScalar(scale);
  // Tag for whoever places it. tools.js replaces userData when
  // planting, so collision.js also spots planted trees by
  // shape; keep trunk plus two crowns as the first children.
  g.userData = { kind: 'planted', treeScale: scale,
    clearRadius: 0.55 * scale };
  return g;
}

export function makeFlower() {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, 0.3, 5),
    new THREE.MeshStandardMaterial({ color: COL.grassA, roughness: 1 }));
  stem.position.y = 0.15;
  const head = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.09, 0),
    new THREE.MeshStandardMaterial({
      color: ['#A63A2A', '#C98A1B', '#F3EFE6'][Math.floor(S.rand() * 3)],
      flatShading: true, roughness: 1 }));
  head.position.y = 0.34; head.castShadow = true;
  g.add(stem, head);
  return g;
}

export function makeBareTree() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#5A4632', roughness: 1 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.09, 0.8, 6), mat);
  trunk.position.y = 0.4; trunk.castShadow = true; g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.035, 0.55, 5), mat);
    branch.position.y = 0.85;
    branch.rotation.z = 0.7 + S.rand() * 0.4;
    branch.rotation.y = i * Math.PI / 2 + S.rand();
    branch.translateY(0.22); branch.castShadow = true; g.add(branch);
  }
  return g;
}

export function scatterNature() {
// First builder of a planet (world.js order: scatter, then
// settlement), so the occluder list resets here and settlement
// and planted trees append to it. Colliders reset in world.js.
S.cameraOccluders = [];
// Biomes pass, 1 Jan 2027. Each biome gets its own tree
// silhouette, not one tree tinted four ways: round open
// crowns in meadow, vertical tiered pines in cold country,
// wide layered broadleaf in lush country, flat angular
// scrub crowns in dry country. Accept rules are probability
// mixes on the biome weights, so species thin and thicken
// across the same noisy borders the ground uses. Counts
// are capped and every species is instanced: two or three
// draw calls each, however many stand on the planet.
const keepProb = (b, meadow, dry, lush, cold) => {
  // Normalised weights: a wet cold hillside is a mix of
  // lush and cold, not both at full strength, so species
  // share transition ground instead of stacking there.
  const w = biomeWeights(b);
  // Squared and renormalised: borders sharpen so a species
  // is mostly in its own country, with a genuine mix only
  // where the weights are genuinely close.
  const sq = { meadow: w.meadow ** 2, dry: w.dry ** 2,
    lush: w.lush ** 2, cold: w.cold ** 2 };
  const total = sq.meadow + sq.dry + sq.lush + sq.cold || 1;
  return Math.max(0.02, Math.min(1,
    (sq.meadow * meadow + sq.dry * dry + sq.lush * lush +
      sq.cold * cold) / total));
};
// One tree species: trunk, canopy and optional second crown
// sharing one placement list, tinted per instance, trunk
// collider, canopy occluder (canopy-only fade, as ever).
function treeSpecies(spec) {
  const entry = scatter(spec.trunkGeo,
    new THREE.MeshStandardMaterial({ color: spec.trunk,
      roughness: 1 }),
    spec.count, spec.accept, spec.scaleRange, 0, null,
    item => {
      item.kind = spec.kind;
      item.clearRadius = spec.clear * item.scale;
      S.colliders.push({
        dir: item.dir, kind: 'tree', item, height: 1.6,
        radiusUnits: 0.10 * item.scale + 0.14
      });
      scatterOccluder({
        dir: item.dir, lift: spec.lift * item.scale,
        radius: spec.occluder * item.scale, group: null,
        kind: spec.kind, item
      });
    });
  const canopyMeshes = [];
  for (const layer of spec.layers) {
    const mesh = fadeableInstanced(layer.geo,
      new THREE.MeshStandardMaterial({ color: '#FFFFFF',
        flatShading: true, roughness: 1 }),
      entry.items.length);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const c = new THREE.Color();
    entry.items.forEach((item, i) => {
      const v = varyColour(hexColour(layer.tint(item)), S.rand);
      c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);
      mesh.setColorAt(i, c);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    const layerEntry = { mesh, items: entry.items };
    S.instanced.push(layerEntry);
    seatInstanced(layerEntry);
    canopyMeshes.push(mesh);
  }
  for (const item of entry.items) {
    item.fadeMeshes = [entry.mesh, ...canopyMeshes];
    item.canopyFadeMeshes = canopyMeshes;
    item.trunkFadeMeshes = [entry.mesh];
  }
  S.world.add(entry.mesh, ...canopyMeshes);
  return entry;
}
const geoAt = (geo, x, y, z) => { geo.translate(x, y, z); return geo; };

// Meadow: round open crown plus offset second crown, the
// original tree. Thins hard into dry and cold country.
const trees = treeSpecies({
  kind: 'tree', trunk: COL.trunk, count: scaledCount(72, 155),
  scaleRange: [1.8, 2.7], clear: 0.55, lift: 0.95,
  occluder: 0.54,
  trunkGeo: geoAt(new THREE.CylinderGeometry(0.05, 0.08, 0.5, 6),
    0, 0.25, 0),
  accept: (h, s, dir) => h > 0.16 && h < 0.95 && s < 0.6 &&
    S.rand() < keepProb(biomeAt(dir), 1, 0.10, 0.42, 0.06),
  layers: [
    { geo: geoAt(new THREE.IcosahedronGeometry(0.42, 0), 0, 0.85, 0),
      tint: item => biomeAt(item.dir).lush > 0.4
        ? '#3E7D4E' : '#5E9A4A' },
    { geo: geoAt(new THREE.IcosahedronGeometry(0.28, 0),
        0.20, 1.14, 0.10),
      tint: () => '#79B657' }
  ]
});
S.treeItems = trees.items;

// Cold: tiered pines, narrow and vertical, snow-dusted top
// tier. Dense where cold weight is high, absent elsewhere.
treeSpecies({
  kind: 'pine', trunk: '#4E3A2A', count: scaledCount(52, 115),
  scaleRange: [1.15, 1.8], clear: 0.42, lift: 1.15,
  occluder: 0.44,
  trunkGeo: geoAt(new THREE.CylinderGeometry(0.04, 0.07, 0.7, 6),
    0, 0.35, 0),
  accept: (h, s, dir) => h > 0.16 && h < 1.08 && s < 0.68 &&
    S.rand() < keepProb(biomeAt(dir), 0.02, 0.01, 0.08, 1),
  layers: [
    { geo: geoAt(new THREE.ConeGeometry(0.48, 1.35, 7), 0, 1.05, 0),
      tint: () => '#2F5D4A' },
    { geo: geoAt(new THREE.ConeGeometry(0.33, 1.05, 7), 0, 1.68, 0),
      tint: () => S.rand() < 0.45 ? '#7E9A8E' : '#356650' }
  ]
});

// Lush: broad layered canopy, wider than tall, crowding in
// wet country. Two flattened layers read as one deep crown.
const lushCanopy = new THREE.IcosahedronGeometry(0.58, 0);
lushCanopy.scale(1.3, 0.58, 1.3);
const lushTop = new THREE.IcosahedronGeometry(0.42, 0);
lushTop.scale(1.25, 0.55, 1.25);
treeSpecies({
  kind: 'lush', trunk: '#5A4632', count: scaledCount(50, 115),
  scaleRange: [1.7, 2.5], clear: 0.82, lift: 0.95,
  occluder: 0.78,
  trunkGeo: geoAt(new THREE.CylinderGeometry(0.07, 0.11, 0.65, 6),
    0, 0.32, 0),
  accept: (h, s, dir) => h > 0.14 && h < 0.88 && s < 0.58 &&
    S.rand() < keepProb(biomeAt(dir), 0.04, 0.01, 1, 0.02),
  layers: [
    { geo: geoAt(lushCanopy, 0, 0.92, 0),
      tint: () => S.rand() < 0.4 ? '#2F6245' : '#3E7D4E' },
    { geo: geoAt(lushTop, 0.16, 1.22, 0.08),
      tint: () => '#4C8A57' }
  ]
});

// Dry: flat angular scrub crown on a short trunk, sage and
// rust, sparse even in its own country so dry ground reads
// open. Dodecahedron, squashed and tilted, never round.
const dryCanopy = new THREE.DodecahedronGeometry(0.44, 0);
dryCanopy.scale(1.35, 0.48, 1.05);
if (dryCanopy.rotateZ) dryCanopy.rotateZ(0.16);
treeSpecies({
  kind: 'drytree', trunk: '#6B4A2E', count: scaledCount(40, 90),
  scaleRange: [1.3, 2.1], clear: 0.62, lift: 0.8,
  occluder: 0.58,
  trunkGeo: geoAt(new THREE.CylinderGeometry(0.045, 0.09, 0.55, 6),
    0, 0.27, 0),
  accept: (h, s, dir) => h > 0.14 && h < 0.92 && s < 0.66 &&
    S.rand() < keepProb(biomeAt(dir), 0.05, 0.72, 0.01, 0.02),
  layers: [
    { geo: geoAt(dryCanopy, 0, 0.78, 0),
      tint: () => ['#8A9A6B', '#A88A52', '#9A6A4A']
        [Math.floor(S.rand() * 3)] }
  ]
});

// Rocks: common in dry and cold country and on slopes,
// sparse in lush. Tint follows the biome rock family.
const biomePick = (item, table) => {
  const name = biomeAt(item.dir).name;
  const options = table[name];
  return options[Math.floor(S.rand() * options.length)];
};
const rockGeo = new THREE.DodecahedronGeometry(0.22, 0);
rockGeo.translate(0, 0.1, 0);
S.world.add(scatter(rockGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(70, 170),
  (h, s, dir) => h > 0.05 && h < 1.15 &&
    S.rand() < keepProb(biomeAt(dir), 0.55, 1, 0.4, 0.95) + s * 0.3,
  [0.7, 2.0], 0,
  item => biomePick(item, {
    meadow: ['#8A8178'], dry: ['#9A6A4A', '#A44A38', '#8A8178'],
    lush: ['#5E6B55', '#6E7A5E'], cold: ['#7E8B94', '#B9CED8'] }),
  (item, entry) => {
    item.kind = 'rock';
    item.clearRadius = 0.26 * item.scale;
    item.fadeMeshes = [entry.mesh];
    // Only big rocks block, and a jump hops them. Small ones
    // are ground detail he steps over.
    if (item.scale >= 1.35) {
      S.colliders.push({
        dir: item.dir, kind: 'rock', item, height: 0.45,
        radiusUnits: 0.22 * item.scale + 0.10
      });
    }
    scatterOccluder({
      dir: item.dir, lift: 0.18 * item.scale,
      radius: 0.26 * item.scale, group: null, kind: 'rock', item
    });
  }).mesh);

// Tufts: dense meadow and lush, sparse dry, pale and thin
// in cold country where snow does the ground cover.
const tuftGeo = new THREE.ConeGeometry(0.09, 0.3, 5);
tuftGeo.translate(0, 0.15, 0);
S.world.add(scatter(tuftGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(320, 760),
  (h, s, dir) => h > 0.12 && h < 0.85 && s < 0.7 &&
    S.rand() < keepProb(biomeAt(dir), 1, 0.32, 1, 0.30),
  [0.9, 1.8], 0,
  item => biomePick(item, {
    meadow: ['#79B657', '#A8C86B'], dry: ['#C2A15C', '#8A9A6B'],
    lush: ['#3E7D4E', '#2F6245'], cold: ['#B9CED8', '#8AA5A0'] }),
  item => { item.kind = 'grass';
    item.clearRadius = 0.12 * item.scale; }).mesh);

// Flowers: meadow is the flower country, lush second, dry
// gets rust and cream sparsely, cold gets white and pale
// blue like snowdrops through the snow.
const flowerGeo = new THREE.IcosahedronGeometry(0.08, 0);
flowerGeo.translate(0, 0.22, 0);
S.world.add(scatter(flowerGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(90, 220),
  (h, s, dir) => h > 0.14 && h < 0.7 && s < 0.5 &&
    S.rand() < keepProb(biomeAt(dir), 1, 0.26, 0.72, 0.20),
  [1.0, 1.7], 0,
  item => biomePick(item, {
    meadow: ['#F3EFE6', '#E8B4C8', '#C98A1B', '#A63A2A'],
    dry: ['#C48B4A', '#F3EFE6'],
    lush: ['#E8B4C8', '#F3EFE6', '#C9A7E8'],
    cold: ['#F3EFE6', '#B9CED8'] }),
  item => { item.kind = 'flower';
    item.clearRadius = 0.12 * item.scale; }).mesh);

// Bushes: lush and meadow thickets, dry sage scrub, low
// cold heather. Soft: occlude the camera, never block him.
const bushGeo = new THREE.IcosahedronGeometry(0.3, 0);
bushGeo.translate(0, 0.2, 0); bushGeo.scale(1, 0.75, 1);
S.world.add(scatter(bushGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(80, 200),
  (h, s, dir) => h > 0.14 && h < 0.85 && s < 0.6 &&
    S.rand() < keepProb(biomeAt(dir), 0.85, 0.55, 1, 0.45),
  [0.9, 1.9], 0,
  item => biomePick(item, {
    meadow: ['#5E9A4A'], dry: ['#8A9A6B', '#A88A52'],
    lush: ['#2F6245', '#3E7D4E'], cold: ['#6E7E7A', '#8A6E7E'] }),
  (item, entry) => {
    item.kind = 'bush';
    item.clearRadius = 0.36 * item.scale;
    item.fadeMeshes = [entry.mesh];
    scatterOccluder({
      dir: item.dir, lift: 0.28 * item.scale,
      radius: 0.34 * item.scale, group: null, kind: 'bush', item
    });
  }).mesh);

// Second rock family, mossy in lush, rusty in dry, icy in
// cold. Same collider rule as the first family.
const mossGeo = new THREE.DodecahedronGeometry(0.24, 0);
mossGeo.translate(0, 0.1, 0);
S.world.add(scatter(mossGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(45, 115),
  (h, s, dir) => h > 0.1 && h < 1.05 &&
    S.rand() < keepProb(biomeAt(dir), 0.5, 0.9, 0.85, 0.9),
  [0.8, 1.9], 0,
  item => biomePick(item, {
    meadow: ['#6E7A5E'], dry: ['#9A6A4A'],
    lush: ['#4C6B4A', '#5E7A52'], cold: ['#93A8B2', '#DDE8EC'] }),
  (item, entry) => {
    item.kind = 'rock';
    item.clearRadius = 0.28 * item.scale;
    item.fadeMeshes = [entry.mesh];
    if (item.scale >= 1.4) {
      S.colliders.push({
        dir: item.dir, kind: 'rock', item, height: 0.45,
        radiusUnits: 0.24 * item.scale + 0.08
      });
    }
    scatterOccluder({
      dir: item.dir, lift: 0.18 * item.scale,
      radius: 0.27 * item.scale, group: null, kind: 'rock', item
    });
  }).mesh);

// Lush ferns: flat layered cones under the broadleaf, the
// dense understorey that makes lush feel crowded at ankle
// height too. One instanced draw call, capped.
const fernGeo = new THREE.ConeGeometry(0.34, 0.42, 6);
fernGeo.translate(0, 0.18, 0); fernGeo.scale(1, 0.72, 1);
S.world.add(scatter(fernGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 1 }),
  scaledCount(52, 125),
  (h, s, dir) => h > 0.13 && h < 0.8 && s < 0.6 &&
    S.rand() < keepProb(biomeAt(dir), 0.03, 0.01, 1, 0.02),
  [0.8, 1.6], 0,
  () => ['#2F6245', '#3E7D4E', '#4C8A57']
    [Math.floor(S.rand() * 3)],
  item => { item.kind = 'fern';
    item.clearRadius = 0.36 * item.scale; }).mesh);

// Cold shards: thin pale ice and rock spikes standing out
// of the snow, vertical like the pines. Big ones block.
const shardGeo = new THREE.ConeGeometry(0.15, 0.78, 5);
shardGeo.translate(0, 0.34, 0);
if (shardGeo.rotateZ) shardGeo.rotateZ(0.10);
S.world.add(scatter(shardGeo,
  new THREE.MeshStandardMaterial({ color: '#FFFFFF', flatShading: true, roughness: 0.6 }),
  scaledCount(32, 75),
  (h, s, dir) => h > 0.18 && h < 1.15 && s < 0.75 &&
    S.rand() < keepProb(biomeAt(dir), 0.01, 0.02, 0.01, 1),
  [0.7, 1.7], 0,
  () => ['#DDE8EC', '#B9CED8', '#93A8B2']
    [Math.floor(S.rand() * 3)],
  item => { item.kind = 'shard';
    item.clearRadius = 0.20 * item.scale;
    if (item.scale >= 1.35) {
      S.colliders.push({
        dir: item.dir, kind: 'rock', item, height: 0.8,
        radiusUnits: 0.16 * item.scale + 0.10
      });
    } }).mesh);

// Flower patches: clustered, not evenly spread, and mostly
// meadow or lush. Placed groups carry a clear radius so
// house and landmark clearing can remove them: the tag
// the bigger-world build was missing.
for (let patch = 0; patch < scaledCount(14, 34); patch++) {
  let centre = findLand(0.16, 0.65, 0.45, 120);
  for (let tries = 0; tries < 6; tries++) {
    const b = biomeAt(centre);
    if (b.meadow + b.lush > 0.55) break;
    centre = findLand(0.16, 0.65, 0.45, 120);
  }
  for (let i = 0; i < 7; i++) {
    const dir = centre.clone()
      .addScaledVector(randomTangent(centre),
        S.rand() * angleForUnits(0.5)).normalize();
    if (heightAt(dir) < SEA + 0.05) continue;
    const f = makeFlower(); f.scale.setScalar(1.35);
    f.userData = { dir, lift: 0, kind: 'flower',
      clearRadius: 0.16, spin: S.rand() * Math.PI * 2 };
    S.placed.push(f); S.world.add(f);
  }
}
// Bare trees as individual groups; there are only a few.
// They belong to dry and cold country now, with the clear
// radius tag and a group on the collider so clearing a
// house or landmark footprint disables both.
for (let i = 0; i < scaledCount(16, 38); i++) {
  let dir = findLand(0.2, 0.95, 0.65, 160);
  for (let tries = 0; tries < 8; tries++) {
    const b = biomeAt(dir);
    if (b.dry + b.cold > 0.5) break;
    dir = findLand(0.2, 0.95, 0.65, 160);
  }
  const t = makeBareTree();
  const scale = 2.0 + S.rand() * 0.8;
  t.scale.setScalar(scale);
  t.userData = { dir, lift: 0, kind: 'bare',
    clearRadius: 0.42 * scale, spin: S.rand() * Math.PI * 2 };
  S.placed.push(t); S.world.add(t);
  S.colliders.push({
    dir: dir.clone(), kind: 'bare', height: 1.6, group: t,
    radiusUnits: 0.10 * scale + 0.14
  });
  scatterOccluder({
    dir: dir.clone(), lift: 1.15, radius: 0.75,
    group: t, kind: 'bare'
  });
}

}
