// harness.mjs: logic checks for Parcel Island. Run with
// node tests/harness.mjs from the project folder. Pure modules
// only: driving, deliveries, secrets, terrain and sky maths.
// The look itself is checked by eyes on the live page.
import { newTrike, stepTrike, resolveCollisions, DRIVE } from '../src/driving.js';
import { newRound, pickup, deliver, applyBanked, tickRound,
  objectiveOf, timeFor } from '../src/deliveries.js';
import { newSecrets, award, secretCount, check, SECRET_DEFS } from '../src/secrets.js';
import { heightAt, surfaceAt, isRoad, roadHeight, QUAY, DOCK } from '../src/terrain.js';
import { skyState, sunFaceAtCycle, CYCLE_SECONDS, CYCLE_KEYS }
  from '../src/sky.js';
import { newCamera, stepCamera, pedalAt, solveLeg, CAM }
  from '../src/movement.js';
import { readFileSync } from 'node:fs';
import { HOUSES, DEPOT, RING_R, SPAWN } from '../src/config.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name + (detail ? '  ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}
// Physics steps at a fixed 120 Hz in the game, whatever the
// display rate. The harness steps the same way.
const DT = 1 / 120;
function drive(t, input, seconds, env) {
  for (let i = 0; i < seconds / DT; i++) stepTrike(t, input, DT, env);
  return t;
}

/* ----- driving ----- */
{
  const t = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 1);
  ok('accelerates north', t.z < -2.5 && Math.abs(t.x) < 0.01,
    'z=' + t.z.toFixed(2) + ' speed=' + t.speed.toFixed(2));
  const t2 = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 20);
  ok('top speed settles near 24.4',
    t2.speed > 23.8 && t2.speed < 25,
    'speed=' + t2.speed.toFixed(2));
  // Pull-away timing from the approved preview.
  const t3 = newTrike(0, 0, 0);
  let t20 = null;
  for (let i = 0; i < 120 * 6; i++) {
    stepTrike(t3, { throttle: 1, steer: 0 }, DT);
    if (t20 === null && t3.speed >= 20) t20 = (i + 1) / 120;
  }
  ok('0 to 20 in about 2.8 s', t20 > 2.4 && t20 < 3.1,
    't=' + t20.toFixed(2));
  // A is left: from north, left is west (-x). D is right (+x).
  const left = drive(newTrike(0, 0, 0), { throttle: 1, steer: -1 }, 2);
  const right = drive(newTrike(0, 0, 0), { throttle: 1, steer: 1 }, 2);
  ok('A goes left, D goes right', left.x < -2 && right.x > 2,
    'A x=' + left.x.toFixed(2) + ' D x=' + right.x.toFixed(2));
  ok('headings mirror', Math.abs(left.heading + right.heading) < 0.05,
    'A h=' + left.heading.toFixed(3) + ' D h=' + right.heading.toFixed(3));
  // Reverse: brake then back up, capped.
  const rev = newTrike(0, 0, 0);
  drive(rev, { throttle: 1, steer: 0 }, 2);
  drive(rev, { throttle: -1, steer: 0 }, 4);
  ok('brake then reverse capped',
    rev.speed < 0 && rev.speed >= -DRIVE.reverseTop - 0.5,
    'speed=' + rev.speed.toFixed(2));
  // Drift: handbrake turn holds a bigger slip angle than grip turn.
  function slip(handbrake) {
    const t = newTrike(0, 0, 0);
    drive(t, { throttle: 1, steer: 0 }, 3);
    let max = 0;
    for (let i = 0; i < 1.2 / DT; i++) {
      stepTrike(t, { throttle: 1, steer: 1, handbrake }, DT);
      max = Math.max(max, Math.abs(t.driftAngle));
    }
    return max;
  }
  const gripSlip = slip(false), driftSlip = slip(true);
  ok('handbrake drifts wider than grip', driftSlip > gripSlip + 0.15,
    'grip=' + gripSlip.toFixed(3) + ' drift=' + driftSlip.toFixed(3));
  // Frame rate independence: the game accumulates frame time
  // and steps physics at 120 Hz, so 30, 60 and 120 fps
  // displays run the identical simulation.
  function runAt(fps) {
    const t = newTrike(0, 0, 0);
    let acc = 0;
    for (let frame = 0; frame < fps * 4; frame++) {
      acc += 1 / fps;
      while (acc >= DT) {
        stepTrike(t, { throttle: 1, steer: 0.4 }, DT);
        acc -= DT;
      }
    }
    return t;
  }
  const a = runAt(30), b = runAt(60), c = runAt(120);
  ok('fixed timestep, same run at 30/60/120 fps',
    Math.hypot(a.x - c.x, a.z - c.z) < 0.01 &&
    Math.hypot(b.x - c.x, b.z - c.z) < 0.01,
    'gap30=' + Math.hypot(a.x - c.x, a.z - c.z).toFixed(4));
  // Steering spring reaches 90% in about 0.3 s at any rate.
  for (const fps of [30, 60, 120]) {
    const t = newTrike(0, 0, 0);
    t.vz = -10;
    let t90 = null;
    for (let i = 0; i < fps * 2; i++) {
      stepTrike(t, { throttle: 0, steer: 1 }, 1 / fps);
      if (t90 === null && t.steer >= 0.9) t90 = (i + 1) / fps;
    }
    ok('steering 90% in about 0.3 s at ' + fps + ' fps',
      t90 > 0.24 && t90 < 0.38, 't=' + t90.toFixed(3));
  }
  // Water drag slows the trike.
  const wet = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 8,
    { dragMul: 14, topMul: 0.45, gripMul: 0.55 });
  ok('water drag caps speed', wet.speed < 12,
    'speed=' + wet.speed.toFixed(2));
}

/* ----- collisions ----- */
{
  const t = newTrike(0, 5, 0);
  t.vx = 3; t.vz = -8; // toward a building at origin, angled
  t.x = 1.5; t.z = 3.4;
  const hits = resolveCollisions(t, [{ x: 0, z: 0, r: 3 }]);
  const d = Math.hypot(t.x, t.z);
  ok('collision pushes out', hits === 1 && d >= 3.84, 'd=' + d.toFixed(3));
  const along = t.vx; // sideways part survives: sliding
  ok('collision slides, keeps along-wall speed', along > 0.5,
    'vx=' + along.toFixed(2) + ' vz=' + t.vz.toFixed(2));
  const air = newTrike(0, 3.4, 0);
  air.airborne = true; air.vz = -8;
  ok('airborne skips collision',
    resolveCollisions(air, [{ x: 0, z: 0, r: 3 }]) === 0);
}

/* ----- deliveries ----- */
{
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const round = newRound(rand);
  ok('round starts at depot', objectiveOf(round).label.includes('depot'));
  const target = pickup(round);
  ok('pickup gives addressed house',
    round.phase === 'carrying' && HOUSES.includes(target) &&
    round.timer === round.timerMax && round.timer > 15,
    target.name + ' timer=' + round.timer);
  ok('no double pickup', pickup(round) === null);
  round.timer = 10;
  const res = deliver(round);
  ok('deliver banks combo time',
    res.banked === 4 && round.delivered === 1 && round.streak === 1 &&
    round.phase === 'toDepot', 'banked=' + res.banked);
  pickup(round);
  const applied = applyBanked(round);
  ok('banked time lands on next parcel',
    applied === 4 && round.timer === round.timerMax);
  // Timeout ends the streak but the parcel still counts.
  round.timer = 0.05;
  ok('timeout fires once', tickRound(round, 0.1) === 'timeout' &&
    tickRound(round, 0.1) === null && round.streak === 0);
  deliver(round);
  // Fourth parcel is the keeper special.
  pickup(round); deliver(round);
  const fourth = pickup(round);
  ok('fourth parcel is the keeper',
    round.special && fourth.name.includes('keeper'), fourth.name);
  ok('far houses get more time',
    timeFor(HOUSES[0]) > 20 && timeFor({ x: DEPOT.x, z: DEPOT.z }) === 10);
  // Same house never twice in a row over many pickups.
  const r2 = newRound(rand);
  let prev = null, repeat = false;
  for (let i = 0; i < 60; i++) {
    const t = pickup(r2);
    if (!r2.special && t === prev) repeat = true;
    if (!r2.special) prev = t;
    deliver(r2);
  }
  ok('no repeat house back to back', !repeat);
}

/* ----- secrets ----- */
{
  const s = newSecrets();
  ok('fourteen secrets', SECRET_DEFS.length === 14 && s.total === 14);
  ok('award once only', award(s, 'bell') !== null &&
    award(s, 'bell') === null && secretCount(s) === 1);
  ok('unknown secret refused', award(s, 'nope') === null);
  ok('secret conditions',
    check.cones(12, 12) && !check.cones(11, 12) &&
    check.bigAir(0.9) && !check.bigAir(0.5) &&
    check.drift(0.5, 12) && !check.drift(0.5, 5) &&
    check.splash('water', 8) && !check.splash('quay', 8) &&
    check.night(0.1) && !check.night(0.9) &&
    check.streak5(5) && check.streak10(10) && check.ten(10));
}

/* ----- terrain ----- */
{
  ok('spawn is on the ring road', isRoad(SPAWN.x, SPAWN.z) &&
    Math.abs(heightAt(SPAWN.x, SPAWN.z) - roadHeight(SPAWN.x, SPAWN.z)) < 0.35,
    'h=' + heightAt(SPAWN.x, SPAWN.z).toFixed(2));
  let roadOk = true, worst = 0;
  for (let i = 0; i < 72; i++) {
    const a = i / 72 * Math.PI * 2;
    const x = Math.cos(a) * RING_R, z = Math.sin(a) * RING_R;
    const gap = Math.abs(heightAt(x, z) - roadHeight(x, z));
    worst = Math.max(worst, gap);
    if (!isRoad(x, z) || gap > 0.4) roadOk = false;
  }
  ok('ring road follows terrain all round', roadOk,
    'worst gap=' + worst.toFixed(3));
  ok('quay and dock are decks',
    surfaceAt(0, 50).kind === 'quay' && surfaceAt(0, 50).h === QUAY.h &&
    surfaceAt(0, 62).kind === 'dock' && surfaceAt(0, 62).h === DOCK.h);
  ok('sea is water, village is land',
    surfaceAt(0, 80).kind === 'water' && surfaceAt(0, 0).h > 1);
  let padsOk = true;
  for (const hse of HOUSES) {
    if (heightAt(hse.x, hse.z) < 0.8) padsOk = false;
    if (isRoad(hse.x, hse.z)) padsOk = false;
  }
  ok('houses on dry pads off the road', padsOk);
  ok('lighthouse hill is high', heightAt(-42, -42) > 7,
    'h=' + heightAt(-42, -42).toFixed(2));
}

/* ----- sky ----- */
{
  let maxStep = 0;
  let prev = skyState(-1);
  for (let f = -0.99; f <= 1.001; f += 0.01) {
    const s = skyState(f);
    for (const key of ['zenith', 'horizon', 'fog']) {
      for (let i = 0; i < 3; i++) {
        maxStep = Math.max(maxStep, Math.abs(s[key][i] - prev[key][i]));
      }
    }
    prev = s;
  }
  ok('sky cross-fades, no switch', maxStep < 0.04,
    'max step=' + maxStep.toFixed(4));
  const day = skyState(0.85), night = skyState(-0.8);
  ok('day bright, night windows lit',
    day.day > 0.95 && day.windowGlow < 0.05 &&
    night.day < 0.05 && night.windowGlow > 0.9 &&
    night.starOpacity > 0.8 && night.beamOpacity > 0.25);
  const dusk = skyState(0.02);
  ok('dusk band glows', dusk.dusk > 0.9 && dusk.horizon[0] > 0.8);
}

/* ----- day cycle ----- */
{
  ok('cycle is 270 seconds', CYCLE_SECONDS === 270);
  const at = t => sunFaceAtCycle(t);
  ok('cycle keyframes: morning, midday, golden, dusk, night, dawn',
    Math.abs(at(0) - 0.45) < 0.001 && Math.abs(at(81) - 0.85) < 0.001 &&
    Math.abs(at(135) - 0.28) < 0.001 && Math.abs(at(159) - 0.02) < 0.001 &&
    Math.abs(at(184) + 0.8) < 0.001 && Math.abs(at(232) + 0.8) < 0.001 &&
    Math.abs(at(254) - 0.02) < 0.001 && Math.abs(at(270) - 0.45) < 0.001);
  ok('night holds, then dawn rises',
    at(200) === -0.8 && at(243) > -0.8 && at(243) < 0.02);
  let maxRate = 0;
  for (let t = 0; t < 270; t += 0.5) {
    maxRate = Math.max(maxRate, Math.abs(at(t + 0.5) - at(t)));
  }
  ok('cycle never jumps', maxRate < 0.03,
    'max half-second step=' + maxRate.toFixed(4));
  ok('cycle wraps and survives NaN',
    Math.abs(at(270 + 81) - 0.85) < 0.001 && at(NaN) === 0.45);
}

/* ----- spring camera ----- */
{
  // The bug this guards: a flipped spring sign pushed the
  // camera away exponentially until the screen went black.
  // Start, sit idle 10 s, drive 15 s, at three frame rates.
  for (const fps of [30, 60, 120]) {
    const trike = newTrike(SPAWN.x, SPAWN.z, SPAWN.heading);
    trike.y = heightAt(trike.x, trike.z);
    const cam = newCamera({
      x: trike.x, y: trike.y, z: trike.z, heading: trike.heading,
      vx: 0, vz: 0, speed: 0
    });
    let maxDist = 0, maxLook = 0, maxFov = 0, finite = true;
    const target = () => ({
      x: trike.x, y: trike.y, z: trike.z, heading: trike.heading,
      vx: trike.vx, vz: trike.vz, speed: trike.speed
    });
    for (let frame = 0; frame < fps * 25; frame++) {
      const driving = frame >= fps * 10;
      if (driving) {
        // Fixed-step physics under the frame, as in main.js.
        let acc = 1 / fps;
        while (acc >= DT) {
          stepTrike(trike, { throttle: 1, steer: 0.3 }, DT);
          acc -= DT;
        }
        trike.y = heightAt(trike.x, trike.z);
      }
      stepCamera(cam, target(), 1 / fps, {});
      maxDist = Math.max(maxDist, cam.dist);
      maxLook = Math.max(maxLook, cam.look.lookahead);
      maxFov = Math.max(maxFov, cam.fov);
      finite = finite && [cam.pos.x, cam.pos.y, cam.pos.z]
        .every(Number.isFinite);
    }
    ok('camera bounded start+idle+drive at ' + fps + ' fps',
      finite && maxDist <= CAM.maxDist + 0.001 &&
      maxLook <= CAM.maxLookahead + 0.001 && maxFov < 66,
      'maxDist=' + maxDist.toFixed(2) + ' look=' + maxLook.toFixed(2) +
      ' fov=' + maxFov.toFixed(1));
  }
  // Idle distance is the approved 12.5 m.
  const idle = newCamera({ x: 0, y: 2, z: 0, heading: 0, speed: 0 });
  ok('camera starts framed at 12.5 m', Math.abs(idle.dist - 12.5) < 0.01,
    'dist=' + idle.dist.toFixed(2));
  // A huge frame time is clamped, not a leap.
  const spike = newCamera({ x: 0, y: 2, z: 0, heading: 0, speed: 0 });
  stepCamera(spike, { x: 0, y: 2, z: -5, heading: 0, speed: 5 }, 10, {});
  ok('dt spike clamped', spike.dist <= CAM.maxDist &&
    Number.isFinite(spike.pos.x), 'dist=' + spike.dist.toFixed(2));
  // NaN corruption re-snaps to spawn framing.
  const corrupt = newCamera({ x: 0, y: 2, z: 0, heading: 0, speed: 0 });
  corrupt.pos.x = NaN; corrupt.vel.z = Infinity;
  stepCamera(corrupt, { x: 3, y: 2, z: 4, heading: 1, speed: 0 },
    1 / 60, {});
  ok('NaN camera re-snaps', Number.isFinite(corrupt.pos.x) &&
    Math.abs(corrupt.dist - 12.5) < 0.01,
    'dist=' + corrupt.dist.toFixed(2));
}

/* ----- rider IK ----- */
{
  let lo = 999, hi = 0;
  for (let i = 0; i < 720; i++) {
    const flex = solveLeg(pedalAt(i / 720 * Math.PI * 2, -1)).flexDeg;
    lo = Math.min(lo, flex); hi = Math.max(hi, flex);
  }
  ok('knee flex over a pedal turn', lo > 45 && lo < 58 && hi > 118 && hi < 135,
    'flex ' + lo.toFixed(1) + ' to ' + hi.toFixed(1) + ' degrees');
}

/* ----- decluttered shell ----- */
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const removed = ['data-sky', 'Auto lap', 'id="views"',
    'Start the round', '>Day<', '>Dusk<', '>Night<'];
  ok('no day/night, auto or view buttons in the shell',
    removed.every(text => !html.includes(text)));
  const menu = ['id="menuBtn"', 'Postcard', 'Sound on',
    'Reset trike', 'How to play', 'id="secretList"'];
  ok('one Menu holds postcard, sound, reset, how to play, secrets',
    menu.every(text => html.includes(text)));
  ok('visible build marker in hint and menu',
    (html.match(/parcel-traveller-2026-12-28/g) || []).length >= 3);
}

/* ----- same traveller as every other piece ----- */
{
  const trike = readFileSync(new URL('../src/trike.js', import.meta.url), 'utf8');
  const spec = readFileSync(new URL('../../../shared/character-spec.js',
    import.meta.url), 'utf8');
  const builder = readFileSync(new URL('../../../shared/traveller3d.js',
    import.meta.url), 'utf8');
  ok('rider is the shared traveller build',
    trike.includes("from '../../../shared/traveller3d.js'") &&
    trike.includes('buildTraveller(THREE'));
  ok('scarf is brick, not the old terracotta',
    !trike.includes('#C96F4A') && spec.includes("brick: '#A63A2A'") &&
    builder.includes('COLOURS.brick'));
  ok('canonical hat band, bedroll and face come from the builder',
    builder.includes('COLOURS.ochre') &&
    builder.includes('COLOURS.cream') &&
    builder.includes('blinkScale'));
}

console.log('\n' + pass + '/' + (pass + fail) + ' checks passed');
process.exit(fail ? 1 : 0);
