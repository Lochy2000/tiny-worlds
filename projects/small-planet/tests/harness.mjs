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
  textContent: '', hidden: false,
  classList: { toggle() {}, add() {}, remove() {} },
  addEventListener() {}, setAttribute() {}
});
globalThis.document = {
  getElementById: () => el(),
  querySelector: () => el(),
  querySelectorAll: () => [],
  body: { classList: { toggle() {}, add() {}, remove() {} } }
};
globalThis.window = { innerWidth: 1200, innerHeight: 800, addEventListener() {} };

const { skyState, terrainColour, varyColour, CLOUD_COUNT } =
  await import('../src/atmosphere.js');
const THREE = await import('./three-stub.mjs');
const { S } = await import('../src/state.js');
const { R, SUN_DIR, SUN_BASE, BOARD_H, STONE_COUNT } =
  await import('../src/config.js');
const movement = await import('../src/movement.js');
const { makeNoise, mulberry32 } = await import('../src/noise.js');
const planet = await import('../src/planet.js');
const charMod = await import('../src/character.js');
const { char, moveCharacter, updateJump } = charMod;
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
  // Sun cycle: 300s, sunFace at the start point 1, 0, -1, 0, 1.
  const axis = movement.sunAxisFor(SUN_BASE);
  const out = new THREE.Vector3();
  const faces = [0, 75, 150, 225, 300].map(t =>
    movement.sunDirAt(t, SUN_BASE, axis, out).dot(SUN_BASE));
  check('sun cycles itself over 300s', movement.DAY_PERIOD === 300 &&
    Math.abs(faces[0] - 1) < 1e-6 && Math.abs(faces[1]) < 1e-6 &&
    Math.abs(faces[2] + 1) < 1e-6 && Math.abs(faces[3]) < 1e-6 &&
    Math.abs(faces[4] - 1) < 1e-6,
    faces.map(f => f.toFixed(2)).join(' '));
  const mutated = SUN_BASE.clone();
  movement.updateSunCycle(150, mutated, SUN_BASE, axis);
  check('sun cycle mutates SUN_DIR in place for uniforms',
    mutated.dot(SUN_BASE) < -0.999);
  check('cloud count sane', CLOUD_COUNT >= 8 && CLOUD_COUNT <= 18,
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
S.instanced = []; S.placed = []; S.stones = [];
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
  char.vel.set(0, 0, 0); char.moveAmt = 0; char.turnSm = 0;
  char.actualSpeed = 0; char.gaitAmp = 0; char.inputActive = false;
  char.inputForward = 0; char.speedFrac = 0; char.contactAways = [];
  char.visualGroundR = null; char.visualUp = null;
  if (charMod.resetRenderState) charMod.resetRenderState();
  S.suppressBoard = false;
  input.clearDesiredLock();
  for (const k of Object.keys(input.keys)) delete input.keys[k];
  input.stickVec.x = 0; input.stickVec.y = 0;
  S.sailing = false;
  S.camYaw = 0;
  // Camera frame starts behind him and is transported as he
  // walks, same as snapCamera in the real game.
  S.camHeading = char.heading.clone();
  camFwd = char.heading.clone();
}

{
  // Held W walks straight even with camera yaw offset, 4 seconds.
  const start = findDir(h => h > 0.2 && h < 0.6);
  setChar(start, new THREE.Vector3(0, 0, -1));
  S.camYaw = 0.8;
  // Dragged camera offset: W is away from that camera, and the
  // gated align must not fight the offset into a curve.
  camFwd = char.heading.clone().applyAxisAngle(char.dir, S.camYaw);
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
  check('calm walk speed about 2.2 units a second',
    Math.abs(net * R - 8.8) < 1.2, `${(net * R / 4).toFixed(2)} u/s`);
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
  // Held stick sweep, never released: desired direction follows
  // the stick the whole way round. Regression for 28 Dec: the old
  // quantised signature lock lagged the stick by up to 60 degrees
  // and only turned in coarse steps.
  input.clearDesiredLock();
  S.camHeading = null;
  camFwd = new THREE.Vector3(0, 0, -1);
  S.camYaw = 0;
  const up = new THREE.Vector3(0, 1, 0);
  let maxErr = 0;
  for (let i = 0; i <= 480; i++) {
    const th = (i / 480) * Math.PI * 2;   // 0 up, + clockwise
    const d = input.desiredDir(Math.sin(th), Math.cos(th), up);
    // Expected: forward (0,0,-1) rotated th towards right (1,0,0).
    const ex = Math.sin(th), ez = -Math.cos(th);
    const err = Math.acos(Math.min(1, Math.max(-1, d.x * ex + d.z * ez)));
    maxErr = Math.max(maxErr, err);
  }
  check('held stick sweep desired follows stick', maxErr < 0.02,
    `max err ${(maxErr * 180 / Math.PI).toFixed(1)}deg over full circle`);
  // Keys through the same path: W -> W+D -> D -> S turns the lock
  // 45, 45, 90 degrees, and holding still does not drift.
  input.clearDesiredLock();
  let d = input.desiredDir(0, 1, up);
  const fwd = d.clone();
  d = input.desiredDir(0.707, 0.707, up);
  const diagErr = Math.abs(fwd.angleTo(d) - Math.PI / 4);
  d = input.desiredDir(1, 0, up);
  const rightErr = Math.abs(fwd.angleTo(d) - Math.PI / 2);
  for (let i = 0; i < 120; i++) d = input.desiredDir(1, 0, up);
  check('key changes rotate wish, held key no drift',
    diagErr < 0.01 && rightErr < 0.01 && d.x > 0.999,
    `diag err ${diagErr.toFixed(3)} right err ${rightErr.toFixed(3)}`);
  input.clearDesiredLock();
}
{
  // Integration: sweep the held stick up -> right while walking,
  // velocity turns with it; half deflection is about half speed;
  // centre stops.
  const start = findDir(h => h > 0.2 && h < 0.6);
  setChar(start, new THREE.Vector3(0, 0, -1));
  camFwd = char.heading.clone();
  const fwd0 = char.heading.clone();
  const right0 = fwd0.clone().cross(char.dir).normalize();
  input.stickVec.x = 0; input.stickVec.y = -1;      // stick up
  for (let i = 0; i < 30; i++) moveCharacter(1 / 60);
  for (let i = 1; i <= 30; i++) {                   // sweep to right
    const th = (i / 30) * Math.PI / 2;
    input.stickVec.x = Math.sin(th);
    input.stickVec.y = -Math.cos(th);
    moveCharacter(1 / 60);
  }
  for (let i = 0; i < 30; i++) moveCharacter(1 / 60);   // hold right
  const velDir = char.vel.clone().normalize();
  check('held stick sweep turns velocity right, no release',
    velDir.dot(right0) > 0.75 && Math.abs(velDir.dot(fwd0)) < 0.45 &&
    char.vel.length() > 1.9,
    `dot right ${velDir.dot(right0).toFixed(2)} dot fwd ${velDir.dot(fwd0).toFixed(2)} speed ${char.vel.length().toFixed(2)}`);
  input.stickVec.x = 0.5; input.stickVec.y = 0;     // half deflection
  for (let i = 0; i < 120; i++) moveCharacter(1 / 60);
  check('half stick is a calm stroll',
    Math.abs(char.vel.length() - 0.68) < 0.2,
    `speed ${char.vel.length().toFixed(2)}`);
  input.stickVec.x = 0; input.stickVec.y = 0;       // centre / release
  for (let i = 0; i < 180; i++) moveCharacter(1 / 60);
  check('centre stops', char.vel.length() < 0.02,
    `speed ${char.vel.length().toFixed(3)}`);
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
  S.colliders = [{ dir: houseDir.clone(), kind: 'house', spin: 0,
    halfW: 2.285, halfD: 1.895, radius: 0.297 }];
  const tangent = planet.randomTangent(houseDir);
  setChar(houseDir.clone().addScaledVector(tangent, 0.40).normalize(),
    tangent.clone().negate());
  camFwd = char.heading.clone();
  input.keys.KeyW = true;
  for (let i = 0; i < 300; i++) moveCharacter(1 / 60);
  const dist = char.dir.angleTo(houseDir);
  // Diagonal approach now slides round the house instead of
  // sticking on it, so he may end well past the wall. What
  // must hold: never inside the footprint core.
  const pen = (await import('../src/collision.js'))
    .penetrationDepth(char.dir, S.colliders, [], 0);
  check('house footprint blocks, diagonal slides, never inside',
    pen <= 0.001 && dist > 0.16,
    `ended ${dist.toFixed(3)} rad, penetration ${pen.toFixed(4)}`);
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
  check('tool buttons and raise code are gone',
    !('applyTool' in tools) && !('toolPressStart' in tools) &&
    !('updateRaise' in tools) && typeof tools.jump === 'function');
  check('five stones configured', STONE_COUNT === 5);
  check('sun direction is a unit vector',
    Math.abs(SUN_DIR.length() - 1) < 1e-6);
}

/* ---------- character redesign stage 2 ---------- */
{
  const land = findDir(h => h > 0.3 && h < 0.55);
  setChar(land, new THREE.Vector3(0, 0, -1));
  charMod.buildCharacter();
  let meshes = 0, casters = 0;
  char.group.traverse(o => {
    if (o.geometry && o.material && o.children !== undefined &&
        o.constructor.name === 'Mesh') {
      meshes++;
      if (o.castShadow) casters++;
    }
  });
  check('character model built from many parts', meshes >= 45,
    `${meshes} meshes`);
  check('character parts cast shadows', casters >= 40,
    `${casters} casters`);
  check('jointed limbs present',
    !!(char.elbowL && char.elbowR && char.kneeL && char.kneeR &&
       char.hat && char.eyes.length === 2 && char.scarfSegs.length === 4));
  // Shared traveller: the model comes from shared/, no local
  // copy of the builder left in character.js.
  const charSrc = readFileSync(new URL('../src/character.js', import.meta.url), 'utf8');
  check('traveller built by shared module',
    charSrc.includes("from '../../../shared/traveller3d.js'") &&
    charSrc.includes('buildTraveller(THREE, { scale: SCALE.travellerScale })') &&
    !charSrc.includes('LatheGeometry') &&
    !charSrc.includes('CapsuleGeometry'));

  // Pose targets: exactly one pose at a time, weights sum to 1.
  const scenarios = [
    [{ moving: true, sailing: false, sitting: false, grounded: true }, 'walk'],
    [{ moving: false, sailing: false, sitting: false, grounded: true }, 'idle'],
    [{ moving: false, sailing: false, sitting: true, grounded: true }, 'sit'],
    [{ moving: true, sailing: true, sitting: false, grounded: true }, 'sail'],
    [{ moving: true, sailing: false, sitting: false, grounded: false }, 'jump']
  ];
  let targetsOk = true;
  for (const [state, name] of scenarios) {
    const t = charMod.poseTargets(state);
    const sum = Object.values(t).reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 1) > 1e-9 || t[name] !== 1) targetsOk = false;
  }
  check('pose targets pick one pose, sum to 1', targetsOk);

  // Blending eases, does not snap, and converges.
  const pose = { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 };
  charMod.blendPose(pose, charMod.poseTargets(scenarios[0][0]), 1 / 60);
  const firstStep = pose.walk;
  for (let i = 0; i < 240; i++) {
    charMod.blendPose(pose, charMod.poseTargets(scenarios[0][0]), 1 / 60);
  }
  check('pose blend eases then converges',
    firstStep > 0 && firstStep < 0.2 && pose.walk > 0.99,
    `first step ${firstStep.toFixed(3)}, settled ${pose.walk.toFixed(3)}`);

  // Every pose, sampled round the walk cycle, finite angles.
  let finite = true, maxAngle = 0;
  for (const name of ['walk', 'idle', 'sit', 'sail', 'jump']) {
    for (let phase = 0; phase < Math.PI * 2; phase += 0.31) {
      const a = charMod.poseAngles(name, phase, phase * 1.7);
      for (const v of Object.values(a)) {
        if (!Number.isFinite(v)) finite = false;
        maxAngle = Math.max(maxAngle, Math.abs(v));
      }
    }
  }
  check('all pose angles finite and bounded', finite && maxAngle < 1.6,
    `max ${maxAngle.toFixed(2)} rad`);

  // Walk signs: legs and arms oppose, knees and elbows bend
  // the way joints bend.
  let signsOk = true;
  for (let phase = 0.2; phase < Math.PI * 2; phase += 0.43) {
    const a = charMod.poseAngles('walk', phase, 0);
    if (Math.sign(a.legL) === Math.sign(a.legR) &&
        Math.abs(a.legL) > 0.05) signsOk = false;
    if (Math.sign(a.armL) === Math.sign(a.legL) &&
        Math.abs(a.armL) > 0.05) signsOk = false;
    if (a.kneeL < 0 || a.kneeR < 0) signsOk = false;
    if (a.elbowL > 0 || a.elbowR > 0) signsOk = false;
    if (a.bob < 0) signsOk = false;
  }
  check('walk swing signs, knee and elbow bend direction', signsOk);

  const sit = charMod.poseAngles('sit', 0, 0);
  const sail = charMod.poseAngles('sail', 0, 0);
  const jumpPose = charMod.poseAngles('jump', 0, 0);
  check('sit pose drops and bends knees',
    sit.drop > 0.25 && sit.kneeL > 1 && sit.legL < -1);
  check('sail pose right hand back to tiller',
    sail.armR > 0.7 && sail.armL < 0 && sail.drop > 0.3);
  check('jump pose flares arms, splits legs',
    jumpPose.flareL < -0.7 && jumpPose.flareR > 0.7 &&
    Math.sign(jumpPose.legL) !== Math.sign(jumpPose.legR));

  // Blink closes and opens.
  let blinkMin = 1;
  for (let t = 0; t < 3.4; t += 0.01) {
    blinkMin = Math.min(blinkMin, charMod.blinkScale(t));
  }
  check('blink shuts then opens',
    blinkMin < 0.2 && charMod.blinkScale(1.5) === 1,
    `min scale ${blinkMin.toFixed(2)}`);

  // placeCharacter drives real joints: idle, then sit after
  // the timer, then sailing pose.
  char.pose = { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 };
  char.idleTime = 0; S.sailing = false;
  for (let i = 0; i < 60; i++) charMod.placeCharacter(1 / 60, false);
  check('idle pose held', char.pose.idle > 0.9);
  char.idleTime = 10;
  for (let i = 0; i < 180; i++) charMod.placeCharacter(1 / 60, false);
  check('sits after idle timer', char.pose.sit > 0.95 &&
    char.kneeL.rotation.x > 0.9,
    `sit weight ${char.pose.sit.toFixed(3)}`);
  S.sailing = true;
  for (let i = 0; i < 180; i++) charMod.placeCharacter(1 / 60, false);
  check('seated sailing pose, right arm back',
    char.pose.sail > 0.95 && char.armR.rotation.x > 0.7,
    `armR ${char.armR.rotation.x.toFixed(2)} rad`);
  S.sailing = false;
  char.idleTime = 0;
  char.walkPhase = Math.PI / 2;
  for (let i = 0; i < 180; i++) charMod.placeCharacter(1 / 60, true);
  check('walk pose swings legs apart',
    char.pose.walk > 0.95 &&
    Math.sign(char.legL.rotation.x) !== Math.sign(char.legR.rotation.x));

  // Declutter: no view buttons, no Use, one Menu, marker in
  // both shells.
  const rootHtml = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
  const projHtml = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const planetSrc2 = readFileSync(new URL('../src/planet.js', import.meta.url), 'utf8');
  const removed = ['closeUpBtn', 'data-view=', 'data-sky=', 'useBtn',
    '>Use<', '>Day<', '>Dusk<', '>Night<', 'Close up'];
  check('removed buttons absent from both shells',
    [rootHtml, projHtml].every(h =>
      removed.every(r => !h.includes(r))));
  check('menu and contextual sail in both shells, no tools or title',
    [rootHtml, projHtml].every(h =>
      h.includes('id="menuBtn"') && h.includes('id="newPlanet"') &&
      h.includes('id="soundBtn"') && h.includes('id="postcardBtn"') &&
      h.includes('id="howBtn"') && !h.includes('data-tool="plant"') &&
      !h.includes('data-tool=') && !h.includes('id="title"') && !h.includes('>Raise<') &&
      h.includes('id="sailBtn"') && h.includes('hidden>Sail') &&
      h.includes('id="jumpBtn"')));
  check('build marker visible in hint and menu, both shells',
    [rootHtml, projHtml].every(h =>
      (h.match(/biomes-landmarks/g) || []).length >= 3));
  check('root shell keeps project links in the menu',
    rootHtml.includes('projects/parcel-island/') &&
    rootHtml.includes('projects/collapse-village/') &&
    rootHtml.indexOf('id="menu"') < rootHtml.indexOf('id="sitelinks"'));
  check('camera spring and snap in planet source, no close up',
    planetSrc2.includes('stepCameraSpring') &&
    planetSrc2.includes('snapCamera') &&
    !planetSrc2.includes('closeUp'));
}

/* ---------- boat and props redesign stage 3 ---------- */
{
  const settlement = await import('../src/settlement.js');
  const scatterMod = await import('../src/scatter.js');
  // Dinghy model: many parts, lantern, halo, bow foam, sails.
  boatMod.buildBoat();
  let meshes = 0, casters = 0;
  boatMod.boat.group.traverse(o => {
    if (o.constructor.name === 'Mesh') {
      meshes++;
      if (o.castShadow) casters++;
    }
  });
  check('dinghy built from many parts', meshes >= 55, `${meshes} meshes`);
  check('dinghy parts cast shadows', casters >= 25, `${casters} casters`);
  check('lantern, halo and bow foam wired',
    !!(boatMod.boat.group.userData.lanternMat &&
       boatMod.boat.group.userData.lanternHaloMat &&
       boatMod.boat.group.userData.bowFoamMats.length === 2));
  check('dinghy at frozen scale, 2.58 long',
    boatMod.BOAT_LENGTH === 2.58 && boatMod.BOAT_BEAM === 1.10 &&
    boatMod.BOAT_MAST === 2.06,
    `${boatMod.BOAT_LENGTH} units`);
  const stations = boatMod.HULL_STATIONS;
  check('hull loft pinches at the bow, wide amidships',
    stations[stations.length - 1][1] < 0.06 &&
    Math.max(...stations.map(st => st[1])) > 0.34);

  // Heel: opposite turns heel opposite ways, clamped.
  const up = new THREE.Vector3(0, 1, 0);
  const fwd = new THREE.Vector3(0, 0, 1);
  const heelR = boatMod.heelFor(new THREE.Vector3(2, 0, 2), fwd, up);
  const heelL = boatMod.heelFor(new THREE.Vector3(-2, 0, 2), fwd, up);
  check('heel sign flips with turn direction',
    Math.sign(heelR) === -Math.sign(heelL) && heelR !== 0,
    `right ${heelR.toFixed(3)}, left ${heelL.toFixed(3)}`);
  check('heel clamped', Math.abs(
    boatMod.heelFor(new THREE.Vector3(50, 0, 0), fwd, up)) <= 0.18);

  // Dock and mooring from a coastal spawn.
  const coast = findDir(h => h > 0.05 && h < 0.35);
  setChar(coast, new THREE.Vector3(0, 0, -1));
  S.placed = []; S.houses = []; S.lamps = []; S.colliders = [];
  S.fenceSegs = [];
  boatMod.buildDock();
  check('dock found water and moored the boat',
    !!S.dockDir && boatMod.boat.group.visible &&
    planet.heightAt(boatMod.boat.dir) < -0.3,
    `boat water depth ${planet.heightAt(boatMod.boat.dir).toFixed(2)}`);
  boatMod.placeBoat(0.016, 1000);
  check('mooring line shown while moored',
    !!S.mooringLine && S.mooringLine.visible === true);
  const attr = S.mooringLine.geometry.attributes.position;
  const midR = Math.hypot(attr.array[18], attr.array[19], attr.array[20]);
  const endR = Math.hypot(attr.array[0], attr.array[1], attr.array[2]);
  check('mooring line sags', midR < endR,
    `mid radius ${midR.toFixed(2)} under cleat ${endR.toFixed(2)}`);

  // Sail button: into deep water, then back ashore.
  boatMod.toggleSail();
  check('Sail button boards on deep water',
    S.sailing === true && planet.heightAt(boatMod.boat.dir) < -0.3,
    `depth ${planet.heightAt(boatMod.boat.dir).toFixed(2)}`);
  boatMod.placeBoat(0.016, 2000);
  check('mooring line hidden while sailing',
    S.mooringLine.visible === false);
  const beforeSail = boatMod.boat.dir.clone();
  input.keys.KeyW = true;
  camFwd = char.heading.clone();
  for (let i = 0; i < 360; i++) moveCharacter(1 / 60);
  check('sailing from the button moves',
    beforeSail.angleTo(boatMod.boat.dir) * R > 0.5,
    `moved ${(beforeSail.angleTo(boatMod.boat.dir) * R).toFixed(2)} units`);
  check('wake dropped behind the boat', boatMod.wake.length > 0,
    `${boatMod.wake.length} wake quads`);
  const w0 = boatMod.wake[0];
  check('wake carries fading opacity',
    w0.base > 0 && w0.base < 0.5 && w0.life <= 1);
  // Put the boat just off a known gentle shore. The long sail
  // can end in open ocean, where no shore in the ring is the
  // correct answer and this check would test the wrong thing.
  const shore = findDir((h, d) =>
    h >= 0.15 && h <= 0.55 && planet.slopeAt(d) <= 0.5);
  const offShore = shore.clone()
    .addScaledVector(planet.randomTangent(shore), 0.08).normalize();
  boatMod.boat.dir.copy(offShore);
  boatMod.boat.lastDeepDir = offShore.clone();
  char.dir.copy(offShore);
  S.sailing = true;
  boatMod.toggleSail();
  check('Step ashore lands on gentle land in the ring search',
    S.sailing === false && planet.heightAt(char.dir) >= 0.06 &&
    planet.heightAt(char.dir) <= 0.75 &&
    planet.slopeAt(char.dir) <= 0.65,
    `shore height ${planet.heightAt(char.dir).toFixed(2)}`);

  // Props: house detail, tree second crown, source checks for
  // fence rails and lamp cages.
  const houseDir = findDir(h => h > 0.25 && h < 0.55);
  const house = settlement.makeHouse(houseDir);
  let houseMeshes = 0;
  house.traverse(o => { if (o.constructor.name === 'Mesh') houseMeshes++; });
  check('house rebuilt with gabled roof, frames, foundation',
    houseMeshes >= 55, `${houseMeshes} meshes`);
  const houseNames = [];
  house.traverse(o => { if (o.name) houseNames.push(o.name); });
  check('house has gables, roof slabs, ridge, door, chimney',
    ['gable', 'roofSlab', 'ridge', 'door', 'chimney', 'fascia']
      .every(n => houseNames.includes(n)) &&
    houseNames.filter(n => n === 'gable').length === 2 &&
    houseNames.filter(n => n === 'roofSlab').length >= 2,
    houseNames.join(' '));
  check('house scale resolves, 0.70 is default',
    settlement.resolveHouseScale('?hscale=1') === 1 &&
    settlement.resolveHouseScale('?hscale=0.8') === 0.8 &&
    settlement.resolveHouseScale('?hscale=0.7') === 0.7 &&
    settlement.resolveHouseScale('') === 0.7 &&
    settlement.resolveHouseScale('?hscale=0.5') === 0.7);
  const d70 = settlement.houseDims(0.7);
  check('0.70 dims shrink house, door and eaves still fit',
    Math.abs(d70.width - 2.891) < 1e-9 &&
    Math.abs(d70.depth - 2.345) < 1e-9 &&
    Math.abs(d70.eaves - 1.82) < 1e-9 &&
    Math.abs(d70.ridge - 2.5636) < 0.001 &&
    d70.doorHeight === 1.40 && d70.doorHeight > 1.29 &&
    d70.doorWidth === 0.50 &&
    d70.eaves - d70.doorHeight > 0.40,
    `footprint ${d70.width.toFixed(2)} by ${d70.depth.toFixed(2)}, eaves ${d70.eaves.toFixed(2)}`);
  check('no visible house switcher in either shell',
    [readFileSync(new URL('../../../index.html', import.meta.url), 'utf8'),
     readFileSync(new URL('../index.html', import.meta.url), 'utf8')]
      .every(h => !h.includes('houseSwitch')));
  // Grounding: seat the house and the foundation skirt must
  // reach below the lowest sampled ground, gap zero.
  S.placed = [house];
  scatterMod.seatPlaced();
  const skirt = house.userData.foundationLayers || [];
  const skirtBottom = Math.min(...skirt.map(
    l => l.position.y - l.scale.y / 2));
  check('foundation skirt reaches lowest ground, no gap',
    skirt.length === 4 &&
    houseNames.filter(n => n === 'foundationSkirt').length === 4 &&
    skirtBottom <= house.userData.grounding.skirtBottom + 1e-9 &&
    house.userData.grounding.gap === 0,
    `skirt bottom ${skirtBottom.toFixed(2)}, ground ${house.userData.grounding.skirtBottom.toFixed(2)}, range ${house.userData.grounding.range.toFixed(2)}`);
  check('house variant resolves, village is default',
    settlement.resolveHouseVariant('?houses=a') === 'a' &&
    settlement.resolveHouseVariant('?houses=c') === 'c' &&
    settlement.resolveHouseVariant('') === 'b' &&
    settlement.resolveHouseVariant('?houses=x') === 'b');
  const tree = scatterMod.makeTree(1);
  let treeMeshes = 0;
  tree.traverse(o => { if (o.constructor.name === 'Mesh') treeMeshes++; });
  check('tree has trunk and two crowns', treeMeshes === 3);
  const settleSrc = readFileSync(
    new URL('../src/settlement.js', import.meta.url), 'utf8');
  const scatterSrc = readFileSync(
    new URL('../src/scatter.js', import.meta.url), 'utf8');
  check('fence rails and capped posts in source',
    settleSrc.includes('Two rails to the previous post') &&
    settleSrc.includes('ConeGeometry(0.10'));
  check('lamp cage and halo in source',
    settleSrc.includes('Cage bars round the bulb') &&
    settleSrc.includes('haloMat'));
  check('instanced second crown in source',
    scatterSrc.includes('second crown') ||
    scatterSrc.includes('layers:'));
  const rootHtml3 = readFileSync(
    new URL('../../../index.html', import.meta.url), 'utf8');
  const projHtml3 = readFileSync(
    new URL('../index.html', import.meta.url), 'utf8');
  check('contextual Sail button in both shells, starts hidden',
    [rootHtml3, projHtml3].every(h =>
      h.includes('id="sailBtn"') && h.includes('hidden>Sail')));
}


/* ---------- declutter movement pass ---------- */
{
  // Fixed-step accumulator: clamps, caps, NaN guard.
  const a1 = movement.advanceAccumulator(0, 1 / 60);
  const a2 = movement.advanceAccumulator(0, 5);
  const a3 = movement.advanceAccumulator(0, NaN);
  const a4 = movement.advanceAccumulator(0, -1);
  check('physics step is 1/120, capped at 12 a frame',
    movement.PHYS_STEP === 1 / 120 && a1.steps === 2 &&
    a2.steps === 12 && a3.steps === 0 && a4.steps === 0);

  // Walk easing: 95 percent speed about 0.27s, stop under 0.25
  // about 0.16s, same at any step rate. The old 4.5/6.5 rates
  // took 0.52s to 90 percent and read as floaty.
  for (const rate of [30, 60, 120]) {
    const vel = new THREE.Vector3();
    const target = new THREE.Vector3(3, 0, 0);
    let t95 = 0;
    for (let i = 0; i < rate * 2 && vel.length() < 2.85; i++) {
      movement.stepWalkVelocity(vel, target, 1 / rate);
      t95 += 1 / rate;
    }
    let tStop = 0;
    const zero = new THREE.Vector3();
    for (let i = 0; i < rate * 2 && vel.length() >= 0.25; i++) {
      movement.stepWalkVelocity(vel, zero, 1 / rate);
      tStop += 1 / rate;
    }
    check(`walk ease timing at ${rate}fps`,
      Math.abs(t95 - 0.27) < 0.05 && Math.abs(tStop - 0.16) < 0.05,
      `95% in ${t95.toFixed(2)}s, stop in ${tStop.toFixed(2)}s`);
  }

  // Camera spring: bounded, settles, same at 30/60/120fps. The
  // desired point moves like a walking character target offset.
  for (const rate of [30, 60, 120]) {
    const pos = new THREE.Vector3(0, 11, 8);
    const vel = new THREE.Vector3();
    let maxDist = 0, finite = true;
    for (let i = 0; i < rate * 15; i++) {
      const t = i / rate;
      const target = new THREE.Vector3(
        Math.sin(t * 0.3) * 3, 10.7, Math.cos(t * 0.3) * 3);
      const desired = target.clone().add(new THREE.Vector3(0, 3.5, 6.5));
      movement.stepCameraSpring(pos, vel, desired, 1 / rate);
      maxDist = Math.max(maxDist, pos.distanceTo(target));
      if (!movement.isFiniteVec(pos) || !movement.isFiniteVec(vel)) {
        finite = false;
      }
    }
    check(`camera spring bounded at ${rate}fps`,
      finite && maxDist < 14.5, `max dist ${maxDist.toFixed(2)}`);
  }
  check('camera spring constants are the preview values',
    movement.CAMERA_K === 38 &&
    Math.abs(movement.CAMERA_C - 12.33) < 0.01 &&
    movement.CAM_DIST_MIN === 2.6 && movement.CAM_DIST_MAX === 15 &&
    movement.CAM_FROM_MIN === 2.4 && movement.CAM_FROM_MAX === 16.5 &&
    movement.CAM_PITCH_MIN === 0.06 && movement.CAM_PITCH_MAX === 1.25);

  // Islet collision: head-on stops at 0.160 rad, grazing slides,
  // houses do not block the boat.
  const isletDir = findDir(h => h < -0.55);
  const tangent = planet.randomTangent(isletDir);
  const mkBoat = (offset, velDir, speed) => ({
    dir: isletDir.clone().addScaledVector(tangent, offset).normalize(),
    heading: velDir.clone(),
    vel: velDir.clone().multiplyScalar(speed)
  });
  const colliders = [
    { dir: isletDir.clone(), radius: 0.65 / R, kind: 'islet' },
    { dir: isletDir.clone(), radius: 2.97 / R, kind: 'house' }
  ];
  const headOn = mkBoat(2.2 / R, tangent.clone().negate(), 3);
  let minAngle = 9;
  for (let i = 0; i < 240; i++) {
    const travel = headOn.vel.clone().normalize();
    if (headOn.vel.length() > 0.001) {
      const axis = headOn.dir.clone().cross(travel).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(
        axis, headOn.vel.length() / 120 / R);
      headOn.dir.applyQuaternion(q).normalize();
      headOn.vel.applyQuaternion(q);
    }
    movement.applyBoatCollision(headOn, colliders);
    minAngle = Math.min(minAngle, headOn.dir.angleTo(isletDir));
  }
  check('boat stops on the islet, never through it',
    Math.abs(minAngle - 1.6 / R) < 0.002 && headOn.vel.length() < 0.05,
    `min angle ${minAngle.toFixed(3)}, final speed ${headOn.vel.length().toFixed(2)}`);
  const side = isletDir.clone().cross(tangent).normalize();
  const graze = mkBoat(0.0, tangent.clone(), 3);
  graze.dir.copy(isletDir.clone()
    .addScaledVector(side, 1.55 / R).normalize());
  const grazeStart = graze.dir.clone();
  for (let i = 0; i < 240; i++) {
    const travel = graze.vel.clone().normalize();
    const axis = graze.dir.clone().cross(travel).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(
      axis, graze.vel.length() / 120 / R);
    graze.dir.applyQuaternion(q).normalize();
    graze.vel.applyQuaternion(q);
    movement.applyBoatCollision(graze, colliders);
  }
  check('grazing boat slides round the islet',
    graze.dir.angleTo(isletDir) >= 1.59 / R &&
    grazeStart.angleTo(graze.dir) > 0.05 && graze.vel.length() > 1,
    `moved ${grazeStart.angleTo(graze.dir).toFixed(3)} rad`);

  // Contextual Sail and stone pickup radii.
  check('sail shows sailing, near boat, or wading only',
    movement.sailVisible({ sailing: true, boatAngle: 9, height: 0.5 }) &&
    movement.sailVisible({ sailing: false, boatAngle: 0.1, height: 0.5 }) &&
    movement.sailVisible({ sailing: false, boatAngle: 9, height: 0.01 }) &&
    !movement.sailVisible({ sailing: false, boatAngle: 0.5, height: 0.4 }));
  check('islet stone pickup is wider than the rest',
    Math.abs(movement.stonePickupRadius({ islet: true }) -
      1.7 / R) < 1e-9 &&
    Math.abs(movement.stonePickupRadius({ islet: false }) -
      0.75 / R) < 1e-9);

  // Step ashore on the islet, and no-shore refusal mid-ocean.
  S.colliders = colliders;
  setChar(isletDir.clone()
    .addScaledVector(tangent, 2.0 / R).normalize(),
    tangent.clone().negate());
  boatMod.boat.group = new THREE.Group();
  boatMod.boat.group.userData = {};
  boatMod.boat.dir.copy(char.dir);
  boatMod.boat.heading.copy(char.heading);
  boatMod.boat.lastDeepDir = char.dir.clone();
  S.sailing = true;
  boatMod.toggleSail();
  check('step ashore near islet lands on the rocks',
    S.sailing === false && char.dir.angleTo(isletDir) < 0.001 &&
    S.suppressBoard === true);
  const midOcean = findDir(h => h < -0.8);
  // Only test no-shore if this seed really has no gentle land
  // within the 0.30 ring of that spot.
  const shoreNear = boatMod.findNear(midOcean,
    (h, dir) => h >= 0.06 && h <= 0.75 && planet.slopeAt(dir) <= 0.65,
    0.30);
  if (!shoreNear) {
    setChar(midOcean, new THREE.Vector3(0, 0, -1));
    boatMod.boat.dir.copy(midOcean);
    boatMod.boat.heading.copy(char.heading);
    S.colliders = [];
    S.sailing = true;
    boatMod.toggleSail();
    check('no shore in reach keeps you sailing', S.sailing === true);
    S.sailing = false;
  }
  S.colliders = [];
  S.suppressBoard = false;

  // Input source: immediate keys, coarse pointer, no Use or E.
  const inputSrc = readFileSync(
    new URL('../src/input.js', import.meta.url), 'utf8');
  const mainSrc = readFileSync(
    new URL('../src/main.js', import.meta.url), 'utf8');
  check('input has no tool key, no E, no Use, coarse pointer',
    !inputSrc.includes('Digit1') &&
    !inputSrc.includes('toolPressStart') &&
    !inputSrc.includes('KeyE') && !inputSrc.includes('useBtn') &&
    inputSrc.includes("(pointer: coarse)") &&
    !inputSrc.includes('ontouchstart'));
  check('main runs fixed steps and the sun cycle',
    mainSrc.includes('advanceAccumulator') &&
    mainSrc.includes('updateSunCycle') &&
    mainSrc.includes('sailVisible') &&
    mainSrc.includes('stonePickupRadius') &&
    !mainSrc.includes('jumpToSky'));
}


/* ---------- frozen split scale, 28 Dec 2026 ---------- */
{
  const { SCALE, SCALE_RATIOS, H } =
    await import('../../../shared/scale.js');
  check('scale frozen at split 0.88, height 1.29',
    SCALE.travellerScale === 0.88 && H === 1.29 &&
    Math.abs(1.47 * SCALE.travellerScale - H) < 0.01);
  check('door, eaves, ridge and footprint exact',
    SCALE.doorHeight === 1.40 && SCALE.doorWidth === 0.50 &&
    SCALE.eavesHeight === 1.82 && SCALE.ridgeHeight === 2.56 &&
    SCALE.houseWidth === 2.89 && SCALE.houseDepth === 2.35);
  check('ratios match frozen numbers',
    Math.abs(SCALE.doorHeight / H - SCALE_RATIOS.doorHeight) < 0.01 &&
    Math.abs(SCALE.dinghyLength / H - SCALE_RATIOS.dinghyLength) < 0.01 &&
    Math.abs(SCALE.houseWidth / H - SCALE_RATIOS.houseWidth) < 0.01);
  charMod.buildCharacter();
  check('traveller built at 0.88 in Small Planet',
    Math.abs(char.group.scale.x - 0.88) < 1e-9 &&
    Math.abs(char.group.scale.y - 0.88) < 1e-9);
  const settlement2 = await import('../src/settlement.js');
  S.colliders = []; S.placed = []; S.houses = [];
  const hd = findDir(h => h > 0.25 && h < 0.55);
  settlement2.makeHouse(hd);
  const hc = S.colliders.find(c => c.kind === 'house');
  check('house collider is the footprint, not a circle',
    !!hc && Math.abs(hc.halfW - (4.13 * 0.7 / 2 + 0.22)) < 1e-9 &&
    Math.abs(hc.halfD - (3.35 * 0.7 / 2 + 0.22)) < 1e-9 &&
    Math.abs(hc.height - settlement2.houseDims(0.7).ridge) < 1e-9);
  check('dinghy group scale lands length beam mast exact',
    Math.abs(1.58 * boatMod.BOAT_BASE_SCALE.z - 2.58) < 1e-9 &&
    Math.abs(0.72 * boatMod.BOAT_BASE_SCALE.x - 1.10) < 1e-9 &&
    Math.abs(1.52 * boatMod.BOAT_BASE_SCALE.y - 2.06) < 1e-9);
  const scatter2 = await import('../src/scatter.js');
  const tree2 = scatter2.makeTree();
  check('default tree about 3.20 tall',
    Math.abs(tree2.scale.x * 1.42 - SCALE.treeHeight) < 0.01,
    `scale ${tree2.scale.x.toFixed(2)}`);

  // Spawn and house clearing for grown canopies.
  const clearEntry = { mesh: { setMatrixAt() {}, instanceMatrix: {} },
    items: [
      { dir: hd.clone(), lift: 0, scale: 2.2, rot: 0 },
      { dir: hd.clone().negate(), lift: 0, scale: 2.2, rot: 0 },
      { dir: hd.clone(), lift: 0, scale: 0.8, rot: 0 }
    ] };
  S.instanced = [clearEntry];
  scatter2.clearScatterAround([hd], 0.36);
  check('spawn clearing wired in world build',
    readFileSync(new URL('../src/world.js', import.meta.url), 'utf8')
      .includes('clearScatterAround([char.dir], angleForUnits(4.2))'));
  check('big scatter cleared round houses, small kept',
    clearEntry.items[0].cleared === true &&
    !clearEntry.items[1].cleared && !clearEntry.items[2].cleared);
  // Trunk, canopy and crown share one items array. Clearing
  // must zero the instance in every entry, or ghost canopies
  // hang round houses with no occluder left to fade them.
  const sharedItems = [
    { dir: hd.clone(), lift: 0, scale: 2.2, rot: 0 },
    { dir: hd.clone().negate(), lift: 0, scale: 2.2, rot: 0 }
  ];
  const sharedScales = [[], [], []];
  S.instanced = sharedScales.map(scales => ({
    mesh: {
      setMatrixAt(i, m) { scales[i] = Math.abs(m.elements[0]) +
        Math.abs(m.elements[5]) + Math.abs(m.elements[10]); },
      instanceMatrix: {}
    },
    items: sharedItems
  }));
  scatter2.clearScatterAround([hd], 0.36);
  check('cleared tree zeroed in trunk canopy and crown entries',
    sharedScales.every(s => s[0] === 0 && s[1] > 0),
    sharedScales.map(s => s.map(v => v.toFixed(2)).join('/')).join(' '));
  const settleSrc2 = readFileSync(
    new URL('../src/settlement.js', import.meta.url), 'utf8');
  check('village spacing clears grown houses',
    settleSrc2.includes('angleTo(cand) > angleForUnits(4.6)'));
  const saveDoc = readFileSync(
    new URL('../docs/scale-and-save.md', import.meta.url), 'utf8');
  check('save doc covers seed plus discoveries, built',
    saveDoc.includes('seed plus changes plus') &&
    saveDoc.includes('tiny-worlds-small-planet-v1'));
}


/* ---------- controls and camera, 28 Dec 2026 ---------- */
{
  const walk = movement.cameraFraming({ aspect: 1.6 });
  const village = movement.cameraFraming({ nearHouse: true, aspect: 0.46 });
  const boatF = movement.cameraFraming({ sailing: true, aspect: 0.46 });
  check('wide framing fixed on land, boat farther, phone more',
    walk.dist === 10.8 && village.dist === 13.0 &&
    boatF.dist > village.dist && boatF.yawOffset > 0.3 &&
    boatF.targetH > walk.targetH,
    `walk ${walk.dist}, village ${village.dist}, boat ${boatF.dist}`);
  const target = new THREE.Vector3(0, 10.7, 0);
  const desired = new THREE.Vector3(0, 13, 8);
  const wall = { centre: new THREE.Vector3(0, 12, 4), radius: 2.55,
    house: { id: 'wall' } };
  const occ = movement.occlusionDistance(target, desired, [wall]);
  check('house wall pulls camera in before it',
    occ.dist < 4.5 && occ.dist >= 2.7 && occ.house === wall.house,
    `clear ${occ.dist.toFixed(2)} of ${target.distanceTo(desired).toFixed(2)}`);
  const clear = movement.occlusionDistance(target, desired,
    [{ centre: new THREE.Vector3(6, 12, 4), radius: 1.2, house: null }]);
  check('off-axis tree does not pull camera',
    Math.abs(clear.dist - target.distanceTo(desired)) < 1e-9);
  const inside = movement.occlusionDistance(target, desired,
    [{ centre: target.clone(), radius: 2.55, house: wall.house }]);
  check('blocker at target does not collapse camera',
    inside.dist > 6, `clear ${inside.dist.toFixed(2)}`);
  // Camera bounded with occlusion-style desired jumps, 30/60/120.
  for (const rate of [30, 60, 120]) {
    const pos = desired.clone(), vel = new THREE.Vector3();
    let finite = true, maxD = 0;
    for (let i = 0; i < rate * 8; i++) {
      const want = i % (rate * 2) < rate
        ? target.clone().add(new THREE.Vector3(0, 1, 2.7))
        : desired.clone();
      movement.stepCameraSpring(pos, vel, want, 1 / rate);
      finite = finite && movement.isFiniteVec(pos);
      maxD = Math.max(maxD, pos.distanceTo(target));
    }
    check(`occlusion pull-in bounded at ${rate}fps`,
      finite && maxD < 16.5, `max ${maxD.toFixed(2)}`);
  }
  const inputSrc2 = readFileSync(
    new URL('../src/input.js', import.meta.url), 'utf8');
  const cssSrc = readFileSync(
    new URL('../styles.css', import.meta.url), 'utf8');
  const planetSrc3 = readFileSync(
    new URL('../src/planet.js', import.meta.url), 'utf8');
  check('controls press on pointerdown, click deduped',
    inputSrc2.includes('bindPress') &&
    inputSrc2.includes('performance.now() - lastPointer < 700') &&
    !inputSrc2.includes("addEventListener('click', () => {\n  markInteracted"));
  check('capture and audio cannot eat a press',
    inputSrc2.includes('try { el.setPointerCapture') &&
    inputSrc2.includes('controls still work without sound'));
  check('pinch zoom and blur reset wired',
    inputSrc2.includes('lookPointers') &&
    inputSrc2.includes("addEventListener('blur'"));
  check('touch-action on controls themselves, big hit areas',
    cssSrc.includes('#actions, #stick') &&
    cssSrc.includes('touch-action: none; pointer-events: auto') &&
    !cssSrc.includes('#tools') &&
    cssSrc.includes('width: 96px'));
  check('rigid wide camera and canopy fade in planet source',
    planetSrc3.includes('camPos.copy(desired)') &&
    planetSrc3.includes("fadePartKey(source, 'canopy')") &&
    planetSrc3.includes('cameraFraming'));
  // Camera2, 29 Dec: near blockers count, clear position is
  // outside every blocker and not huge-close.
  const nearWall = { centre: new THREE.Vector3(0, 11.045, 1.2),
    radius: 0.8, house: null };
  const nearOcc = movement.occlusionDistance(target, desired, [nearWall]);
  check('blocker hugging traveller is reported, not ignored',
    nearOcc.blocked && nearOcc.hitDist < 0.7,
    `hit ${nearOcc.hitDist.toFixed(2)}`);
  const clearPos = movement.cameraClearPosition(
    target, desired, [wall, nearWall], {});
  check('clear camera outside blockers, readable framing',
    movement.pointBlockerClearance(clearPos.position,
      [wall, nearWall]).clearance >= movement.CAMERA_MARGIN - 0.01 &&
    clearPos.dist >= 3.6,
    `dist ${clearPos.dist.toFixed(2)}`);
  check('camera occluder registry wired',
    planetSrc3.includes('cameraOccluders'));
  const aheadTree = { centre: new THREE.Vector3(0, 12, -3),
    radius: 1.1, kind: 'tree', part: 'canopy' };
  const behindTree = { centre: new THREE.Vector3(0, 12, 3),
    radius: 1.1, kind: 'tree', part: 'canopy' };
  const ahead = movement.aheadConeBlockers(target,
    new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0),
    [aheadTree, behindTree]);
  check('ahead cone ghosts canopy ahead, not behind',
    ahead.length === 1 && ahead[0] === aheadTree &&
    movement.fadeOpacityForBlocker(aheadTree, 'ahead') >
      movement.fadeOpacityForBlocker(aheadTree, 'between'));
  check('smoothed camera, instanced canopy can ghost',
    planetSrc3.includes('CAMERA_SMOOTH_RATE') &&
    !planetSrc3.includes('Rigid follow') &&
    readFileSync(new URL('../src/scatter.js', import.meta.url), 'utf8')
      .includes('aFade'));
  check('seed in URL reproduces a reported frame',
    readFileSync(new URL('../src/state.js', import.meta.url), 'utf8')
      .includes("get('seed')"));
}

/* ---------- wide camera, calm top speed ---------- */
{
  const wide = movement.cameraFraming({ aspect: 0.46 });
  const wideBoat = movement.cameraFraming({
    aspect: 0.46, sailing: true });
  const desktop = movement.cameraFraming({ aspect: 1.6 });
  check('wide raised framing, desktop first, phone farther',
    wide.dist === 13.0 && wide.pitch === 0.80 &&
    desktop.dist === 10.8 && desktop.pitch === 0.74 &&
    wideBoat.dist > wide.dist,
    `wide ${wide.dist}/${wide.pitch}, desktop ${desktop.dist}`);
  const canopy = { kind: 'tree', part: 'canopy' };
  const trunk = { kind: 'tree', part: 'trunk' };
  const roof = { kind: 'house', part: 'roof' };
  const wall = { kind: 'house', part: 'wall' };
  check('only tree canopy ghosts, nothing else',
    movement.fadeOpacityForBlocker(canopy, 'between') < 0.2 &&
    movement.fadeOpacityForBlocker(canopy, 'ahead') === 0.30 &&
    movement.fadeOpacityForBlocker(roof, 'ahead') === 1 &&
    movement.fadeOpacityForBlocker(roof, 'between') === 1 &&
    movement.fadeOpacityForBlocker(trunk, 'between') === 1 &&
    movement.fadeOpacityForBlocker(wall, 'ahead') === 1 &&
    movement.fadeOpacityForBlocker({ kind: 'cloud' }, 'between') === 1 &&
    movement.fadeOpacityForBlocker({ kind: 'boat', part: 'hull' },
      'between') === 1);
  const calm = movement.moveTuning();
  const current = { topSpeed: 3.0, deadzone: 0.08, curve: 1,
    heading: 8, camFollow: 0 };
  const halfCalm = calm.topSpeed *
    movement.stickSpeedFraction(0.5, calm);
  const halfCurrent = current.topSpeed *
    movement.stickSpeedFraction(0.5, current);
  check('calm stick half push is a stroll, full still full',
    calm.topSpeed === 2.2 && halfCalm < 0.85 &&
    halfCalm < halfCurrent * 0.6 &&
    movement.stickSpeedFraction(1, calm) === 1 &&
    movement.stickSpeedFraction(0.1, calm) === 0,
    `half calm ${halfCalm.toFixed(2)}, current ${halfCurrent.toFixed(2)}`);
  // Sweep and stop at 30/60/120: velocity follows rotating
  // target, settles, and stops inside half a second.
  for (const rate of [30, 60, 120]) {
    const vel = new THREE.Vector3();
    let finite = true;
    for (let i = 0; i < rate * 4; i++) {
      const a = i / rate * Math.PI / 2;
      const target = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a))
        .multiplyScalar(calm.topSpeed);
      movement.stepWalkVelocity(vel, target, 1 / rate, calm);
      finite = finite && movement.isFiniteVec(vel) &&
        vel.length() <= calm.topSpeed + 0.01;
    }
    let stopT = 0;
    while (vel.length() > 0.1 && stopT < 2) {
      movement.stepWalkVelocity(vel, new THREE.Vector3(), 1 / rate, calm);
      stopT += 1 / rate;
    }
    check(`calm sweep bounded and stops at ${rate}fps`,
      finite && stopT < 0.6, `stop ${stopT.toFixed(2)}s`);
  }
  check('responsive heading, slow gated camera align',
    calm.heading === 10 && calm.turnCap === 8 &&
    calm.accel === 11 && calm.stop === 16 && calm.reverse === 19 &&
    calm.deadzone === 0.12 && calm.camFollow === 1.1);
}

/* ---------- movement smoothness, 31 Dec 2026 ---------- */
{
  const up = new THREE.Vector3(0, 1, 0);
  // Facing turn by angle: 180 completes (nlerp stalled forever),
  // 90 is quicker, and the cap is respected every tick.
  for (const [deg, limit] of [[180, 0.65], [90, 0.45]]) {
    const heading = new THREE.Vector3(0, 0, -1);
    const target = heading.clone()
      .applyAxisAngle(up, deg * Math.PI / 180);
    let t = 0, capOk = true, prev = heading.clone();
    while (heading.angleTo(target) > 0.087 && t < 3) {
      movement.turnTowardTangent(heading, target, up,
        movement.PHYS_STEP);
      if (prev.angleTo(heading) >
          movement.TURN_CAP * movement.PHYS_STEP + 1e-6) capOk = false;
      prev = heading.clone();
      t += movement.PHYS_STEP;
    }
    check(`facing turn ${deg}deg completes, capped`,
      t < limit && capOk, `${t.toFixed(2)}s to within 5deg`);
  }
  // Camera-relative wish: forward projected to tangent, right
  // is screen right, fallback facing when camera looks down up.
  const camF = new THREE.Vector3(1, -0.6, 0);
  const wishW = movement.wishDir(0, 1, up, camF, null);
  const wishD = movement.wishDir(1, 0, up, camF, null);
  const wishFallback = movement.wishDir(0, 1, up,
    new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, -1));
  check('wish is camera-relative with facing fallback',
    wishW.x > 0.99 && Math.abs(wishW.y) < 1e-9 &&
    wishD.z > 0.99 && wishFallback.z < -0.99,
    `W ${wishW.x.toFixed(2)}, D z ${wishD.z.toFixed(2)}`);
  // Camera gate: forward aligned aligns, strafe/back/dragged do not.
  const gate = movement.cameraFollowGate;
  check('camera align gate: forward only, no A/D/S swing',
    gate({ inputForward: 1, camYaw: 0, headingDotCam: 1,
      speedFrac: 1 }) > 0.8 &&
    gate({ inputForward: 0, camYaw: 0, headingDotCam: 0,
      speedFrac: 1 }) === 0 &&
    gate({ inputForward: -1, camYaw: 0, headingDotCam: -1,
      speedFrac: 1 }) === 0 &&
    gate({ inputForward: 1, camYaw: 1.2, headingDotCam: 1,
      speedFrac: 1 }) < 0.05 &&
    gate({ inputForward: 1, camYaw: 0, headingDotCam: 1,
      speedFrac: 0 }) === 0);
  // Stick hysteresis around the deadzone edge.
  let active = false;
  const seq = [0.1, 0.15, 0.17, 0.12, 0.1, 0.08, 0.12]
    .map(len => (active = movement.nextInputActive(active, len)));
  check('stick hysteresis on 0.16, off 0.09',
    JSON.stringify(seq) ===
    JSON.stringify([false, false, true, true, true, false, false]));
  // Contact strip: into-wall wish removed, slide kept.
  const target = new THREE.Vector3(-1, 0, 1);
  movement.stripIntoTarget(target,
    [new THREE.Vector3(1, 0, 0)], up);
  check('wish into last wall stripped, tangent kept',
    Math.abs(target.x) < 1e-9 && target.z === 1);
  // Gait: full swing phase rate, smaller swing faster per unit.
  check('gait phase from displacement, amplitude scales',
    movement.GAIT_PHASE_PER_UNIT === 5.6 &&
    Math.abs(movement.gaitPhasePerUnit(1) - 5.6) < 1e-9 &&
    movement.gaitPhasePerUnit(0.5) > 9 &&
    movement.gaitAmpFor(0) === 0.45 &&
    movement.gaitAmpFor(1) === 1);
  // Slerp midpoint for render interpolation.
  const mid = movement.slerpUnit(new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(1, 0, 0), 0.5, new THREE.Vector3());
  check('render slerp midpoint on sphere',
    Math.abs(mid.length() - 1) < 1e-9 &&
    Math.abs(mid.x - Math.SQRT1_2) < 1e-9);

  // Integration at the real physics step: start, stop, turns.
  const DT = movement.PHYS_STEP;
  const run = (seconds, fn) => {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) { moveCharacter(DT); if (fn) fn(i); }
  };
  let start = findDir(h => h > 0.25 && h < 0.55);
  setChar(start, new THREE.Vector3(0, 0, -1));
  input.keys.KeyW = true;
  let t90 = null;
  run(2, i => { if (t90 === null && char.vel.length() >= 1.98) {
    t90 = (i + 1) * DT; } });
  check('start to 90 percent top speed fast, top stays 2.2',
    t90 !== null && t90 < 0.3 &&
    Math.abs(char.vel.length() - 2.2) < 0.01,
    `t90 ${t90 && t90.toFixed(2)}s`);
  delete input.keys.KeyW;
  let tStop = null;
  const stopStart = char.dir.clone();
  run(2, i => { if (tStop === null && char.vel.length() < 0.1) {
    tStop = (i + 1) * DT; } });
  check('stop quick and short',
    tStop !== null && tStop < 0.3 &&
    stopStart.angleTo(char.dir) * R < 0.25,
    `t ${tStop && tStop.toFixed(2)}s, ` +
    `${(stopStart.angleTo(char.dir) * R).toFixed(2)} units`);
  for (const [key, ix, iz, label, limit] of [
    ['KeyD', 1, 0, '90deg turn', 0.55],
    ['KeyS', 0, -1, '180deg turn, no moonwalk stall', 0.75]]) {
    setChar(start, new THREE.Vector3(0, 0, -1));
    input.keys.KeyW = true;
    run(3);
    delete input.keys.KeyW;
    input.keys[key] = true;
    let tHead = null;
    run(3, i => {
      const wish = input.desiredDir(ix, iz, char.dir, char.heading);
      if (tHead === null && char.heading.angleTo(wish) < 0.087) {
        tHead = (i + 1) * DT;
      }
    });
    check(label, tHead !== null && tHead < limit &&
      char.vel.length() > 2.0,
      `heading within 5deg in ${tHead && tHead.toFixed(2)}s`);
  }
  // Render interpolation: step-distance variance at 144Hz was
  // CV 0.45 with quantised physics states; interpolated it is
  // smooth, and end positions agree across frame rates.
  const ends = {};
  for (const fps of [30, 60, 120, 144]) {
    setChar(start, new THREE.Vector3(0, 0, -1));
    input.keys.KeyW = true;
    let acc = 0;
    const pos = [];
    for (let f = 0; f < fps * 6; f++) {
      const adv = movement.advanceAccumulator(acc, 1 / fps);
      acc = adv.acc;
      for (let i = 0; i < adv.steps; i++) {
        charMod.snapshotPrev();
        moveCharacter(DT);
      }
      charMod.placeCharacter(1 / fps, true, acc / DT);
      pos.push(char.group.position.clone());
    }
    ends[fps] = pos[pos.length - 1];
    if (fps === 144) {
      const dists = pos.slice(1).map((p, i) =>
        p.distanceTo(pos[i])).slice(288);
      const mean = dists.reduce((a, b) => a + b, 0) / dists.length;
      const sd = Math.sqrt(dists.reduce((a, b) =>
        a + (b - mean) ** 2, 0) / dists.length);
      // Quantisation signature is zero and double steps
      // (CV 0.45, min 0 before). Terrain radius legitimately
      // varies the 3D step on this route, so CV gets room.
      check('144Hz render steps interpolated, no quantisation',
        sd / mean < 0.1 && Math.min(...dists) > mean * 0.7,
        `CV ${(sd / mean).toFixed(3)}, min ${Math.min(...dists).toFixed(4)}, max ${Math.max(...dists).toFixed(4)}, mean ${mean.toFixed(4)}`);
    }
  }
  const spread = Math.max(...[30, 60, 120, 144].map(f =>
    ends[f].distanceTo(ends[60])));
  check('same route end at 30/60/120/144fps', spread < 0.02,
    `spread ${spread.toFixed(4)} units`);
  // Wall: animation speed is post-collision ground speed.
  setChar(start, new THREE.Vector3(0, 0, -1));
  const houseDir = char.dir.clone()
    .addScaledVector(char.heading, 0.35).normalize();
  S.colliders = [{ dir: houseDir, kind: 'house', spin: 0,
    halfW: 2.285, halfD: 1.895, radius: 0.297 }];
  input.keys.KeyW = true;
  run(2);
  const wallStart = char.dir.clone();
  run(1);
  const actual = wallStart.angleTo(char.dir) * R;
  // Head-on he creeps, diagonal he slides: either way the
  // pose amount must read the ground speed he actually got.
  check('wall contact anim matches actual ground speed',
    Math.abs(char.moveAmt * 2.2 - actual) < 0.15,
    `actual ${actual.toFixed(2)} u/s, moveAmt ${char.moveAmt.toFixed(2)}`);
  S.colliders = [];
  // Source wiring: no lock, alpha through main, no clutter back.
  const inputSrc = readFileSync(
    new URL('../src/input.js', import.meta.url), 'utf8');
  const mainSrc = readFileSync(
    new URL('../src/main.js', import.meta.url), 'utf8');
  const rootHtml4 = readFileSync(
    new URL('../../../index.html', import.meta.url), 'utf8');
  const projHtml4 = readFileSync(
    new URL('../index.html', import.meta.url), 'utf8');
  check('no direction lock, interpolation wired in main',
    !inputSrc.includes('lockedDir') &&
    mainSrc.includes('snapshotPrev()') &&
    mainSrc.includes('placeCharacter(dt, moving, alpha)') &&
    mainSrc.includes('updateCamera(dt, time, alpha)'));
// Rounded-world frame: same screen movement everywhere.
  // Walk W/A/D/S from many positions and orientations; input
  // direction in the camera tangent frame, surface speed and
  // camera offset geometry must not depend on where he is.
  {
    let maxAngleErr = 0, minSpeed = 9, maxSpeed = 0;
    let maxRoll = 0, maxPitchErr = 0, maxDistErr = 0;
    const dirs = [];
    for (let i = 0; i < 24; i++) {
      const y = 1 - (i / 23) * 2, r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      dirs.push(new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)));
    }
    for (const startDir of dirs) {
      for (const [key, ix, iz] of [['KeyW',0,1],['KeyD',1,0],
          ['KeyS',0,-1],['KeyA',-1,0]]) {
        setChar(startDir, new THREE.Vector3(0, 0, -1));
        S.colliders = [];
        input.keys[key] = true;
        run(4); // settle to top speed, wherever this is
        const f0 = movement.tangentFrame(char.dir, S.camHeading);
        const p0 = char.dir.clone();
        const off0 = movement.cameraOffsetInFrame(f0, 0, 0.74, 10.8);
        run(2);
        const f1 = movement.tangentFrame(char.dir, S.camHeading);
        // Travel direction in the start camera frame.
        const travel = char.dir.clone().addScaledVector(p0,
          -char.dir.dot(p0)).normalize();
        const want = movement.wishDir(ix, iz, p0, f0.forward, f0.forward);
        maxAngleErr = Math.max(maxAngleErr,
          travel.angleTo(want) * 180 / Math.PI);
        const surf = movement.surfaceDisplacement(
          p0.angleTo(char.dir), R + Math.max(planet.heightAt(char.dir), 0));
        minSpeed = Math.min(minSpeed, surf / 2);
        maxSpeed = Math.max(maxSpeed, surf / 2);
        // Camera geometry in frame: roll is right dot up,
        // pitch from offset dot up, dist is offset length.
        const off1 = movement.cameraOffsetInFrame(f1, 0, 0.74, 10.8);
        maxRoll = Math.max(maxRoll,
          Math.abs(f1.right.dot(f1.up)));
        maxPitchErr = Math.max(maxPitchErr, Math.abs(
          Math.asin(off1.clone().normalize().dot(f1.up)) - 0.74));
        maxDistErr = Math.max(maxDistErr,
          Math.abs(off1.length() - 10.8), Math.abs(off0.length() - 10.8));
        delete input.keys[key];
      }
    }
    check('round frame: input angle same at 24 positions x WASD',
      maxAngleErr < 6, `max err ${maxAngleErr.toFixed(2)}deg`);
    check('round frame: surface speed same everywhere',
      minSpeed > 1.9 && maxSpeed < 2.45,
      `${minSpeed.toFixed(2)}..${maxSpeed.toFixed(2)} u/s`);
    check('round frame: camera roll/pitch/dist constant',
      maxRoll < 1e-9 && maxPitchErr < 1e-9 && maxDistErr < 1e-9,
      `roll ${maxRoll.toExponential(1)} pitchErr ${maxPitchErr.toExponential(1)}`);
    check('surface angle step compensates height and slope',
      Math.abs(movement.surfaceDisplacement(
        movement.surfaceAngleStep(2.2, 1, 11, 0.5), 11, 0.5) - 2.2) < 1e-9 &&
      movement.surfaceAngleStep(2.2, 1, 11, 0) <
        movement.surfaceAngleStep(2.2, 1, 10, 0));
    const planetSrc = readFileSync(
      new URL('../src/planet.js', import.meta.url), 'utf8');
    const charSrc = readFileSync(
      new URL('../src/character.js', import.meta.url), 'utf8');
    check('round frame wired, current behind query only',
      movement.ROUND_MOVEMENT === true &&
      planetSrc.includes('ROUND_MOVEMENT') &&
      charSrc.includes('surfaceAngleStep') &&
      !rootHtml4.includes('movement=current'));
  }
  // Camera auto-follow behind heading, 31 Dec 2026. The
  // round frame alone left the camera independent, so the
  // screen moved a different way from his face after a
  // strafe, S turn or drag. Follow swings the bearing in
  // the tangent frame; the wish anchor keeps held inputs
  // on straight paths while it swings.
  {
    const upF = new THREE.Vector3(0, 1, 0);
    for (const [deg, limit] of [[90, 1.6], [180, 2.4]]) {
      const heading = new THREE.Vector3(0, 0, -1);
      const camH = heading.clone()
        .applyAxisAngle(upF, deg * Math.PI / 180);
      let yaw = 0, t = 0, capOk = true;
      let err = deg * Math.PI / 180;
      while (Math.abs(err) > 0.087 && t < 5) {
        const prevErr = err;
        const res = movement.followCameraFrame(camH, yaw,
          heading, upF, DT, { rate: movement.CAM_FOLLOW_RATE,
            cap: movement.CAM_FOLLOW_CAP });
        yaw = res.camYaw; err = res.error;
        if (Math.abs(prevErr - err) >
            movement.CAM_FOLLOW_CAP * DT + 1e-9) capOk = false;
        t += DT;
      }
      check(`camera follow ${deg}deg behind heading, capped`,
        t < limit && capOk,
        `${t.toFixed(2)}s to within 5deg`);
    }
    // Dragged yaw unwinds to zero, view ends behind him.
    const heading = new THREE.Vector3(0, 0, -1);
    const camH = heading.clone();
    let yaw = 1.2, err = 1.2;
    for (let i = 0; i < 360; i++) {
      const res = movement.followCameraFrame(camH, yaw,
        heading, upF, DT,
        { rate: movement.CAM_FOLLOW_IDLE_RATE,
          cap: movement.CAM_FOLLOW_IDLE_CAP });
      yaw = res.camYaw; err = res.error;
    }
    check('dragged camYaw eases back behind him',
      Math.abs(yaw) < 0.05 && Math.abs(err) < 0.087,
      `yaw ${yaw.toFixed(3)}, err ${(err * 180 / Math.PI).toFixed(1)}deg`);
    check('drag override pauses follow, then releases',
      !movement.cameraFollowActive({ overrideT: 1 }) &&
      movement.cameraFollowActive({ overrideT: 0 }) &&
      !movement.cameraFollowActive({ sailing: true }));
    // Integration: strafe, S and diagonal held while the
    // camera swings behind travel. Path must stay straight
    // (wish anchor) and view error must settle small.
    const viewError = () => {
      const view = S.camHeading.clone()
        .applyAxisAngle(char.dir, S.camYaw || 0);
      return Math.abs(movement.signedTangentAngle(
        char.heading, view, char.dir)) * 180 / Math.PI;
    };
    const followTick = () => {
      moveCharacter(DT);
      const res = movement.followCameraFrame(S.camHeading,
        S.camYaw, char.heading, char.dir, DT,
        { rate: movement.CAM_FOLLOW_RATE,
          cap: movement.CAM_FOLLOW_CAP });
      S.camYaw = res.camYaw;
    };
    for (const [keys, label, seconds] of [
        [['KeyD'], 'D strafe', 3],
        [['KeyA'], 'A strafe', 3],
        [['KeyS'], 'S turn', 4],
        [['KeyW', 'KeyD'], 'W+D diagonal', 4]]) {
      setChar(start, new THREE.Vector3(0, 0, -1));
      S.colliders = [];
      for (const k of keys) input.keys[k] = true;
      const p0 = char.dir.clone();
      let path = 0, prev = char.dir.clone();
      const n = Math.round(seconds / DT);
      for (let i = 0; i < n; i++) {
        followTick();
        path += prev.angleTo(char.dir);
        prev = char.dir.clone();
      }
      const net = p0.angleTo(char.dir);
      check(`${label}: camera swings behind, path straight`,
        viewError() < 6 && net / path > 0.97,
        `view err ${viewError().toFixed(1)}deg, net/path ${(net / path).toFixed(4)}`);
      for (const k of keys) delete input.keys[k];
    }
    // Full lap holding W with follow: error stays small and
    // framing geometry constant the whole way round.
    setChar(start, new THREE.Vector3(0, 0, -1));
    S.colliders = [];
    input.keys.KeyW = true;
    let maxErr = 0, maxRollF = 0, maxPitchF = 0;
    for (let i = 0; i < Math.round(32 / DT); i++) {
      followTick();
      if (i > 240) {
        maxErr = Math.max(maxErr, viewError());
        const f = movement.tangentFrame(char.dir, S.camHeading);
        const off = movement.cameraOffsetInFrame(f, S.camYaw,
          0.74, 10.8);
        maxRollF = Math.max(maxRollF, Math.abs(f.right.dot(f.up)));
        maxPitchF = Math.max(maxPitchF, Math.abs(
          Math.asin(off.clone().normalize().dot(f.up)) - 0.74));
      }
    }
    delete input.keys.KeyW;
    check('lap with follow: error, roll, pitch constant',
      maxErr < 3 && maxRollF < 1e-9 && maxPitchF < 1e-9,
      `max view err ${maxErr.toFixed(2)}deg over lap`);
    const planetSrc2 = readFileSync(
      new URL('../src/planet.js', import.meta.url), 'utf8');
    const inputSrc2 = readFileSync(
      new URL('../src/input.js', import.meta.url), 'utf8');
    check('follow and drag grace wired, no switcher',
      planetSrc2.includes('followCameraFrame') &&
      planetSrc2.includes('cameraFollowActive') &&
      inputSrc2.includes('CAM_DRAG_GRACE') &&
      inputSrc2.includes('inputHeading') &&
      !rootHtml4.includes('movement=follow'));
  }
  check('Raise, logo, Plant and Rain stay gone',
    [rootHtml4, projHtml4].every(h =>
      !h.includes('>Raise<') && !h.includes('>Plant<') &&
      !h.includes('>Rain<') && !h.includes('id="title"')));
}

/* ---------- bigger world, 1 Jan 2027 ---------- */
{
  const config = await import('../src/config.js');
  const explore = await import('../src/explore.js');
  check('radius 16 default, 13 and 20 behind query only',
    config.R === 16 &&
    config.resolveRadius('?radius=13') === 13 &&
    config.resolveRadius('?radius=20') === 20 &&
    config.resolveRadius('?radius=99') === 16 &&
    config.resolveRadius('') === 16);
  check('physical angles convert by radius',
    Math.abs(config.angleForUnits(4.6) - 4.6 / 16) < 1e-12 &&
    config.scaledCount(130, 300) === 300 &&
    config.scaledCount(14, 34) === 34);

  // Placement across seeds: all eight places, spaced in
  // physical units, standing stones a short walk out,
  // every site on standable ground.
  let allPlaced = true, minGap = 1e9, stonesRange = [1e9, 0];
  let standable = true;
  const biomeNames = new Set();
  for (const seed of [408907, 478606, 202289, 608853,
      466279, 245209, 123456, 999999]) {
    S.seed = seed;
    S.noise = makeNoise(seed);
    S.rand = mulberry32(seed ^ 0x9E3779B9);
    let village = null, bestScore = Infinity;
    for (let i = 0; i < 900; i++) {
      const d = planet.randomDir();
      const h = planet.heightAt(d), sl = planet.slopeAt(d);
      const score = Math.abs(h - 0.38) * 2 + sl;
      if (h > 0.2 && h < 0.6 && sl < 0.35 && score < bestScore) {
        bestScore = score; village = d;
      }
    }
    const placed = explore.placeLandmarks(seed, [village], village);
    if (placed.length !== explore.LANDMARK_COUNT) allPlaced = false;
    for (let i = 0; i < placed.length; i++) {
      biomeNames.add(placed[i].biome);
      if (placed[i].height < -0.05 ||
          planet.slopeAt(placed[i].dir) > 1.0) standable = false;
      for (let j = i + 1; j < placed.length; j++) {
        minGap = Math.min(minGap,
          placed[i].dir.angleTo(placed[j].dir) * R);
      }
    }
    const stones = placed.find(x => x.kind === 'stones');
    if (stones) {
      const d = stones.dir.angleTo(village) * R;
      stonesRange[0] = Math.min(stonesRange[0], d);
      stonesRange[1] = Math.max(stonesRange[1], d);
    }
    // Biome presence on land for this seed.
    for (let i = 0; i < 500; i++) {
      const d = planet.randomDir();
      if (planet.heightAt(d) > 0.05) {
        biomeNames.add(planet.biomeAt(d).name);
      }
    }
  }
  check('eight landmarks placed on every seed', allPlaced);
  check('landmark spacing in physical units', minGap >= 8.5,
    `min gap ${minGap.toFixed(1)} units`);
  check('standing stones a short walk from village',
    stonesRange[0] >= 8 && stonesRange[1] <= 19,
    `${stonesRange[0].toFixed(1)}..${stonesRange[1].toFixed(1)} units`);
  check('landmark sites standable', standable);
  check('biome regions all appear', 
    ['meadow', 'dry', 'lush', 'cold'].every(b => biomeNames.has(b)),
    [...biomeNames].join('/'));

  // Save: seed plus discoveries, per seed, reset, corrupt
  // data falls back clean.
  const store = { data: {},
    getItem(k) { return this.data[k] ?? null; },
    setItem(k, v) { this.data[k] = v; } };
  let save = explore.loadSave(111, store);
  check('empty save for a fresh seed',
    explore.discoveriesFor(save, 111).length === 0);
  explore.recordDiscovery(save, 111, 'standing-stones');
  explore.recordDiscovery(save, 111, 'standing-stones');
  explore.recordDiscovery(save, 222, 'lighthouse');
  explore.writeSave(save, store);
  save = explore.loadSave(111, store);
  check('discoveries persist per seed, no duplicates',
    explore.discoveriesFor(save, 111).join() === 'standing-stones' &&
    explore.discoveriesFor(save, 222).join() === 'lighthouse' &&
    save.seed === 111);
  explore.resetDiscoveries(save, 111);
  explore.writeSave(save, store);
  save = explore.loadSave(222, store);
  check('reset clears one seed, keeps the other',
    explore.discoveriesFor(save, 111).length === 0 &&
    explore.discoveriesFor(save, 222).length === 1);
  store.data[explore.SAVE_KEY] = '{broken json';
  check('corrupt save falls back clean',
    explore.discoveriesFor(explore.loadSave(111, store), 111)
      .length === 0);
  store.data[explore.SAVE_KEY] = JSON.stringify(
    { version: 99, seed: 111, bySeed: { 111: ['lighthouse'] } });
  check('wrong save version falls back clean',
    explore.discoveriesFor(explore.loadSave(111, store), 111)
      .length === 0);

  // Discovery check finds once, counter follows.
  S.seed = 424242;
  S.landmarks = [{ id: 'cove', name: 'The Beach Cove',
    kind: 'cove', dir: new THREE.Vector3(0, 1, 0),
    discover: 5, found: false }];
  S.discoverySave = explore.emptySave(S.seed);
  const far = new THREE.Vector3(1, 0, 0);
  const near = new THREE.Vector3(0.1, 1, 0).normalize();
  check('no discovery from far away',
    explore.checkDiscoveries(far) === null && S.foundCount === 0);
  const foundPlace = explore.checkDiscoveries(near);
  check('discovery fires once and counts',
    !!foundPlace && S.foundCount === 1 &&
    explore.checkDiscoveries(near) === null);

  const rootHtml5 = readFileSync(
    new URL('../../../index.html', import.meta.url), 'utf8');
  const projHtml5 = readFileSync(
    new URL('../index.html', import.meta.url), 'utf8');
  const exploreSrc = readFileSync(
    new URL('../src/explore.js', import.meta.url), 'utf8');
  const charSrc = readFileSync(
    new URL('../src/character.js', import.meta.url), 'utf8');
  check('spawn scoring keeps clear of landmarks',
    charSrc.includes('minLandmark'));
  check('landmarks stay out of seatPlaced nature list',
    !exploreSrc.includes('S.placed.push(group)'));
  check('found counter and reset in both shells, no switcher',
    [rootHtml5, projHtml5].every(h =>
      h.includes('id="found"') && h.includes('Found 0 / 8') &&
      h.includes('id="resetFound"') &&
      h.includes('Reset discoveries') &&
      !h.includes('radiusSwitch') && !h.includes('>13<') &&
      !h.includes('>20<')));
}


/* ---------- biomes and landmarks, 1 Jan 2027 ---------- */
{
  const config = await import('../src/config.js');
  const explore = await import('../src/explore.js');
  const atmosphere = await import('../src/atmosphere.js');
  const scatterMod = await import('../src/scatter.js');
  // Ground palette: four biomes read apart at same height.
  const ground = name => atmosphere.terrainColour(
    0.4, 0.1, 0.5, { [name]: 1 });
  const meadow = ground('meadow'), dryG = ground('dry'),
    lushG = ground('lush'), coldG = ground('cold');
  check('biome ground tones read apart',
    meadow[1] > meadow[0] + 0.1 && dryG[0] > dryG[2] + 0.3 &&
    lushG[1] < meadow[1] - 0.15 && coldG[2] >= coldG[0] &&
    coldG[0] > 0.75,
    `meadow ${meadow.map(v => v.toFixed(2))} dry ` +
    `${dryG.map(v => v.toFixed(2))} lush ` +
    `${lushG.map(v => v.toFixed(2))} cold ` +
    `${coldG.map(v => v.toFixed(2))}`);
  check('config and atmosphere palettes agree',
    config.BIOME_COL.meadow[0] === '#79B657' &&
    config.BIOME_COL.dry[1] === '#C48B4A' &&
    config.BIOME_COL.lush[0] === '#3E7D4E' &&
    config.BIOME_COL.cold[1] === '#B9CED8');
  const wsum = atmosphere.biomeWeights(
    { dry: 0.4, lush: 0.2, cold: 0.1, meadow: 0.6 });
  check('biome weights normalise',
    Math.abs(wsum.meadow + wsum.dry + wsum.lush +
      wsum.cold - 1) < 1e-9);
  check('particle visible counts capped 40 to 90',
    ['meadow', 'dry', 'lush', 'cold'].every(name => {
      const n = planet.particleVisibleFor({ [name]: 1 });
      return n >= 40 && n <= 90;
    }) && config.PARTICLE_CAP === 90,
    ['meadow', 'dry', 'lush', 'cold'].map(name =>
      planet.particleVisibleFor({ [name]: 1 })).join('/'));
  // Snow drops low in cold country, shore stays sand.
  const coldSnow = atmosphere.terrainColour(
    0.75, 0.1, 0.5, { cold: 1 });
  const meadowHigh = atmosphere.terrainColour(
    0.75, 0.1, 0.5, { meadow: 1 });
  check('snow line drops in cold country',
    coldSnow[0] > meadowHigh[0] + 0.25,
    `cold ${coldSnow[0].toFixed(2)} meadow ` +
    `${meadowHigh[0].toFixed(2)}`);
  // Species silhouettes and placed clear-radius tags.
  const scatterSrc2 = readFileSync(
    new URL('../src/scatter.js', import.meta.url), 'utf8');
  check('biome species in scatter source',
    ["kind: 'pine'", "kind: 'lush'", "kind: 'drytree'",
     "kind = 'fern'", "kind = 'shard'"].every(k =>
      scatterSrc2.includes(k)));
  check('placed clearRadius tags ported',
    scatterSrc2.includes('clearRadius: 0.16') &&
    scatterSrc2.includes('clearRadius: 0.42 * scale') &&
    scatterSrc2.includes('clearRadius: 0.55 * scale') &&
    scatterMod.makeTree(2).userData.clearRadius === 1.1);
  // Placement guarantee, grounding and orientation.
  let reportOk = true, groundingOk = true, orientOk = true;
  for (const seed of [408907, 478606, 202289, 608853,
      466279, 123456, 777001, 31337]) {
    S.seed = seed;
    S.noise = makeNoise(seed);
    S.rand = mulberry32(seed ^ 0x9E3779B9);
    const village = planet.findLand(0.2, 0.6, 0.4, 900);
    const placed = explore.placeLandmarks(seed, [village],
      village);
    if (!placed.report || placed.report.placed !== 8 ||
        placed.length !== 8) reportOk = false;
    for (const place of placed) {
      const heading = explore.headingForLandmark(
        place.kind, place.dir, village);
      const ground2 = explore.footprintGrounding(
        place.dir, heading,
        explore.LANDMARK_APRONS[place.kind]);
      if (!(ground2.samples >= 40 &&
          Number.isFinite(ground2.range) &&
          ground2.lift <= 0.02 && ground2.lift >= -0.31 &&
          explore.LANDMARK_APRONS[place.kind] >= 2.4 &&
          explore.LANDMARK_APRONS[place.kind] <= 3.6)) {
        groundingOk = false;
      }
      if ((place.kind === 'waterfall' || place.kind === 'cave') &&
          heading.dot(explore.downhillDir(place.dir)) < 0.9) {
        orientOk = false;
      }
      if ((place.kind === 'dock' || place.kind === 'cove') &&
          heading.dot(explore.waterDir(place.dir)) < 0.9) {
        orientOk = false;
      }
      if (place.kind === 'lighthouse' &&
          heading.dot(explore.waterDir(place.dir)) > -0.9) {
        orientOk = false;
      }
    }
  }
  check('placement guaranteed with report, eight seeds',
    reportOk);
  check('footprint grounding sampled, lift clamped',
    groundingOk);
  check('landmarks orient to slope and shore', orientOk);
  // Full build in the stub: meshes, colliders, occluders,
  // animation registry, report.
  S.seed = 408907;
  S.noise = makeNoise(S.seed);
  S.rand = mulberry32(S.seed ^ 0x9E3779B9);
  S.world = new THREE.Group();
  S.houses = []; S.colliders = []; S.cameraOccluders = [];
  S.instanced = []; S.placed = []; S.landmarkAnims = [];
  const village2 = planet.findLand(0.2, 0.6, 0.4, 900);
  const built = explore.buildLandmarks(S.seed, village2);
  const animTypes = new Set(S.landmarkAnims.map(a => a.type));
  check('landmarks build with colliders and occluders',
    built.length === 8 && S.colliders.length >= 40 &&
    S.cameraOccluders.length >= 15 &&
    built.every(l => l.meshes >= 8 && l.colliders >= 3),
    `${S.colliders.length} colliders, ` +
    `${S.cameraOccluders.length} occluders, meshes ` +
    built.map(l => l.meshes).join('/'));
  check('landmark animation registry complete',
    ['beam', 'fall', 'fireflies', 'sparkle', 'lamp', 'mist',
     'flag'].every(t => animTypes.has(t)),
    [...animTypes].join('/'));
  check('build report reaches state',
    !!S.landmarkReport && S.landmarkReport.placed === 8);
  // Marker in ui source, no switcher anywhere.
  const uiSrc = readFileSync(
    new URL('../src/ui.js', import.meta.url), 'utf8');
  check('marker biomes-landmarks in ui, no switcher',
    uiSrc.includes("BUILD_MARKER = 'biomes-landmarks'") &&
    !uiSrc.includes('Switch') && !uiSrc.includes('switcher'));
}


console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
