// harness.mjs: logic checks for Parcel Island. Run with
// node tests/harness.mjs from the project folder. Pure modules
// only: driving, deliveries, secrets, terrain and sky maths.
// The look itself is checked by eyes on the live page.
import { newTrike, stepTrike, resolveCollisions, DRIVE } from '../src/driving.js';
import { newRound, pickup, deliver, applyBanked, tickRound,
  objectiveOf, timeFor } from '../src/deliveries.js';
import { newSecrets, award, secretCount, check, SECRET_DEFS } from '../src/secrets.js';
import { heightAt, surfaceAt, isRoad, roadHeight, QUAY, DOCK } from '../src/terrain.js';
import { skyState, SKY_TARGETS } from '../src/sky.js';
import { HOUSES, DEPOT, RING_R, SPAWN } from '../src/config.js';

let pass = 0, fail = 0;
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name + (detail ? '  ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}
const DT = 1 / 60;
function drive(t, input, seconds, env) {
  for (let i = 0; i < seconds / DT; i++) stepTrike(t, input, DT, env);
  return t;
}

/* ----- driving ----- */
{
  const t = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 1);
  ok('accelerates north', t.z < -4 && Math.abs(t.x) < 0.01,
    'z=' + t.z.toFixed(2) + ' speed=' + t.speed.toFixed(2));
  const t2 = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 12);
  ok('top speed near ' + DRIVE.topSpeed,
    t2.speed > DRIVE.topSpeed * 0.9 && t2.speed <= DRIVE.topSpeed * 1.02,
    'speed=' + t2.speed.toFixed(2));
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
  // Frame rate independence: same run at 30 and 144 fps.
  function runAt(fps) {
    const t = newTrike(0, 0, 0);
    for (let i = 0; i < fps * 4; i++) {
      stepTrike(t, { throttle: 1, steer: 0.4 }, 1 / fps);
    }
    return t;
  }
  const a = runAt(30), b = runAt(144);
  ok('frame rate independent',
    Math.hypot(a.x - b.x, a.z - b.z) < 1.2,
    'gap=' + Math.hypot(a.x - b.x, a.z - b.z).toFixed(3));
  // Water drag slows the trike.
  const wet = drive(newTrike(0, 0, 0), { throttle: 1, steer: 0 }, 6,
    { dragMul: 6, topMul: 0.45, gripMul: 0.6 });
  ok('water drag caps speed', wet.speed < DRIVE.topSpeed * 0.55,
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
  const day = skyState(SKY_TARGETS.day), night = skyState(SKY_TARGETS.night);
  ok('day bright, night windows lit',
    day.day > 0.95 && day.windowGlow < 0.05 &&
    night.day < 0.05 && night.windowGlow > 0.9 &&
    night.starOpacity > 0.8 && night.beamOpacity > 0.25);
  const dusk = skyState(SKY_TARGETS.dusk);
  ok('dusk band glows', dusk.dusk > 0.9 && dusk.horizon[0] > 0.8);
}

console.log('\n' + pass + '/' + (pass + fail) + ' checks passed');
process.exit(fail ? 1 : 0);
