// harness.mjs: run the pure modules in Node and measure.
// No three.js, no DOM. Run: node tests/harness.mjs
import { makeTerrain } from '../src/height.js';
import { createMover, stepMover, jump, inputDirection, createStepper, advanceStepper, createCameraSpring, stepCameraSpring } from '../src/movement.js';
import { neededChunks, diffChunks } from '../src/chunks.js';
import { skyAt, sunDirection } from '../src/sky.js';
import { createWeather, stepWeather, toggleRain } from '../src/weather.js';
import { createToolState, applyTool, rainLit, TOOLS } from '../src/tools.js';
import { keyVector } from '../src/input.js';
import { CHUNK, RADIUS, DAY_SECONDS, SNOW_Y, PLANT_REPEAT, CAM_DIST, CAM_MIN, CAM_MAX } from '../src/config.js';
import { readFileSync } from 'node:fs';
import { COLOURS, PROPORTIONS } from '../../../shared/character-spec.js';
import { poseAngles, blendedAngles, blinkScale, poseTargets, blendPose } from '../../../shared/traveller3d.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  ' + detail : ''));
  ok ? pass++ : fail++;
};
const terrain = makeTerrain(481516);
const flat = () => 1;

// --- W held: straight line, no circling, any camera offset ---
for (const camYaw of [0, 0.6, -1.2, 2.4]) {
  const m = createMover(0, 0);
  const dt = 1 / 60;
  let path = 0, px = 0, pz = 0;
  for (let i = 0; i < 600; i++) {           // 10 seconds of W
    stepMover(m, { ix: 0, iz: 1 }, camYaw, 0, dt, terrain.heightAt);
    path += Math.hypot(m.x - px, m.z - pz); px = m.x; pz = m.z;
  }
  const net = Math.hypot(m.x, m.z);
  const [dx, dz] = inputDirection(0, 1, camYaw);
  const along = m.x * dx + m.z * dz;
  check(`W straight camYaw=${camYaw}`, net / path > 0.999 && along > 38,
    `net/path=${(net / path).toFixed(4)} travelled=${net.toFixed(1)}m heading=${m.heading.toFixed(2)}`);
}
// Same at 30 and 144 fps: frame rate must not change the walk.
for (const fps of [30, 144]) {
  const m = createMover(0, 0);
  for (let i = 0; i < fps * 10; i++)
    stepMover(m, { ix: 0, iz: 1 }, 0.6, 0, 1 / fps, terrain.heightAt);
  check(`W distance at ${fps}fps`, Math.abs(Math.hypot(m.x, m.z) - 41.4) < 1.2,
    `travelled=${Math.hypot(m.x, m.z).toFixed(1)}m`);
}
// A is left, D is right, with camera at yaw 0 looking -z.
{
  const a = createMover(0, 0), d = createMover(0, 0);
  for (let i = 0; i < 120; i++) {
    stepMover(a, keyVector(new Set(['KeyA'])), 0, 0, 1 / 60, flat);
    stepMover(d, keyVector(new Set(['KeyD'])), 0, 0, 1 / 60, flat);
  }
  check('A left, D right', a.x < -6 && d.x > 6, `A x=${a.x.toFixed(1)} D x=${d.x.toFixed(1)}`);
}
// Dragging the camera while holding W steers by the drag only:
// the target direction turns the full drag amount at once, the
// walked direction eases after it.
{
  const m = createMover(0, 0);
  for (let i = 0; i < 60; i++) stepMover(m, { ix: 0, iz: 1 }, 0, 0, 1 / 60, flat);
  const before = [m.tDirX, m.tDirZ];
  stepMover(m, { ix: 0, iz: 1 }, 0.5, 0.5, 1 / 60, flat);
  const turned = Math.acos(Math.min(1, before[0] * m.tDirX + before[1] * m.tDirZ));
  check('camera drag steers held direction', Math.abs(turned - 0.5) < 0.01,
    `target turned=${turned.toFixed(3)} rad for 0.5 rad drag`);
}
// Held stick sweep, never released: up -> right -> down -> left
// -> up over 4 seconds. The target must follow the stick the
// whole way round and the walked direction and heading after it.
// Regression for 28 Dec: the old capture only recaptured on a
// >0.35 input jump between steps, so a thumb sweep never turned.
{
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  for (const fps of [30, 60, 120]) {
    const m = createMover(0, 0);
    const camYaw = 0.6, dt = 1 / fps;
    let maxTargetErr = 0, maxDirErr = 0, quarterErr = [];
    const steps = fps * 4;
    for (let i = 0; i <= steps; i++) {
      const th = (i / steps) * Math.PI * 2;   // 0 up, + clockwise
      const input = { ix: Math.sin(th), iz: Math.cos(th) };
      stepMover(m, input, camYaw, 0, dt, flat);
      const [dx, dz] = inputDirection(input.ix, input.iz, camYaw);
      const want = Math.atan2(dx, dz);
      maxTargetErr = Math.max(maxTargetErr,
        Math.abs(wrap(Math.atan2(m.tDirX, m.tDirZ) - want)));
      if (i > fps / 2) maxDirErr = Math.max(maxDirErr,
        Math.abs(wrap(Math.atan2(m.dirX, m.dirZ) - want)));
      if (i % (steps / 4) === 0 && i > 0)
        quarterErr.push(Math.abs(wrap(m.heading - want)));
    }
    check(`held stick sweep turns at ${fps}fps`,
      maxTargetErr < 0.01 && maxDirErr < 0.35 &&
      Math.max(...quarterErr) < 0.6,
      `target err=${(maxTargetErr * 180 / Math.PI).toFixed(1)}deg ` +
      `walked err max=${(maxDirErr * 180 / Math.PI).toFixed(0)}deg ` +
      `heading err at quarters=${quarterErr.map(e => (e * 180 / Math.PI).toFixed(0)).join('/')}deg`);
  }
  // Sweep and hold each direction: velocity ends up pointing
  // where the stick points, without ever releasing.
  const m = createMover(0, 0);
  const camYaw = 0.6;
  let px = 0, pz = 0, worst = 0;
  for (let q = 0; q < 4; q++) {
    const th = q * Math.PI / 2;
    // Sweep to this direction over 0.5s, then hold 1s.
    for (let i = 0; i < 60; i++) {
      const a = th - Math.PI / 2 + (i / 60) * Math.PI / 2;
      const ang = q === 0 ? 0 : a;
      stepMover(m, { ix: Math.sin(ang), iz: Math.cos(ang) }, camYaw, 0, 1 / 120, flat);
    }
    px = m.x; pz = m.z;
    for (let i = 0; i < 120; i++)
      stepMover(m, { ix: Math.sin(th), iz: Math.cos(th) }, camYaw, 0, 1 / 120, flat);
    const [dx, dz] = inputDirection(Math.sin(th), Math.cos(th), camYaw);
    const vx = m.x - px, vz = m.z - pz;
    const err = Math.acos(Math.min(1,
      (vx * dx + vz * dz) / (Math.hypot(vx, vz) || 1)));
    worst = Math.max(worst, err);
  }
  check('sweep then hold walks each direction', worst < 0.05,
    `worst velocity err=${(worst * 180 / Math.PI).toFixed(1)}deg over up/right/down/left`);
  // Magnitude proportional, deadzone and release stop.
  const speeds = {};
  for (const mag of [0.1, 0.3, 0.56, 1]) {
    const mm = createMover(0, 0);
    for (let i = 0; i < 240; i++)
      stepMover(mm, { ix: 0, iz: mag }, 0, 0, 1 / 120, flat);
    speeds[mag] = mm.speed;
  }
  check('stick magnitude proportional, deadzone stops',
    speeds[0.1] === 0 && speeds[0.3] > 0.6 && speeds[0.3] < 1.1 &&
    Math.abs(speeds[0.56] - 2.1) < 0.15 && Math.abs(speeds[1] - 4.2) < 0.05,
    Object.entries(speeds).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(' '));
  const mr = createMover(0, 0);
  for (let i = 0; i < 120; i++) stepMover(mr, { ix: 0, iz: 1 }, 0, 0, 1 / 120, flat);
  for (let i = 0; i < 240; i++) stepMover(mr, { ix: 0, iz: 0 }, 0, 0, 1 / 120, flat);
  check('release stops', mr.speed === 0 && !mr.moving, `speed=${mr.speed}`);
}
// Jump lands back on the heightfield.
{
  const m = createMover(3, -4);
  m.y = terrain.heightAt(3, -4);
  jump(m);
  let peak = 0;
  for (let i = 0; i < 180 && !m.grounded; i++) {
    stepMover(m, { ix: 0, iz: 0 }, 0, 0, 1 / 60, terrain.heightAt);
    peak = Math.max(peak, m.y);
  }
  check('jump lands', m.grounded && Math.abs(m.y - terrain.heightAt(m.x, m.z)) < 1e-9,
    `peak above ground=${(peak - terrain.heightAt(3, -4)).toFixed(2)}m`);
}

// --- Chunks: constant count, recycling while walking far ---
{
  let live = new Set();
  let built = 0, recycled = 0, maxLive = 0;
  const m = createMover(0, 0);
  for (let i = 0; i < 60 * 180; i++) {      // 3 minutes north-east
    stepMover(m, { ix: 0.4, iz: 1 }, 0.3, 0, 1 / 60, terrain.heightAt);
    if (i % 20 === 0) {
      const needed = neededChunks(m.x, m.z);
      const diff = diffChunks(live, needed);
      built += diff.build.length; recycled += diff.recycle.length;
      live = needed; maxLive = Math.max(maxLive, live.size);
    }
  }
  const expect = (RADIUS * 2 + 1) ** 2;
  check('chunk count flat over long walk', maxLive === expect && live.size === expect,
    `live=${live.size} expected=${expect} built=${built} recycled=${recycled} walked=${m.distance.toFixed(0)}m`);
  check('chunks recycle', recycled > 150, `recycled=${recycled}`);
}

// --- Height: consistency, borders, range, water share ---
{
  let min = 1e9, max = -1e9, wet = 0, total = 0, maxBorderStep = 0;
  for (let x = -400; x <= 400; x += 4) for (let z = -400; z <= 400; z += 4) {
    const h = terrain.heightAt(x, z);
    min = Math.min(min, h); max = Math.max(max, h);
    if (h < 0) wet++;
    total++;
  }
  // Sample either side of chunk borders: the function is shared,
  // so steps should be tiny (no seams between chunk meshes).
  for (let b = -5; b <= 5; b++) for (let z = -200; z <= 200; z += 7) {
    const x = b * CHUNK;
    maxBorderStep = Math.max(maxBorderStep,
      Math.abs(terrain.heightAt(x - 0.01, z) - terrain.heightAt(x + 0.01, z)));
  }
  const again = makeTerrain(481516);
  check('height deterministic', again.heightAt(37.5, -12.25) === terrain.heightAt(37.5, -12.25));
  check('height range and ponds', min < -0.5 && max > 7.5 && wet / total > 0.03 && wet / total < 0.35,
    `min=${min.toFixed(2)} max=${max.toFixed(2)} below water=${(wet / total * 100).toFixed(1)}%`);
  check('no chunk border seams', maxBorderStep < 0.01, `max step=${maxBorderStep.toFixed(4)}m`);
  const snow = terrain.colourAt(0, 0, 9.5, 0.1, 0.5);
  const sand = terrain.colourAt(0, 0, 0.1, 0.05, 0.5);
  check('snow and sand colours', snow[0] > 0.9 && sand[0] > 0.75 && sand[2] < 0.7,
    `snow=[${snow.map(v => v.toFixed(2))}] sand=[${sand.map(v => v.toFixed(2))}]`);
}

// --- Sky: continuous through dusk and dawn, readable night ---
{
  let maxStep = 0, prev = skyAt(-1);
  for (let e = -0.99; e <= 1; e += 0.01) {
    const s = skyAt(e);
    maxStep = Math.max(maxStep,
      Math.abs(s.sky[0] - prev.sky[0]), Math.abs(s.sky[1] - prev.sky[1]),
      Math.abs(s.sky[2] - prev.sky[2]),
      Math.abs(s.sunIntensity - prev.sunIntensity) / 3,
      Math.abs(s.moonIntensity - prev.moonIntensity));
    prev = s;
  }
  const night = skyAt(-0.8), day = skyAt(0.8), dusk = skyAt(0);
  check('sky has no step jumps', maxStep < 0.05, `max step per 0.01 elev=${maxStep.toFixed(3)}`);
  check('night readable, day bright',
    night.moonIntensity > 0.9 && night.hemiIntensity > 0.5 && night.sky[2] > 0.25 &&
    day.sunIntensity > 2.2 && day.sunIntensity <= 2.3 && day.starOpacity === 0 && night.starOpacity > 0.9,
    `night moon=${night.moonIntensity.toFixed(2)} hemi=${night.hemiIntensity.toFixed(2)} dusk day-factor=${dusk.day.toFixed(2)}`);
  const noon = sunDirection(0.5), midnight = sunDirection(0);
  check('sun path', noon[1] > 0.9 && midnight[1] < -0.9,
    `noon elev=${noon[1].toFixed(2)} midnight elev=${midnight[1].toFixed(2)}`);
}

// --- Weather and tools ---
{
  const w = createWeather(() => 0.5);
  let prevI = 0, maxJump = 0, sawRain = false;
  for (let i = 0; i < 60 * 400; i++) {
    stepWeather(w, 1 / 60, () => 0.5);
    maxJump = Math.max(maxJump, Math.abs(w.intensity - prevI));
    prevI = w.intensity;
    if (w.intensity > 0.9) sawRain = true;
  }
  check('weather cycles smoothly', sawRain && maxJump < 0.02,
    `saw full rain=${sawRain} max intensity jump/frame=${maxJump.toFixed(4)}`);

  const tools = createToolState();
  const w2 = createWeather(() => 0.5);
  const planted = applyTool(tools, w2, 'plant', 5, 5, 1.5);
  const wetPlant = applyTool(tools, w2, 'plant', 5, 5, -0.4);
  const flag = applyTool(tools, w2, 'flag', 6, 6, 1.5);
  const rain = applyTool(tools, w2, 'rain', 0, 0, 1.5);
  check('tools act', !!planted.plantAt && !wetPlant.plantAt && !!flag.flagAt &&
    tools.planted === 1 && tools.flags === 1 && w2.phase === 'gathering',
    `plant="${planted.caption}" rain="${rain.caption}"`);
  const cleared = toggleRain(w2);
  check('rain tool toggles back', cleared === 'clearing' && w2.phase === 'clearing');
}

// --- Declutter: immediate tools, menu shell, fixed step, camera ---
{
  check('tool order 1 Plant 2 Rain 3 Flag', TOOLS.join(',') === 'plant,rain,flag', TOOLS.join(','));
  const w3 = createWeather(() => 0.5);
  check('rain lit while gathering', !rainLit(w3) && (applyTool(createToolState(), w3, 'rain', 0, 0, 1), rainLit(w3)));
  const shell = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const inputSrc = readFileSync(new URL('../src/input.js', import.meta.url), 'utf8');
  check('shell has menu, no Use, marker visible',
    shell.includes('id="menuBtn"') && shell.includes('New hills') &&
    shell.includes('How to play') && !shell.includes('useBtn') &&
    !shell.includes('>Use<') &&
    shell.split('endless-hills-stick-2026-12-28').length >= 3);
  check('tool row order in shell',
    shell.indexOf('data-tool="plant"') < shell.indexOf('data-tool="rain"') &&
    shell.indexOf('data-tool="rain"') < shell.indexOf('data-tool="flag"'));
  check('jump and stick touch only, keys hidden on touch',
    css.includes('body.touch #jumpBtn') && css.includes('body.touch #stick') &&
    css.includes('body.touch #tools button .key'));
  check('no E key, M and Escape menu, digit order',
    !inputSrc.includes('KeyE') && inputSrc.includes("'KeyM'") &&
    inputSrc.includes('Escape') &&
    inputSrc.includes("Digit2') hooks.tool('rain')") &&
    inputSrc.includes("Digit3') hooks.tool('flag')"));
  check('day 240, snow line, plant repeat, camera dist',
    DAY_SECONDS === 240 && SNOW_Y === 6.2 && PLANT_REPEAT === 0.3 && CAM_DIST === 10.8);
  // Fixed step: same distance at 30, 60 and 120 fps.
  const dists = [];
  for (const fps of [30, 60, 120]) {
    const m = createMover(0, 0); const s = createStepper();
    for (let i = 0; i < fps * 6; i++)
      advanceStepper(s, 1 / fps, h => stepMover(m, { ix: 0, iz: 1 }, 0, 0, h, flat));
    dists.push(m.distance);
  }
  check('fixed step identical at 30/60/120fps',
    Math.max(...dists) - Math.min(...dists) < 0.02 && Math.abs(dists[0] - 24.69) < 0.1,
    dists.map(d => d.toFixed(2)).join(' / ') + ' m in 6s');
  // Camera spring: converges, clamped, NaN re-snaps, no runaway.
  for (const fps of [30, 60, 120]) {
    const cam = createCameraSpring(30, 20, 30);
    let maxD = 0;
    for (let i = 0; i < fps * 5; i++) {
      stepCameraSpring(cam, [0, 4, 10.8], [0, 1.25, 0], 1 / fps);
      maxD = Math.max(maxD, Math.hypot(cam.x, cam.y - 1.25, cam.z));
    }
    const endD = Math.hypot(cam.x, cam.y - 1.25, cam.z);
    check(`camera spring bounded ${fps}fps`, maxD <= CAM_MAX + 0.01 && endD > CAM_MIN && endD < 11.5,
      `max=${maxD.toFixed(2)} end=${endD.toFixed(2)}`);
  }
  const cam = createCameraSpring(NaN, 0, 0);
  stepCameraSpring(cam, [1, 2, 3], [0, 1, 0], 1 / 60);
  check('camera NaN re-snaps', cam.x === 1 && cam.y === 2 && cam.z === 3);
  // Gradient sky values.
  const day = skyAt(0.9), night = skyAt(-0.9), dusk = skyAt(0);
  const hexOf = c => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  check('gradient sky day zenith and horizon',
    hexOf(day.zenith) === '#6FA8C4' && hexOf(day.horizon) === '#E9DCBB',
    `${hexOf(day.zenith)} to ${hexOf(day.horizon)}`);
  check('sky dusk and night differ, hemi formula',
    hexOf(night.zenith) !== hexOf(day.zenith) && dusk.day > 0.1 && dusk.day < 0.9 &&
    Math.abs(day.hemiIntensity - 0.8) < 0.02 && Math.abs(night.hemiIntensity - 0.55) < 0.02,
    `hemi day=${day.hemiIntensity.toFixed(2)} night=${night.hemiIntensity.toFixed(2)}`);
}

// --- Same traveller: shared spec, canonical poses, no old build ---
{
  check('canonical palette exact',
    COLOURS.brick === '#A63A2A' && COLOURS.ochre === '#C98A1B' &&
    COLOURS.coat === '#3E6B7E' && COLOURS.skin === '#E8C39A' &&
    COLOURS.trousers === '#4A4238' && COLOURS.cream === '#EFE6D4' &&
    COLOURS.canteen === '#2E6E7E');
  check('canonical proportions',
    PROPORTIONS.height === 1.47 && PROPORTIONS.headRadius === 0.22 &&
    PROPORTIONS.scarfTailX === 0.16);
  const jumpPose = poseAngles('jump', 0, 0);
  check('jump pose flared, no superman',
    jumpPose.flareL === -0.88 && jumpPose.flareR === 0.88 &&
    jumpPose.armL === -0.65 && jumpPose.armR === -0.45 &&
    jumpPose.legL === -0.58 && jumpPose.legR === 0.46);
  const walkPose = poseAngles('walk', Math.PI / 2, 0);
  check('walk pose canonical swing',
    Math.abs(walkPose.legL - 0.72) < 1e-9 &&
    Math.abs(walkPose.armL + 0.62) < 1e-9 && walkPose.bob > 0.05);
  check('blink shuts then opens',
    blinkScale(0.07) <= 0.09 && blinkScale(1) === 1);
  const pose = { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 };
  blendPose(pose, poseTargets({ moving: true, sailing: false, sitting: false, grounded: true }), 1 / 60);
  const blended = blendedAngles(pose, 0, 0);
  check('pose weights blend, never snap',
    pose.walk > 0 && pose.walk < 0.2 && Number.isFinite(blended.legL));
  const adapter = readFileSync(new URL('../src/character.js', import.meta.url), 'utf8');
  const builder = readFileSync(new URL('../../../shared/traveller3d.js', import.meta.url), 'utf8');
  check('adapter uses shared traveller, old cone build gone',
    adapter.includes("from '../../../shared/traveller3d.js'") &&
    !adapter.includes('ConeGeometry') && !builder.includes('ConeGeometry') &&
    !adapter.includes('-2.4'));
  check('builder carries identity pieces',
    builder.includes('COLOURS.brick') && builder.includes('COLOURS.ochre') &&
    builder.includes('bedroll') && builder.includes('canteen') &&
    builder.includes('fringe') && builder.includes('smile'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
