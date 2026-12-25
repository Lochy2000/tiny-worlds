// harness.mjs: checks the pure logic in Node. Run: node tests/harness.mjs
import { MU, HORIZON } from '../src/config.js';
import { vec, length, stepBody, energy, circularSpeed, predictPath, mergeBodies, stretchAt } from '../src/physics.js';
import { createSim, throwPlanet, stepSim, muOf, horizonOf, inOrbitCount } from '../src/sim.js';

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log(`ok   ${name} ${detail}`); }
  else { failed++; console.log(`FAIL ${name} ${detail}`); }
}

// 1. Circular orbit stays bounded over many periods.
{
  const r = 14, v = circularSpeed(r, MU);
  const body = { pos: vec(r, 0, 0), vel: vec(0, 0, v) };
  const period = 2 * Math.PI * r / v;
  const e0 = energy(body, MU);
  let minR = r, maxR = r;
  const steps = Math.floor(period * 12 / (1 / 120));
  for (let i = 0; i < steps; i++) {
    stepBody(body, MU, 1 / 120);
    const rr = length(body.pos);
    minR = Math.min(minR, rr); maxR = Math.max(maxR, rr);
  }
  const drift = Math.abs(energy(body, MU) - e0) / Math.abs(e0);
  check('circular orbit bounded 12 periods', minR > 13.5 && maxR < 14.5,
    `r ${minR.toFixed(3)}..${maxR.toFixed(3)}, period ${period.toFixed(1)}s`);
  check('energy drift small', drift < 0.001, `drift ${(drift * 100).toFixed(4)}%`);
}

// 2. Predicted path matches the real path.
{
  const pos = vec(-16, 0, 0), vel = vec(0.8, 0.5, 3.9);
  const predicted = predictPath(pos, vel, MU, HORIZON, 12, 1 / 120);
  const body = { pos: { ...pos }, vel: { ...vel } };
  for (let i = 0; i < 12 * 120; i++) stepBody(body, MU, 1 / 120);
  const end = predicted[predicted.length - 1];
  const gap = length(vec(end.x - body.pos.x, end.y - body.pos.y, end.z - body.pos.z));
  check('prediction matches actual after 12s', gap < 0.05, `gap ${gap.toFixed(4)}`);
}

// 3. Planet thrown at the hole gets eaten and the hole grows.
{
  const sim = createSim();
  throwPlanet(sim, 'rocky', vec(-15, 0.4, 0), vec(5, 0, 0));
  const before = sim.massFactor;
  for (let i = 0; i < 60 * 20 && sim.eaten === 0; i++) stepSim(sim, 1 / 60);
  check('head-on planet eaten', sim.eaten === 1 && sim.planets.length === 0, `eaten ${sim.eaten}`);
  check('hole grew after eating', sim.massFactor > before && horizonOf(sim) > HORIZON,
    `massFactor ${sim.massFactor.toFixed(3)}, horizon ${horizonOf(sim).toFixed(3)}`);
  check('first-feed achievement', sim.achievements.has('first-feed'));
}

// 4. Orbit achievements: first orbit and full loop.
{
  const sim = createSim();
  const r = 13;
  throwPlanet(sim, 'ocean', vec(r, 0, 0), vec(0, 0, circularSpeed(r, muOf(sim))));
  for (let i = 0; i < 60 * 30; i++) stepSim(sim, 1 / 60);
  check('planet still in orbit after 30s', sim.planets.length === 1 && inOrbitCount(sim) === 1);
  check('first-orbit achievement', sim.achievements.has('first-orbit'));
  check('full-loop achievement', sim.achievements.has('full-loop'),
    `swept ${sim.planets[0].angleSwept.toFixed(2)} rad`);
  check('best orbit tracked', sim.bestOrbit > 25, `best ${sim.bestOrbit.toFixed(1)}s`);
}

// 5. Slingshot: hyperbolic pass gains speed at closest approach and escapes.
{
  const sim = createSim();
  // Fast, offset aim: swings round the hole and leaves.
  const p = throwPlanet(sim, 'moon', vec(-40, 6.5, 0), vec(7.5, 0, 0));
  let maxSpeed = 0;
  for (let i = 0; i < 60 * 40 && sim.planets.length; i++) {
    stepSim(sim, 1 / 60);
    if (sim.planets.length) maxSpeed = Math.max(maxSpeed, length(sim.planets[0].vel));
  }
  check('slingshot planet escapes', sim.escaped === 1, `escaped ${sim.escaped}, eaten ${sim.eaten}`);
  check('speed gained at closest approach', maxSpeed > p.throwSpeed * 1.4,
    `thrown ${p.throwSpeed.toFixed(2)}, peak ${maxSpeed.toFixed(2)}, minR ${p.minR.toFixed(2)}`);
  check('slingshot achievement', sim.achievements.has('slingshot'));
}

// 6. Merge conserves momentum.
{
  const a = { pos: vec(0, 0, 0), vel: vec(2, 0, 0), mass: 1, radius: 0.5 };
  const b = { pos: vec(0.6, 0, 0), vel: vec(-1, 1, 0), mass: 2, radius: 0.6 };
  const m = mergeBodies(a, b);
  const px = a.mass * a.vel.x + b.mass * b.vel.x;
  const py = a.mass * a.vel.y + b.mass * b.vel.y;
  check('merge conserves momentum',
    Math.abs(m.mass * m.vel.x - px) < 1e-9 && Math.abs(m.mass * m.vel.y - py) < 1e-9,
    `p (${px}, ${py}) kept`);
  check('merge radius from volume', Math.abs(m.radius - Math.cbrt(0.5 ** 3 + 0.6 ** 3)) < 1e-9);

  const sim = createSim();
  throwPlanet(sim, 'rocky', vec(20, 0, 0), vec(0, 0, circularSpeed(20, MU)));
  throwPlanet(sim, 'moon', vec(20.5, 0.2, 0), vec(0, 0, circularSpeed(20, MU)));
  stepSim(sim, 1 / 60);
  check('overlapping planets merge in sim', sim.planets.length === 1 && sim.achievements.has('merge'));
}

// 7. Feed ten.
{
  const sim = createSim();
  for (let n = 0; n < 10; n++) {
    throwPlanet(sim, 'moon', vec(-14, 0.2 * (n % 3), 0), vec(6, 0, 0));
    for (let i = 0; i < 60 * 15 && sim.planets.length; i++) stepSim(sim, 1 / 60);
  }
  check('feed ten achievement', sim.eaten === 10 && sim.achievements.has('feed-ten'),
    `eaten ${sim.eaten}, horizon ${horizonOf(sim).toFixed(2)}`);
}

// 8. Stretch grows near the horizon, 1 far away.
{
  check('no stretch far away', stretchAt(30, HORIZON) === 1);
  check('strong stretch at horizon', stretchAt(HORIZON, HORIZON) > 3,
    `x${stretchAt(HORIZON, HORIZON).toFixed(2)}`);
}

// 9. Frame-rate independence: same throw at 30fps and 144fps.
{
  function run(fps) {
    const sim = createSim();
    throwPlanet(sim, 'ringed', vec(-15, 0, 0), vec(0.5, 0.4, 3.8));
    for (let i = 0; i < fps * 10; i++) stepSim(sim, 1 / fps);
    return sim.planets[0].pos;
  }
  const a = run(30), b = run(144);
  const gap = length(vec(a.x - b.x, a.y - b.y, a.z - b.z));
  check('same path at 30 and 144fps', gap < 0.02, `gap ${gap.toFixed(4)} after 10s`);
}

// 10. Counters.
{
  const sim = createSim();
  throwPlanet(sim, 'rocky', vec(13, 0, 0), vec(0, 0, circularSpeed(13, MU)));
  throwPlanet(sim, 'moon', vec(-15, 0, 0), vec(6, 0, 0));
  check('thrown counter', sim.thrown === 2);
  for (let i = 0; i < 60 * 12; i++) stepSim(sim, 1 / 60);
  check('one eaten, one in orbit', sim.eaten === 1 && inOrbitCount(sim) === 1,
    `eaten ${sim.eaten}, orbiting ${inOrbitCount(sim)}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
