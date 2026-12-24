// harness.mjs: run the pure modules in Node and measure.
// No three.js, no DOM. Run: node tests/harness.mjs
import { makeTerrain } from '../src/height.js';
import { createMover, stepMover, jump, inputDirection } from '../src/movement.js';
import { neededChunks, diffChunks } from '../src/chunks.js';
import { skyAt, sunDirection } from '../src/sky.js';
import { createWeather, stepWeather, toggleRain } from '../src/weather.js';
import { createToolState, useTool } from '../src/tools.js';
import { keyVector } from '../src/input.js';
import { CHUNK, RADIUS } from '../src/config.js';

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
// Dragging the camera while holding W steers by the drag only.
{
  const m = createMover(0, 0);
  for (let i = 0; i < 60; i++) stepMover(m, { ix: 0, iz: 1 }, 0, 0, 1 / 60, flat);
  const before = [m.dirX, m.dirZ];
  stepMover(m, { ix: 0, iz: 1 }, 0.5, 0.5, 1 / 60, flat);
  const turned = Math.acos(Math.min(1, before[0] * m.dirX + before[1] * m.dirZ));
  check('camera drag steers held direction', Math.abs(turned - 0.5) < 0.01,
    `turned=${turned.toFixed(3)} rad for 0.5 rad drag`);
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
    night.moonIntensity > 0.9 && night.hemiIntensity > 0.65 && night.sky[2] > 0.25 &&
    day.sunIntensity > 2.4 && day.starOpacity === 0 && night.starOpacity > 0.9,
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
  const planted = useTool(tools, w2, 5, 5, 1.5);
  const wetPlant = useTool(tools, w2, 5, 5, -0.4);
  tools.tool = 'flag';
  const flag = useTool(tools, w2, 6, 6, 1.5);
  tools.tool = 'rain';
  const rain = useTool(tools, w2, 0, 0, 1.5);
  check('tools act', !!planted.plantAt && !wetPlant.plantAt && !!flag.flagAt &&
    tools.planted === 1 && tools.flags === 1 && w2.phase === 'gathering',
    `plant="${planted.caption}" rain="${rain.caption}"`);
  const cleared = toggleRain(w2);
  check('rain tool toggles back', cleared === 'clearing' && w2.phase === 'clearing');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
