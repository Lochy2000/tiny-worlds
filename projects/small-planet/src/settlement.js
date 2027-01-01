// settlement.js: built things. Houses, paths, fences, lamps, stones,
// islet and bottle. Registers colliders and camera occluders as
// it builds. Does not move the character; collision.js enforces
// the colliders, planet.js reads the occluders.
import * as THREE from 'three';
import { R, SEA, COL, angleForUnits } from './config.js';
import { S } from './state.js';
import { heightAt, slopeAt, groundPoint, randomDir, findLand, randomTangent, alignToNormal, slerpDir } from './planet.js';
import { SCALE } from '../../../shared/scale.js';
import { houseGrounding, inHouseClearZone } from './scatter.js';

// Camera occluder contract lives in state.js.
function settlementOccluder(entry) {
  (S.cameraOccluders || (S.cameraOccluders = [])).push(entry);
}

// House styles, 29 Dec 2026. B varied village is the build.
// A and C stay behind ?houses= for comparison only, no
// visible switcher: Lochlann called the extra UI clutter.
// All three keep the same door wall, so the interior stage
// builds inside the same walls.
export function resolveHouseVariant(search) {
  try {
    const v = new URLSearchParams(search || '').get('houses');
    if (v === 'a' || v === 'b' || v === 'c') return v;
  } catch (e) { /* Node harness has no location */ }
  return 'b';
}
export const HOUSE_VARIANT = resolveHouseVariant(
  typeof location !== 'undefined' ? location.search : '');

// Building size, 29 Dec 2026. Lochlann picked 0.70 after
// seeing 0.80 on his phone. Footprint and depth scale by
// 0.70, but the door does not shrink below 1.40 by 0.50, so
// the walls stay a little taller than a uniform shrink: a
// proportional eaves line would sit under the door head.
// Other sizes stay behind ?hscale=, no visible switcher.
export function resolveHouseScale(search) {
  try {
    const v = parseFloat(new URLSearchParams(search || '').get('hscale'));
    if ([1, 0.9, 0.85, 0.8, 0.7].includes(v)) return v;
  } catch (e) { /* Node harness has no location */ }
  return 0.7;
}
export const HOUSE_SCALE = resolveHouseScale(
  typeof location !== 'undefined' ? location.search : '');
// Geometry is built at the 28 Dec base size, then the group
// scales to the approved size. shared/scale.js carries the
// final 0.70 numbers for interiors and other pieces.
const HOUSE_BASE = Object.freeze({
  doorHeight: 1.55, doorWidth: 0.58, eavesHeight: 2.20,
  ridgeHeight: 3.10, houseWidth: 4.13, houseDepth: 3.35
});
export function houseDims(scale = HOUSE_SCALE) {
  const doorHeight = Math.max(1.40, HOUSE_BASE.doorHeight * scale);
  const doorWidth = Math.max(0.50, HOUSE_BASE.doorWidth * scale);
  // Wall height floors so the door head clears the eaves by
  // about 0.42. At 0.70: footprint 2.89 by 2.35, eaves 1.82,
  // ridge 2.56, door 1.40 by 0.50, traveller 1.29.
  const scaleY = Math.max(scale,
    (doorHeight + 0.42) / HOUSE_BASE.eavesHeight);
  return {
    scale, scaleY,
    width: HOUSE_BASE.houseWidth * scale,
    depth: HOUSE_BASE.houseDepth * scale,
    eaves: HOUSE_BASE.eavesHeight * scaleY,
    ridge: HOUSE_BASE.ridgeHeight * scaleY,
    doorHeight, doorWidth
  };
}

// Shared materials and geometries. Three houses, one cache:
// no per-house material churn, tile rows and trim reuse boxes.
const houseMats = new Map();
function houseMat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!houseMats.has(key)) {
    houseMats.set(key, new THREE.MeshStandardMaterial({
      color, roughness: 1, ...opts }));
  }
  return houseMats.get(key);
}
const houseGeos = new Map();
function boxGeo(w, h, d) {
  const key = `b${w},${h},${d}`;
  if (!houseGeos.has(key)) {
    houseGeos.set(key, new THREE.BoxGeometry(w, h, d));
  }
  return houseGeos.get(key);
}
function addBox(g, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0,
    name = '') {
  const m = new THREE.Mesh(boxGeo(
    +w.toFixed(3), +h.toFixed(3), +d.toFixed(3)), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx; m.rotation.y = ry; m.rotation.z = rz;
  m.castShadow = true; m.receiveShadow = true;
  if (name) m.name = name;
  g.add(m);
  return m;
}
// Closed triangular prism for a gable end, thickness in x,
// base at eaves height, apex at the frozen ridge.
function gableGeo(depth, eaves, ridge, thick) {
  const key = `g${depth},${eaves},${ridge},${thick}`;
  if (houseGeos.has(key)) return houseGeos.get(key);
  const x = thick / 2, z = depth / 2;
  const v = [
    -x, eaves, -z,  -x, eaves, z,  -x, ridge, 0,
     x, eaves, -z,   x, ridge, 0,   x, eaves, z,
    -x, eaves, -z,   x, eaves, -z,  x, ridge, 0,
    -x, eaves, -z,   x, ridge, 0,  -x, ridge, 0,
    -x, eaves, z,   -x, ridge, 0,   x, ridge, 0,
    -x, eaves, z,    x, ridge, 0,   x, eaves, z,
    -x, eaves, -z,  -x, eaves, z,   x, eaves, z,
    -x, eaves, -z,   x, eaves, z,   x, eaves, -z
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(v), 3));
  geo.computeVertexNormals();
  houseGeos.set(key, geo);
  return geo;
}

const HOUSE_STYLES = {
  a: [
    { wall: '#EFE3CC', roof: '#A63A2A', roofDark: '#8C2F22',
      door: '#2E6E7E', trim: '#6B4A2E', porch: true,
      dormer: true, shutters: true, chimneyX: 1.25, over: 0.34 }
  ],
  b: [
    { wall: '#EFE3CC', roof: '#A63A2A', roofDark: '#8C2F22',
      door: '#2E6E7E', trim: '#6B4A2E', porch: true,
      dormer: true, shutters: false, chimneyX: 1.25, over: 0.34 },
    { wall: '#B9C2A4', roof: '#52616B', roofDark: '#42525C',
      door: '#A63A2A', trim: '#54432F', porch: false,
      dormer: false, shutters: true, chimneyX: -1.30, over: 0.28 },
    { wall: '#E4BBA3', roof: '#8A5A33', roofDark: '#744A29',
      door: '#4A6B3F', trim: '#5D4030', porch: true,
      dormer: false, shutters: true, chimneyX: 1.05, over: 0.40 }
  ],
  c: [
    { wall: '#F2E3C2', roof: '#93301F', roofDark: '#7A2818',
      door: '#2E6E7E', trim: '#5D4030', porch: true,
      dormer: true, shutters: true, chimneyX: 1.30, over: 0.55,
      storybook: true },
    { wall: '#E8D8B8', roof: '#7A4A6B', roofDark: '#653D59',
      door: '#A63A2A', trim: '#5D4030', porch: true,
      dormer: true, shutters: true, chimneyX: -1.25, over: 0.55,
      storybook: true },
    { wall: '#DCE3C8', roof: '#3E6B7E', roofDark: '#33586A',
      door: '#C98A1B', trim: '#5D4030', porch: true,
      dormer: true, shutters: true, chimneyX: 1.15, over: 0.55,
      storybook: true }
  ]
};

export function makeHouse(dir) {
  const g = new THREE.Group();
  const index = S.houses.length;
  const styles = HOUSE_STYLES[HOUSE_VARIANT];
  const st = styles[index % styles.length];
  const wallMat = houseMat(st.wall);
  const trimMat = houseMat(st.trim);
  const roofMat = houseMat(st.roof, { flatShading: true });
  const roofDarkMat = houseMat(st.roofDark, { flatShading: true });
  const stoneMat = houseMat('#8A8178', { flatShading: true });
  const stoneDarkMat = houseMat('#756B60', { flatShading: true });
  const creamMat = houseMat('#F7F0DF');
  // Base geometry, 28 Dec 2026. Footprint 4.13 by 3.35,
  // eaves 2.20, ridge 3.10, door 1.55 by 0.58. One house
  // definition: the interior stage builds inside this same
  // footprint, door in this same wall. Inside matches outside.
  const W = HOUSE_BASE.houseWidth, D = HOUSE_BASE.houseDepth;
  const EAVES = HOUSE_BASE.eavesHeight, RIDGE = HOUSE_BASE.ridgeHeight;
  // Stone plinth the walls sit on, with a stepped top edge
  // and individual stones along the front so it reads built,
  // not extruded.
  addBox(g, W + 0.26, 0.20, D + 0.26, stoneDarkMat, 0, 0.10, 0,
    0, 0, 0, 'foundation');
  addBox(g, W + 0.10, 0.10, D + 0.10, stoneMat, 0, 0.23, 0);
  for (let i = 0; i < 6; i++) {
    addBox(g, 0.58, 0.15, 0.06,
      i % 2 ? stoneMat : stoneDarkMat,
      -W / 2 + 0.42 + i * 0.68, 0.10, D / 2 + 0.14);
  }
  // Stepped stone foundation skirt. Unit-height layers,
  // widening as they step down. seatPlaced stretches them
  // to the lowest sampled ground under the footprint, so a
  // house on a slope sits on stone, not on air. The layers
  // start buried at build time and are sized on first seat.
  const foundationLayers = [];
  [[0.38, stoneDarkMat], [0.30, stoneMat],
   [0.22, stoneDarkMat], [0.14, stoneMat]].forEach(([grow, mat]) => {
    const layer = new THREE.Mesh(boxGeo(W + grow, 1, D + grow), mat);
    layer.position.y = -0.5;
    layer.castShadow = true; layer.receiveShadow = true;
    layer.name = 'foundationSkirt';
    g.add(layer);
    foundationLayers.push(layer);
  });
  const walls = addBox(g, W, EAVES - 0.24, D, wallMat,
    0, 0.24 + (EAVES - 0.24) / 2, 0, 0, 0, 0, 'walls');
  walls.userData.fadePart = 'wall';
  // Corner boards, skirting and the wall plate under the
  // eaves. Plain box walls were half of why houses read as
  // blocks with stickers on.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(g, 0.16, EAVES - 0.24, 0.16, trimMat,
      sx * (W / 2 - 0.02), 0.24 + (EAVES - 0.24) / 2,
      sz * (D / 2 - 0.02));
  }
  addBox(g, W + 0.06, 0.14, D + 0.06, trimMat, 0, 0.32, 0);
  addBox(g, W + 0.08, 0.15, 0.12, trimMat, 0, EAVES - 0.06, D / 2);
  addBox(g, W + 0.08, 0.15, 0.12, trimMat, 0, EAVES - 0.06, -D / 2);
  // Siding lines front and back, shallow enough to catch
  // light without turning into stripes.
  const sidingMat = houseMat(st.wall, { roughness: 1 });
  for (const y of [0.72, 1.08, 1.44, 1.80]) {
    addBox(g, W - 0.20, 0.035, 0.03, sidingMat, 0, y, D / 2 + 0.012);
  }
  // Gable ends fill wall to ridge at both x ends. The old
  // roof was three stacked pyramid tiers, which read as
  // layered plates from every angle.
  for (const sx of [-1, 1]) {
    const gable = new THREE.Mesh(
      gableGeo(D - 0.04, EAVES - 0.02, RIDGE - 0.04, 0.14), wallMat);
    gable.position.x = sx * (W / 2 - 0.07);
    gable.castShadow = true; gable.receiveShadow = true;
    gable.name = 'gable';
    g.add(gable);
  }
  // Pitched roof: two thick slabs, ridge roll, tile rows,
  // fascia and bargeboards. Storybook splits each slab in
  // two so the eave flares.
  const over = st.over;
  const roofW = W + 0.52;
  function roofSlab(side, z0, y0, z1, y1, thick) {
    const dz = z1 - z0, dy = y1 - y0;
    const len = Math.hypot(dz, dy) + 0.10;
    const ang = Math.atan2(-dy, dz) * side;
    const slab = addBox(g, roofW, thick, len, roofMat,
      0, (y0 + y1) / 2, side * (z0 + z1) / 2,
      side > 0 ? Math.atan2(y0 - y1, dz) : -Math.atan2(y0 - y1, dz),
      0, 0, 'roofSlab');
    slab.userData.fadePart = 'roof';
    return { ang: Math.atan2(y0 - y1, dz), len };
  }
  for (const side of [1, -1]) {
    if (st.storybook) {
      roofSlab(side, 0, RIDGE - 0.02, D * 0.30, EAVES + 0.34, 0.16);
      roofSlab(side, D * 0.28, EAVES + 0.38, D / 2 + over,
        EAVES - 0.24, 0.15);
    } else {
      roofSlab(side, 0, RIDGE - 0.02, D / 2 + over, EAVES - 0.10, 0.15);
    }
    // Tile rows following the slope.
    const rows = st.storybook ? [0.30, 0.55, 0.80] : [0.28, 0.52, 0.76];
    for (const t of rows) {
      const z = (D / 2 + over) * t;
      const y = (RIDGE - 0.02) +
        ((EAVES - (st.storybook ? 0.24 : 0.10)) - RIDGE + 0.02) * t;
      const slopeAng = Math.atan2(
        RIDGE - EAVES + (st.storybook ? 0.22 : 0.08), D / 2 + over);
      const row = addBox(g, roofW - 0.04, 0.045, 0.20,
        roofDarkMat, 0, y + 0.075, side * z,
        side > 0 ? slopeAng : -slopeAng, 0, 0, 'tileRow');
      row.userData.fadePart = 'roof';
    }
    // Fascia along the eave edge.
    const eaveY = EAVES - (st.storybook ? 0.28 : 0.14);
    addBox(g, roofW, 0.16, 0.07, trimMat,
      0, eaveY, side * (D / 2 + over + 0.02), 0, 0, 0, 'fascia');
    if (st.storybook) {
      for (let i = 0; i < 9; i++) {
        const scallop = new THREE.Mesh(
          new THREE.SphereGeometry(0.085, 8, 6), trimMat);
        scallop.position.set(-roofW / 2 + 0.35 + i * 0.53,
          eaveY - 0.10, side * (D / 2 + over + 0.02));
        scallop.castShadow = true;
        g.add(scallop);
      }
    }
    // Bargeboards up both gable edges.
    const bAng = Math.atan2(RIDGE - EAVES + 0.08, D / 2 + over);
    const bLen = Math.hypot(D / 2 + over, RIDGE - EAVES + 0.08);
    for (const sx of [-1, 1]) {
      addBox(g, 0.08, 0.20, bLen, trimMat,
        sx * (roofW / 2 - 0.02),
        (RIDGE + EAVES) / 2 - 0.10, side * (D / 4 + over / 2),
        side > 0 ? bAng : -bAng, 0, 0, 'bargeboard');
    }
  }
  const ridgeRoll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.115, 0.115, roofW, 10), roofDarkMat);
  ridgeRoll.rotation.z = Math.PI / 2;
  ridgeRoll.position.y = RIDGE - 0.01;
  ridgeRoll.castShadow = true;
  ridgeRoll.name = 'ridge';
  ridgeRoll.userData.fadePart = 'roof';
  g.add(ridgeRoll);
  // Windows recessed into the wall: dark reveal, frame set
  // proud, glass behind it, mullions, sill. One emissive
  // material per house so planet.js lights them at night.
  const windowMat = new THREE.MeshStandardMaterial({
    color: '#3A3630', emissive: '#FFC46B', emissiveIntensity: 0 });
  const revealMat = houseMat('#2E2A24');
  function windowUnit(x, y, z, rotY, w = 0.78, h = 0.92) {
    const u = new THREE.Group();
    const reveal = new THREE.Mesh(boxGeo(w + 0.14, h + 0.14, 0.10),
      revealMat);
    reveal.position.z = -0.02;
    const frame = new THREE.Mesh(boxGeo(w + 0.10, h + 0.10, 0.07),
      creamMat);
    frame.position.z = 0.045;
    const glass = new THREE.Mesh(boxGeo(w - 0.08, h - 0.08, 0.05),
      windowMat);
    glass.position.z = 0.055;
    glass.name = 'windowGlass';
    const mullV = new THREE.Mesh(boxGeo(0.055, h - 0.08, 0.06), creamMat);
    mullV.position.z = 0.085;
    const mullH = new THREE.Mesh(boxGeo(w - 0.08, 0.055, 0.06), creamMat);
    mullH.position.z = 0.085;
    const sill = new THREE.Mesh(boxGeo(w + 0.28, 0.09, 0.20), stoneMat);
    sill.position.set(0, -h / 2 - 0.10, 0.06);
    const head = new THREE.Mesh(boxGeo(w + 0.24, 0.10, 0.14), trimMat);
    head.position.set(0, h / 2 + 0.11, 0.04);
    u.add(reveal, frame, glass, mullV, mullH, sill, head);
    if (st.shutters) {
      for (const sx of [-1, 1]) {
        const shutter = new THREE.Mesh(
          boxGeo(0.30, h + 0.02, 0.05), houseMat(st.door));
        shutter.position.set(sx * (w / 2 + 0.24), 0, 0.03);
        shutter.castShadow = true;
        u.add(shutter);
      }
    }
    u.traverse(o => { o.castShadow = true; o.receiveShadow = true; });
    u.position.set(x, y, z); u.rotation.y = rotY;
    g.add(u);
    return u;
  }
  windowUnit(1.08, 1.42, D / 2 + 0.01, 0);
  windowUnit(-0.15, 1.42, -D / 2 - 0.01, Math.PI);
  windowUnit(W / 2 + 0.01, 1.42, -0.25, Math.PI / 2, 0.68, 0.82);
  windowUnit(-W / 2 - 0.01, 1.42, 0.35, -Math.PI / 2, 0.68, 0.82);
  // Round gable window on the east end.
  const gableRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.21, 0.055, 8, 18), creamMat);
  gableRing.position.set(W / 2 + 0.03, 2.58, 0);
  gableRing.rotation.y = Math.PI / 2;
  const gableGlass = new THREE.Mesh(
    new THREE.CircleGeometry(0.20, 18), windowMat);
  gableGlass.position.set(W / 2 + 0.025, 2.58, 0);
  gableGlass.rotation.y = Math.PI / 2;
  gableGlass.name = 'windowGlass';
  g.add(gableRing, gableGlass);
  // Flower box under the front window.
  addBox(g, 0.95, 0.22, 0.26, trimMat, 1.08, 0.82, D / 2 + 0.16);
  for (let i = 0; i < 3; i++) {
    const bloom = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.11, 0),
      houseMat(i % 2 ? '#C98A1B' : '#A63A2A', { flatShading: true }));
    bloom.position.set(0.82 + i * 0.26, 0.99, D / 2 + 0.16);
    bloom.castShadow = true;
    g.add(bloom);
  }
  // Door he could walk through: 1.55 tall, 0.58 wide, in
  // the front wall left of the window. Planked, recessed,
  // with frame, hinges, knob and stone step.
  const doorX = -1.05;
  const dims = houseDims();
  // Door assembly in its own group, origin at the door foot,
  // counter-scaled against the house scale so the door stays
  // at least 1.40 by 0.50 while the building shrinks round it.
  const doorGroup = new THREE.Group();
  doorGroup.position.set(doorX, 0.24, D / 2);
  doorGroup.scale.set(
    dims.doorWidth / (HOUSE_BASE.doorWidth * dims.scale),
    dims.doorHeight / (HOUSE_BASE.doorHeight * dims.scaleY), 1);
  doorGroup.name = 'doorGroup';
  g.add(doorGroup);
  addBox(doorGroup, 0.78, 1.74, 0.10, revealMat, 0, 0.81, 0.005);
  addBox(doorGroup, 0.74, 1.70, 0.08, creamMat, 0, 0.81, 0.04);
  const door = addBox(doorGroup, HOUSE_BASE.doorWidth, HOUSE_BASE.doorHeight, 0.09,
    houseMat(st.door), 0, HOUSE_BASE.doorHeight / 2, 0.055, 0, 0, 0, 'door');
  door.userData.dims = [dims.doorWidth, dims.doorHeight];
  for (const px of [-0.15, 0.15]) {
    addBox(doorGroup, 0.035, HOUSE_BASE.doorHeight - 0.12, 0.025, trimMat,
      px, HOUSE_BASE.doorHeight / 2, 0.11);
  }
  addBox(doorGroup, HOUSE_BASE.doorWidth - 0.06, 0.09, 0.03, trimMat,
    0, 1.28, 0.11);
  addBox(doorGroup, HOUSE_BASE.doorWidth - 0.06, 0.09, 0.03, trimMat,
    0, 0.28, 0.11);
  addBox(doorGroup, 0.98, 0.13, 0.20, stoneMat, 0, 1.70, 0.06);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 10, 8),
    houseMat('#C98A1B', { roughness: 0.45 }));
  knob.position.set(0.20, 0.74, 0.14);
  knob.castShadow = true;
  doorGroup.add(knob);
  addBox(g, 1.05, 0.15, 0.62, stoneMat, doorX, 0.075, D / 2 + 0.38,
    0, 0, 0, 'doorStep');
  addBox(g, 0.85, 0.11, 0.42, stoneDarkMat, doorX, 0.20, D / 2 + 0.30);
  // Porch: two posts clear of the door swing, small pitched
  // canopy with its own fascia. Shallow, so the footprint
  // and collider stay the frozen rectangle.
  if (st.porch) {
    const doorTop = 0.24 * dims.scaleY + dims.doorHeight;
    const postH = Math.max(st.storybook ? 1.95 : 1.82,
      (doorTop + 0.20) / dims.scaleY - 0.16);
    for (const sx of [-1, 1]) {
      addBox(g, 0.13, postH, 0.13, trimMat,
        doorX + sx * 0.62, postH / 2, D / 2 + 0.58, 0, 0, 0, 'porchPost');
      addBox(g, 0.20, 0.14, 0.20, stoneMat,
        doorX + sx * 0.62, 0.07, D / 2 + 0.58);
    }
    const canopyY = postH + 0.16;
    for (const side of [1, -1]) {
      addBox(g, 1.62, 0.09, 0.52, roofMat,
        doorX, canopyY, D / 2 + 0.34 + side * 0.20,
        side > 0 ? 0.42 : -0.42, 0, 0, 'porchRoof');
    }
    addBox(g, 1.66, 0.10, 0.08, trimMat,
      doorX, canopyY - 0.13, D / 2 + 0.66);
    // Lantern by the door, lit with the windows at night.
    addBox(g, 0.05, 0.22, 0.05, trimMat, doorX + 0.52, 1.72, D / 2 + 0.10);
    const lantern = new THREE.Mesh(boxGeo(0.15, 0.19, 0.15), windowMat);
    lantern.position.set(doorX + 0.52, 1.55, D / 2 + 0.13);
    lantern.name = 'windowGlass';
    g.add(lantern);
    addBox(g, 0.21, 0.05, 0.21, trimMat, doorX + 0.52, 1.67, D / 2 + 0.13);
  }
  // Dormer on the front slope: cheeks, window, own cap.
  if (st.dormer) {
    const dx = 1.08, dz = D / 2 - 0.42;
    addBox(g, 0.78, 0.72, 0.72, wallMat, dx, 2.52, dz, 0, 0, 0, 'dormer');
    addBox(g, 0.86, 0.80, 0.08, creamMat, dx, 2.54, dz + 0.37);
    const dGlass = addBox(g, 0.52, 0.56, 0.06, windowMat,
      dx, 2.54, dz + 0.42, 0, 0, 0, 'windowGlass');
    dGlass.castShadow = false;
    addBox(g, 0.05, 0.56, 0.04, creamMat, dx, 2.54, dz + 0.46);
    for (const side of [1, -1]) {
      addBox(g, 0.58, 0.08, 0.95, roofMat,
        dx + side * 0.24, 3.02, dz + 0.05, 0, 0, side * -0.62,
        'dormerRoof');
    }
    addBox(g, 0.98, 0.09, 0.10, trimMat, dx, 2.86, dz + 0.48);
  }
  // Chimney through the slope with flashing, brick bands,
  // cap slab and pot. Smoke starts above the pot.
  const cx = st.chimneyX, cz = -0.52;
  const stackH = st.storybook ? 1.55 : 1.30;
  addBox(g, 0.62, 0.16, 0.62, stoneDarkMat, cx, 2.62, cz);
  const stack = addBox(g, 0.52, stackH, 0.52,
    houseMat('#9A5A44', { flatShading: true }),
    cx, 2.45 + stackH / 2, cz, 0, 0, 0, 'chimney');
  stack.userData.fadePart = 'roof';
  for (const by of [2.95, 3.25]) {
    addBox(g, 0.58, 0.09, 0.58, houseMat('#7E4634'), cx, by, cz);
  }
  const capY = 2.45 + stackH;
  addBox(g, 0.68, 0.12, 0.68, stoneMat, cx, capY + 0.06, cz);
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.15, 0.19, 0.36, 10),
    houseMat('#A63A2A', { flatShading: true }));
  pot.position.set(cx, capY + 0.30, cz);
  pot.castShadow = true;
  pot.name = 'chimneyPot';
  g.add(pot);
  const smoke = [];
  const smokeMat = new THREE.MeshStandardMaterial({
    color: '#FBF7EE', transparent: true, opacity: 0.35, roughness: 1 });
  smokeMat.userData = { noFade: true };
  const smokeOrigin = { x: cx, y: capY + 0.55, z: cz };
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.30, 0), smokeMat);
    puff.position.set(cx, smokeOrigin.y, cz);
    puff.userData.phase = i / 4;
    g.add(puff); smoke.push(puff);
  }
  // Pick the flattest, driest rotation round the base spin,
  // so houses stop spawning across a slope or a shoreline
  // with one corner hanging over the drop.
  const baseSpin = S.rand() * Math.PI * 2;
  let spin = baseSpin, bestGround = null;
  for (let i = 0; i < 16; i++) {
    const cand = baseSpin + (i / 16) * Math.PI * 2;
    const ground = houseGrounding(dir, cand, dims);
    if (!bestGround || ground.score < bestGround.score) {
      spin = cand; bestGround = ground;
    }
  }
  g.scale.set(dims.scale, dims.scaleY, dims.scale);
  g.userData = { dir, lift: -0.03, spin, style: HOUSE_VARIANT, index,
    houseScale: dims.scale, dims, houseGround: true,
    foundationLayers, grounding: bestGround };
  const house = { windowMat, smoke, smokeOrigin, dir, group: g, fade: 1, index, spin, dims };
  S.houses.push(house);
  // Houses block movement. Footprint collision, not a big
  // circle: core half extents plus traveller radius, turned by
  // the same spin the model gets in seatPlaced. The solver
  // rounds the corners by the player radius. halfW/halfD keep
  // the expanded extents, radius the broad-phase angle.
  // Height is the ridge: a jump never clears it, so he cannot
  // land on the roof or inside the walls.
  S.colliders.push({
    dir: dir.clone(), kind: 'house', spin,
    coreHalfW: dims.width / 2, coreHalfD: dims.depth / 2,
    playerRadius: 0.22,
    halfW: dims.width / 2 + 0.22, halfD: dims.depth / 2 + 0.22,
    radius: Math.hypot(dims.width / 2 + 0.22,
      dims.depth / 2 + 0.22) / R,
    height: dims.ridge
  });
  // House tangent basis, used by scatter clearing to test
  // the footprint plus door approach in the house frame.
  const qBasis = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  house.basisX = new THREE.Vector3(
    Math.cos(spin), 0, -Math.sin(spin)).applyQuaternion(qBasis);
  house.basisZ = new THREE.Vector3(
    Math.sin(spin), 0, Math.cos(spin)).applyQuaternion(qBasis);
  settlementOccluder({
    dir: dir.clone(), lift: 1.45 * dims.scaleY,
    radius: 2.55 * dims.scale,
    group: g, kind: 'house', house
  });
  S.placed.push(g);
  return g;
}

// Dirt path, fence and S.lamps between two S.houses. The path is a row
// of flat discs following the great circle; the fence runs offset
// to one side and registers a collision segment.
export function buildPath(a, b) {
  const dist = a.angleTo(b);
  const steps = Math.max(6, Math.floor(dist / angleForUnits(0.7)));
  const pathMat = new THREE.MeshStandardMaterial({ color: '#C9B08A', roughness: 1 });
  const fenceMat = new THREE.MeshStandardMaterial({ color: COL.trunk, roughness: 1 });
  let fenceStart = null;
  let fenceGroup = null;
  let lastPost = null;
  // Close a fence stretch at its last real post. The old code
  // ran the final segment to the house centre at b, an
  // invisible fence across the garden into the wall, which
  // with the house box made a corner he could wedge in.
  // Height 0.54: rails top out near 0.48, a jump peaks near
  // 0.77, so a jump clears it and walking does not.
  // Posts land every second step, about 0.15 rad apart. A gap
  // is a missing post, so the threshold scales with spacing:
  // the old fixed 0.15 sat under the real spacing, rails
  // almost never drew, and every post looked like a gap.
  const postSpacing = 2 * dist / steps;
  const gapAngle = postSpacing * 1.8;
  const closeFence = endDir => {
    if (fenceStart && endDir && fenceStart.angleTo(endDir) > 0.01) {
      // Subdivide: a 4.4 unit great-circle segment bows away
      // from the rail line, which follows the offset path.
      const chunks = Math.max(1,
        Math.ceil(fenceStart.angleTo(endDir) / angleForUnits(1.5)));
      for (let k = 0; k < chunks; k++) {
        S.fenceSegs.push({
          a: slerpDir(fenceStart, endDir, k / chunks),
          b: slerpDir(fenceStart, endDir, (k + 1) / chunks),
          radiusUnits: 0.24, height: 0.54
        });
      }
      const occChunks = Math.max(1,
        Math.ceil(fenceStart.angleTo(endDir) / angleForUnits(0.9)));
      for (let k = 0; k < occChunks; k++) {
        settlementOccluder({
          dir: slerpDir(fenceStart, endDir, (k + 0.5) / occChunks),
          lift: 0.32, radius: 0.50, group: fenceGroup, kind: 'fence'
        });
      }
    }
    fenceStart = null;
    fenceGroup = null;
  };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const dir = slerpDir(a, b, t);
    if (heightAt(dir) < SEA + 0.04) {
      closeFence(lastPost && lastPost.dir);
      lastPost = null;
      continue;
    }
    // Keep path, fence and lamps clear of the house
    // footprints at both ends, and seat every piece on its
    // own ground point so nothing floats on a slope.
    const nearHouse = dir.angleTo(a) < angleForUnits(2.0) ||
      dir.angleTo(b) < angleForUnits(2.0);
    // Fences and lamps also keep out of every door approach,
    // not just the footprint circle: a fence across the run
    // in from the door blocks entry as surely as a tree.
    const blocksDoor = d => S.houses.some(h =>
      inHouseClearZone(h, d, 0.10));
    if (!nearHouse) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.44, 10), pathMat);
      disc.position.copy(groundPoint(dir, 0.018));
      alignToNormal(disc, dir); disc.rotateX(-Math.PI / 2);
      S.world.add(disc);
    }
    // Fence offset to the left of travel, in stretches.
    const travel = slerpDir(a, b, Math.min(1, t + 0.02)).sub(dir).normalize();
    const side = dir.clone().cross(travel).normalize();
    const fenceDir = dir.clone()
      .addScaledVector(side, angleForUnits(0.75)).normalize();
    if (!nearHouse && !blocksDoor(fenceDir) && i % 2 === 0 &&
        heightAt(fenceDir) > SEA + 0.04) {
      if (!fenceGroup) {
        fenceGroup = new THREE.Group();
        S.world.add(fenceGroup);
        (S.fenceGroups || (S.fenceGroups = [])).push(fenceGroup);
      }
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.58, 0.09), fenceMat);
      post.position.copy(groundPoint(fenceDir, 0.29));
      alignToNormal(post, fenceDir); post.castShadow = true;
      fenceGroup.add(post);
      const capTop = new THREE.Mesh(
        new THREE.ConeGeometry(0.10, 0.12, 4), fenceMat);
      capTop.position.copy(groundPoint(fenceDir, 0.64));
      alignToNormal(capTop, fenceDir); capTop.rotateY(Math.PI / 4);
      capTop.castShadow = true;
      fenceGroup.add(capTop);
      // Two rails to the previous post, following the ground.
      if (lastPost && lastPost.dir.angleTo(fenceDir) < gapAngle) {
        for (const lift of [0.44, 0.24]) {
          const a = groundPoint(lastPost.dir, lift);
          const b = groundPoint(fenceDir, lift);
          const len = a.distanceTo(b);
          const rail = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 0.07, len), fenceMat);
          rail.position.copy(a).lerp(b, 0.5);
          alignToNormal(rail, fenceDir);
          rail.lookAt(b); rail.rotateX(Math.PI / 2);
          rail.castShadow = true;
          fenceGroup.add(rail);
        }
      }
      // A gap since the last post ends the stretch there;
      // no invisible segment spans water or missing posts.
      if (lastPost && lastPost.dir.angleTo(fenceDir) >= gapAngle) {
        closeFence(lastPost.dir);
      }
      lastPost = { dir: fenceDir.clone() };
      if (!fenceStart) fenceStart = fenceDir.clone();
      if (i % 6 === 0 && i > 0) {
        closeFence(fenceDir);
        fenceStart = fenceDir.clone();
      }
    } else if (i % 2 === 0) {
      // Fence line is in the water or inside a house
      // footprint here: stretch ends.
      closeFence(lastPost && lastPost.dir);
      lastPost = null;
    }
    if (i % 9 === 4) {
      const lampDir = dir.clone()
          .addScaledVector(side, -angleForUnits(0.7)).normalize();
      if (!nearHouse && !blocksDoor(lampDir) &&
          heightAt(lampDir) > SEA + 0.04) {
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.62, 6), fenceMat);
        pole.position.y = 0.31; pole.castShadow = true;
        const lampBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.11, 0.08, 8), fenceMat);
        lampBase.position.y = 0.04;
        const bulbMat = new THREE.MeshStandardMaterial({
          color: '#E8D9B0', emissive: '#FFC46B', emissiveIntensity: 0 });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), bulbMat);
        bulb.position.y = 0.70;
        const haloMat = new THREE.MeshBasicMaterial({
          color: '#FFC46B', transparent: true, opacity: 0,
          depthWrite: false });
        haloMat.userData = { noFade: true };
        const halo = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 10), haloMat);
        halo.position.y = 0.70;
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.13, 8), fenceMat);
        cap.position.y = 0.85; cap.castShadow = true;
        const tray = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.09, 0.035, 8), fenceMat);
        tray.position.y = 0.58;
        g.add(pole, lampBase, bulb, halo, cap, tray);
        // Cage bars round the bulb.
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2 + 0.4;
          const barMesh = new THREE.Mesh(
            new THREE.CylinderGeometry(0.008, 0.008, 0.22, 5), fenceMat);
          barMesh.position.set(Math.cos(a) * 0.105, 0.70, Math.sin(a) * 0.105);
          g.add(barMesh);
        }
        // Lamp 1.68 tall, 1.30 traveller heights.
        g.scale.setScalar(SCALE.lampHeight / 0.915);
        g.userData = { dir: lampDir, lift: 0, spin: 0 };
        S.placed.push(g); S.world.add(g);
        S.lamps.push({ bulbMat, haloMat, dir: lampDir });
        // Pole and base block; radius includes the player.
        // Taller than a jump, so no hopping through the bulb.
        S.colliders.push({
          dir: lampDir.clone(), kind: 'lamp',
          radiusUnits: 0.32, height: SCALE.lampHeight
        });
        settlementOccluder({
          dir: lampDir.clone(), lift: 0.90, radius: 0.42,
          group: g, kind: 'lamp'
        });
      }
    }
  }
  closeFence(lastPost && lastPost.dir);
}

export function buildSettlement() {
// Houses cluster into a small village so paths make sense.
// Site every house on ground the whole footprint can sit
// on, not just a flat centre: dry corners, small height
// range across the rectangle. Best candidate wins if no
// clean site turns up, and the foundation skirt covers the
// rest either way.
const dims = houseDims();
function siteScore(dir) {
  let best = Infinity;
  for (let i = 0; i < 8; i++) {
    best = Math.min(best,
      houseGrounding(dir, (i / 8) * Math.PI * 2, dims).score);
  }
  return best;
}
let village = null, villageScore = Infinity;
for (let i = 0; i < 220; i++) {
  const cand = randomDir();
  const h = heightAt(cand);
  if (!(h > 0.22 && h < 0.55 && slopeAt(cand) < 0.35)) continue;
  const score = siteScore(cand);
  if (score < villageScore) { villageScore = score; village = cand; }
  if (score < 0.55) break;
}
if (!village) village = findLand(0.22, 0.55, 0.32);
const houseDirs = [village];
for (let i = 0; i < 2; i++) {
  let dir = null, bestScore = Infinity, guard2 = 0;
  while (guard2++ < 900) {
    const cand = village.clone()
      .addScaledVector(randomTangent(village),
        angleForUnits(4.5 + S.rand() * 5.5)).normalize();
    const h = heightAt(cand);
    if (!(h > 0.18 && h < 0.62 && slopeAt(cand) < 0.40 &&
        houseDirs.every(d =>
          d.angleTo(cand) > angleForUnits(4.6)))) continue;
    const score = siteScore(cand);
    if (score < bestScore) { bestScore = score; dir = cand; }
    if (score < 0.55) break;
  }
  houseDirs.push(dir || village);
}
for (const dir of houseDirs) S.world.add(makeHouse(dir));
buildPath(houseDirs[0], houseDirs[1]);
buildPath(houseDirs[1], houseDirs[2]);
buildPath(houseDirs[2], houseDirs[0]);

// Five standing S.stones, spread out by rejecting near neighbours.
const stoneDirs = [];
let guard = 0;
while (stoneDirs.length < 4 && guard++ < 2000) {
  const dir = findLand(0.15, 0.9, 0.7, 60);
  if (stoneDirs.every(d => d.angleTo(dir) > angleForUnits(13)) &&
      houseDirs.every(d => d.angleTo(dir) > angleForUnits(7))) {
    stoneDirs.push(dir);
  }
}
// Fifth stone sits on a rock-stack islet out at sea. You sail to it.
let isletDir = null;
for (let i = 0; i < 3000 && !isletDir; i++) {
  const dir = randomDir();
  if (heightAt(dir) < -0.55) isletDir = dir;
}
if (!isletDir) isletDir = findLand(0.15, 0.9, 0.7, 60);
stoneDirs.push(isletDir);
const islet = new THREE.Group();
const rockMat = new THREE.MeshStandardMaterial({
  color: COL.stone, flatShading: true, roughness: 1 });
[[0.75, -0.25], [0.52, 0.12], [0.34, 0.42]].forEach(([r, y]) => {
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), rockMat);
  rock.position.y = y; rock.castShadow = true; islet.add(rock);
});
islet.scale.setScalar(1.2);
  islet.userData = { dir: isletDir, lift: -heightAt(isletDir) - 0.55, spin: 0 };
S.placed.push(islet); S.world.add(islet);
// Kind matters: the boat collides with the islet, not houses.
// No player collider: he steps ashore and stands on the rocks
// to take the stone, and boarding suppression keys off being
// near this dir. Blocking him would push him back in the sea.
S.colliders.push({ dir: isletDir.clone(),
  radius: angleForUnits(0.65), kind: 'islet' });
settlementOccluder({
  dir: isletDir.clone(), lift: 0.45, radius: 1.05,
  group: islet, kind: 'islet'
});
// Message S.bottle drifting near the islet.
S.bottle = new THREE.Group();
const glass = new THREE.Mesh(
  new THREE.CylinderGeometry(0.09, 0.09, 0.42, 8),
  new THREE.MeshStandardMaterial({ color: '#3E7A5E', roughness: 0.3 }));
glass.rotation.z = Math.PI / 2.4;
const note = new THREE.Mesh(
  new THREE.CylinderGeometry(0.05, 0.05, 0.25, 6),
  new THREE.MeshStandardMaterial({ color: '#F3EFE6', roughness: 1 }));
note.rotation.z = Math.PI / 2.4;
S.bottle.add(glass, note);
S.bottle.userData = {
  dir: isletDir.clone().addScaledVector(randomTangent(isletDir),
    angleForUnits(1.6)).normalize(),
  taken: false, phase: S.rand() * 9
};
S.world.add(S.bottle);
stoneDirs.forEach((dir, stoneIndex) => {
  const g = new THREE.Group();
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.38, 0.18, 7),
    new THREE.MeshStandardMaterial({ color: COL.stone, flatShading: true, roughness: 1 }));
  plinth.position.y = 0.09; plinth.castShadow = true;
  const gem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.26, 0),
    new THREE.MeshStandardMaterial({
      color: '#E8B54D', emissive: '#C98A1B', emissiveIntensity: 0.55,
      flatShading: true, roughness: 0.4 }));
  gem.position.y = 0.62; gem.castShadow = true;
  g.add(plinth, gem);
  const lift = stoneIndex === 4 ? -heightAt(dir) - 0.02 : 0;
  g.scale.setScalar(1.55);
  g.userData = { dir, lift, spin: S.rand() * Math.PI * 2 };
    S.placed.push(g);
    S.stones.push({ group: g, gem, dir, taken: false, islet: stoneIndex === 4 });
  S.world.add(g);
  // Plinth blocks, but stays inside the 0.075 rad pickup
  // radius with room to spare, or the stone could never be
  // collected. The islet stone gets no collider, see above.
  // Height 0.50: a jump can hop the plinth.
  if (stoneIndex !== 4) {
    S.colliders.push({
      dir: dir.clone(), kind: 'stone',
      radiusUnits: 0.60, height: 0.50
    });
  }
  settlementOccluder({
    dir: dir.clone(), lift: 0.75, radius: 0.62,
    group: g, kind: 'stone'
  });
});

}
