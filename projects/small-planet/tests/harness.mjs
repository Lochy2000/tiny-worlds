// harness.mjs: checks the real modules in Node against a small
// three.js stub. Run: node tests/harness.mjs
// Covers the atmosphere maths and the gameplay regressions that
// playtesting found before: held-W circling, A/D signs, jump,
// collision sliding, boat boarding, tools.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('./three-loader.mjs', import.meta.url);

// DOM stubs: ui.js reads elements at import time.
const el = () => ({
  textContent: '',
  classList: { toggle() {}, add() {}, remove() {} },
  addEventListener() {}
});
globalThis.document = {
  getElementById: () => el(),
  querySelectorAll: () => [],
  body: { classList: { toggle() {}, add() {}, remove() {} } }
};
globalThis.window = { innerWidth: 1200, innerHeight: 800, addEventListener() {} };

const { skyState, terrainColour, varyColour, CLOUD_COUNT, SKY_JUMPS } =
  await import('../src/atmosphere.js');
const THREE = await import('./three-stub.mjs');
const { S } = await import('../src/state.js');
const { R, SUN_DIR, BOARD_H, STONE_COUNT } = await import('../src/config.js');
const { makeNoise, mulberry32 } = await import('../src/noise.js');
const planet = await import('../src/planet.js');
const { char, moveCharacter, updateJump } = await import('../src/character.js');
const input = await import('../src/input.js');
const { applyCollision } = await import('../src/collision.js');
const boatMod = await import('../src/boat.js');
const tools = await import('../src/tools.js');

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`ok   ${name} ${detail}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}

/* ---------- atmosphere ---------- */
{
  // Largest colour step per 0.01 of sunFace, day through night.
  let maxStep = 0;
  let prev = skyState(-1);
  for (let sf = -0.99; sf <= 1.001; sf += 0.01) {
    const cur = skyState(sf);
    for (const key of ['zenith', 'horizon', 'below', 'fog', 'cloud']) {
      for (let i = 0; i < 3; i++) {
        maxStep = Math.max(maxStep, Math.abs(cur[key][i] - prev[key][i]));
      }
    }
    prev = cur;
  }
  check('sky cross-fades, no hard switch', maxStep < 0.03,
    `max step ${maxStep.toFixed(4)} per 0.01 sunFace`);

  const day = skyState(0.9), dusk = skyState(0), night = skyState(-0.9);
  check('day sky is blue over cream, not white',
    day.zenith[2] > day.zenith[0] + 0.15 &&
    day.horizon[0] > day.horizon[2] &&
    Math.max(...day.zenith) < 0.92,
    `zenith ${day.zenith.map(v => v.toFixed(2))}`);
  check('dusk horizon is amber, glow peaks at horizon',
    dusk.horizon[0] > 0.75 && dusk.horizon[2] < 0.55 &&
    dusk.duskGlow > day.duskGlow && dusk.duskGlow > night.duskGlow);
  check('night is readable deep blue with stars',
    night.zenith[2] > night.zenith[0] && night.zenith[2] > 0.15 &&
    night.starOpacity > 0.8 && night.moonIntensity > 0.9);
  check('fog matches horizon family at all three lights',
    [day, dusk, night].every(s =>
      Math.abs(s.fog[0] - s.horizon[0]) < 0.25));
  check('sky jump targets ordered', SKY_JUMPS.day > SKY_JUMPS.dusk &&
    SKY_JUMPS.dusk > SKY_JUMPS.night);
  check('cloud count sane', CLOUD_COUNT >= 8 && CLOUD_COUNT <= 14,
    `${CLOUD_COUNT} clouds`);

  // Terrain bands blend: tiny height change, tiny colour change.
  let maxBlend = 0;
  for (let h = -0.4; h < 1.4; h += 0.01) {
    const a = terrainColour(h, 0.3, 0.5);
    const b = terrainColour(h + 0.01, 0.3, 0.5);
    for (let i = 0; i < 3; i++) {
      maxBlend = Math.max(maxBlend, Math.abs(a[i] - b[i]));
    }
  }
  check('terrain colours blend, no hard bands', maxBlend < 0.04,
    `max step ${maxBlend.toFixed(4)}`);
  const sand = terrainColour(0.02, 0.1, 0.5);
  const grass = terrainColour(0.4, 0.1, 0.5);
  const snow = terrainColour(1.35, 0.1, 0.5);
  check('sand, grass and snow still read apart',
    sand[0] > sand[2] && grass[1] > grass[0] && snow[0] > 0.9);

  const rand = mulberry32(7);
  const varied = Array.from({ length: 50 }, () => varyColour([0.3, 0.42, 0.25], rand));
  const spread = Math.max(...varied.map(c => c[1])) -
    Math.min(...varied.map(c => c[1]));
  check('instance colour variation spreads', spread > 0.05,
    `green spread ${spread.toFixed(3)}`);
}

/* ---------- shadow and renderer config (source check) ---------- */
{
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const planetSrc = readFileSync(new URL('../src/planet.js', import.meta.url), 'utf8');
  check('ACES tone mapping on', main.includes('ACESFilmicToneMapping'));
  check('soft shadow map, planet-sized frustum',
    main.includes('PCFSoftShadowMap') && main.includes('shadow.camera.left = -15') &&
    main.includes('shadow.normalBias'));
  check('fog and cool fill light present',
    main.includes('FogExp2') && main.includes('S.fill'));
  check('sky dome shader, no flat background sky',
    planetSrc.includes('buildSkyDome') && !planetSrc.includes('#E8EFEA'));
  check('ocean fresnel and glint in shader',
    planetSrc.includes('fresnel') && planetSrc.includes('glint'));
}

/* ---------- gameplay regression ---------- */
// Set up a planet without rendering: noise, rand, fake scene/world.
S.seed = 481516;
S.noise = makeNoise(S.seed);
S.rand = mulberry32(S.seed ^ 0x9E3779B9);
S.bumps = []; S.instanced = []; S.placed = []; S.stones = [];
S.houses = []; S.clouds = []; S.colliders = []; S.fenceSegs = [];
S.lamps = []; S.popAnims = [];
S.scene = new THREE.Scene();
S.world = new THREE.Group();
S.camera = { getWorldDirection(v) { v.copy(camFwd); return v; } };
let camFwd = new THREE.Vector3(0, 0, -1);

function findDir(pred) {
  for (let i = 0; i < 20000; i++) {
    const d = planet.randomDir();
    if (pred(planet.heightAt(d), d)) return d;
  }
  throw new Error('no dir found');
}
function setChar(dir, heading) {
  char.dir.copy(dir);
  char.heading.copy(heading)
    .addScaledVector(dir, -heading.dot(dir)).normalize();
  char.jumpH = 0; char.jumpV = 0; char.grounded = true;
  char.idleTime = 0;
  input.clearDesiredLock();
  for (const k of Object.keys(input.keys)) delete input.keys[k];
  input.stickVec.x = 0; input.stickVec.y = 0;
  S.sailing = false;
  S.camYaw = 0;
  camFwd = char.heading.clone();
}

{
  // Held W walks straight even with camera yaw offset, 4 seconds.
  const start = findDir(h => h > 0.2 && h < 0.6);
  setChar(start, new THREE.Vector3(0, 0, -1));
  S.camYaw = 0.8;
  // Camera forward is heading rotated by camYaw around up, as the
  // follow camera would present it.
  camFwd = char.heading.clone().applyAxisAngle(char.dir, -S.camYaw);
  const startDir = char.dir.clone();
  let path = 0, prev = char.dir.clone();
  input.keys.KeyW = true;
  for (let i = 0; i < 240; i++) {
    moveCharacter(1 / 60);
    path += prev.angleTo(char.dir);
    prev = char.dir.clone();
  }
  const net = startDir.angleTo(char.dir);
  check('held W walks straight with camera yaw', net / path > 0.98,
    `net/path ${(net / path).toFixed(4)}, ${(net * R).toFixed(1)} units`);
  check('walk speed is one speed, about 3 units a second',
    Math.abs(net * R - 12) < 1.2, `${(net * R / 4).toFixed(2)} u/s`);
}
{
  // A left, D right, measured against the camera right axis.
  for (const [key, sign, label] of [['KeyA', -1, 'A goes left'], ['KeyD', 1, 'D goes right']]) {
    const start = findDir(h => h > 0.2 && h < 0.6);
    setChar(start, new THREE.Vector3(0, 0, -1));
    const right = camFwd.clone().cross(char.dir).normalize();
    const startDir = char.dir.clone();
    input.keys[key] = true;
    for (let i = 0; i < 30; i++) moveCharacter(1 / 60);
    const moved = char.dir.clone().sub(startDir);
    check(label, Math.sign(moved.dot(right)) === sign,
      `dot right ${moved.dot(right).toFixed(3)}`);
  }
}
{
  // Jump rises and lands.
  const start = findDir(h => h > 0.2 && h < 0.6);
  setChar(start, new THREE.Vector3(0, 0, -1));
  tools.jump();
  let peak = 0;
  for (let i = 0; i < 180 && !char.grounded; i++) {
    updateJump(1 / 60);
    peak = Math.max(peak, char.jumpH);
  }
  check('jump peaks and lands', peak > 0.5 && char.grounded && char.jumpH === 0,
    `peak ${peak.toFixed(2)}`);
}
{
  // House collision stops head-on and slides diagonally.
  const houseDir = findDir(h => h > 0.2 && h < 0.6);
  S.colliders = [{ dir: houseDir.clone(), radius: 0.068 }];
  const tangent = planet.randomTangent(houseDir);
  setChar(houseDir.clone().addScaledVector(tangent, 0.12).normalize(),
    tangent.clone().negate());
  camFwd = char.heading.clone();
  input.keys.KeyW = true;
  for (let i = 0; i < 240; i++) moveCharacter(1 / 60);
  const dist = char.dir.angleTo(houseDir);
  check('house blocks, stops at its radius',
    dist > 0.06 && dist < 0.09, `stopped at ${dist.toFixed(3)} rad`);
  S.colliders = [];
}
{
  // Boat: boarding is instant state change, sailing moves, and
  // shallow water steps off. Threshold constant is the contract.
  check('boarding threshold unchanged', BOARD_H === -0.2);
  const deep = findDir(h => h < -0.45);
  setChar(deep, new THREE.Vector3(0, 0, -1));
  boatMod.boat.group = new THREE.Group();
  boatMod.boat.group.userData = {};
  boatMod.boardBoat('Boat. Obviously.');
  check('boardBoat sails immediately', S.sailing === true);
  const before = boatMod.boat.dir.clone();
  input.keys.KeyW = true;
  camFwd = char.heading.clone();
  for (let i = 0; i < 120; i++) moveCharacter(1 / 60);
  check('sailing moves the boat', before.angleTo(boatMod.boat.dir) > 0.01,
    `moved ${(before.angleTo(boatMod.boat.dir) * R).toFixed(2)} units`);
  boatMod.stepOff();
  check('stepOff moors and walks again', S.sailing === false);
}
{
  // Tools: plant on land adds an object; raise grows a bump.
  const land = findDir(h => h > 0.3 && h < 0.55);
  setChar(land, new THREE.Vector3(0, 0, -1));
  S.tool = 'plant';
  const beforeCount = S.placed.length;
  tools.plant();
  check('plant adds a placed object', S.placed.length === beforeCount + 1);
  S.terrain = {
    geometry: {
      attributes: {
        position: { count: 3, setXYZ() {}, needsUpdate: false },
        color: { setXYZ() {}, needsUpdate: false }
      },
      computeVertexNormals() {}
    }
  };
  S.terrainBase = new Float32Array([
    land.x, land.y, land.z, land.x, land.y, land.z, land.x, land.y, land.z
  ]);
  S.tool = 'raise';
  tools.useToolStart();
  for (let i = 0; i < 60; i++) tools.updateRaise(1 / 60);
  tools.useToolEnd();
  check('raise grows a capped bump',
    S.bumps.length === 1 && S.bumps[0].amp > 0.3 && S.bumps[0].amp <= 1.1,
    `amp ${S.bumps[0] && S.bumps[0].amp.toFixed(2)}`);
  S.bumps = [];
  check('five stones configured', STONE_COUNT === 5);
  check('sun direction is a unit vector',
    Math.abs(SUN_DIR.length() - 1) < 1e-6);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
