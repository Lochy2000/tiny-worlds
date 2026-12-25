// harness.mjs: checks the pure logic in Node. Run: node tests/harness.mjs
import { MU, HORIZON, CHARACTER_POS, SOFTENING, STEP, DISC_INNER, DISC_OUTER } from '../src/config.js';
import { fitDistance, discWidthFraction, targetYFor, FOV_DEG } from '../src/framing.js';
import { vec, length, stepBody, energy, circularSpeed, predictPath, mergeBodies, stretchAt, aimSpeed, MAX_STRETCH } from '../src/physics.js';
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
  const steps = Math.floor(period * 12 / STEP);
  for (let i = 0; i < steps; i++) {
    stepBody(body, MU, STEP);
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
  const predicted = predictPath(pos, vel, MU, HORIZON, 12);
  const body = { pos: { ...pos }, vel: { ...vel } };
  for (let i = 0; i < 12 / STEP; i++) stepBody(body, MU, STEP);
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

// 8. Stretch is capped. The old 3.6x turned swing-bys into carrots.
{
  check('no stretch far away', stretchAt(30, HORIZON) === 1);
  check('no stretch outside 0.85 horizon radii',
    stretchAt(HORIZON * 1.86, HORIZON) === 1,
    `x${stretchAt(HORIZON * 1.86, HORIZON).toFixed(3)} at r ${(HORIZON * 1.86).toFixed(2)}`);
  check('stretch capped at horizon',
    Math.abs(stretchAt(HORIZON, HORIZON) - MAX_STRETCH) < 1e-9 && MAX_STRETCH <= 1.32,
    `x${stretchAt(HORIZON, HORIZON).toFixed(2)}`);
  let maxSeen = 0;
  for (let r = HORIZON; r < 30; r += 0.05) maxSeen = Math.max(maxSeen, stretchAt(r, HORIZON));
  check('stretch never exceeds cap', maxSeen <= MAX_STRETCH + 1e-9, `max x${maxSeen.toFixed(3)}`);
}

// 8b. Tight eccentric orbits stay clean ellipses. Softening 0.35 at
// 1/120 precessed about 5.4 degrees per orbit on this pass and
// drifted 6% in energy. Softening 0.08 at 1/240 should be under
// half a degree and well under 1%.
{
  check('softening and step are the tuned values', SOFTENING === 0.08 && STEP === 1 / 240,
    `softening ${SOFTENING}, step 1/${Math.round(1 / STEP)}`);
  const e = 0.7, rp = 2.5;
  const a = rp / (1 - e), ra = a * (1 + e);
  const vApo = Math.sqrt(MU * (2 / ra - 1 / a));
  const body = { pos: vec(ra, 0, 0), vel: vec(0, 0, vApo) };
  const e0 = energy(body, MU);
  const period = 2 * Math.PI * Math.sqrt(a ** 3 / MU);
  let prevPos = { ...body.pos };
  let prevRadialVel = -1;
  const periAngles = [];
  let minR = ra;
  const totalSteps = Math.floor(period * 6.5 / STEP);
  for (let i = 0; i < totalSteps; i++) {
    prevPos = { ...body.pos };
    const r0 = length(body.pos);
    prevRadialVel = (body.pos.x * body.vel.x + body.pos.z * body.vel.z) / r0;
    stepBody(body, MU, STEP);
    const r = length(body.pos);
    minR = Math.min(minR, r);
    const radialVel = (body.pos.x * body.vel.x + body.pos.z * body.vel.z) / r;
    // Periapsis is where radial velocity crosses zero. Interpolate
    // the position at the crossing: at periapsis speed one step is
    // over a degree of angle, so picking the nearest step would
    // quantise the measurement and hide the real precession.
    if (prevRadialVel < 0 && radialVel >= 0 && r < 4) {
      const f = prevRadialVel / (prevRadialVel - radialVel);
      const px = prevPos.x + (body.pos.x - prevPos.x) * f;
      const pz = prevPos.z + (body.pos.z - prevPos.z) * f;
      periAngles.push(Math.atan2(pz, px));
    }
  }
  const drift = Math.abs(energy(body, MU) - e0) / Math.abs(e0);
  let maxPrecess = 0;
  for (let i = 1; i < periAngles.length; i++) {
    let d = Math.abs(periAngles[i] - periAngles[i - 1]) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    maxPrecess = Math.max(maxPrecess, d * 180 / Math.PI);
  }
  check('tight pass reaches periapsis, not eaten', minR > HORIZON && minR < 2.7,
    `minR ${minR.toFixed(2)}, ${periAngles.length} periapsis passes`);
  check('precession under half a degree per orbit',
    periAngles.length >= 5 && maxPrecess < 0.5,
    `max ${maxPrecess.toFixed(3)} deg/orbit over ${periAngles.length - 1} orbits`);
  check('energy drift small on tight pass', drift < 0.01,
    `drift ${(drift * 100).toFixed(3)}% over 6 orbits`);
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

// 11. Framing: the disc fits the width at phone and desktop aspects,
// with margin, and the character projects inside the frame.
{
  const tanV = Math.tan((FOV_DEG * Math.PI / 180) / 2);
  for (const aspect of [0.46, 0.75, 1, 1.78]) {
    const dist = fitDistance(aspect);
    const frac = discWidthFraction(aspect);
    check(`disc fits width at aspect ${aspect}`, frac < 0.85,
      `dist ${dist.toFixed(1)}, disc takes ${(frac * 100).toFixed(0)}% of width`);
  }
  check('portrait camera pulls back', fitDistance(0.46) > fitDistance(1.78) * 1.8,
    `${fitDistance(0.46).toFixed(1)} vs ${fitDistance(1.78).toFixed(1)}`);

  // Project a point the way the camera does: yaw 0.35, pitch 0.26,
  // looking at (0, targetY, 0). NDC inside +-1 is on screen.
  function project(aspect, point) {
    const dist = fitDistance(aspect), ty = targetYFor(aspect);
    const yaw = 0.35, pitch = 0.26, cp = Math.cos(pitch);
    const cam = [dist * cp * Math.sin(yaw), ty + dist * Math.sin(pitch), dist * cp * Math.cos(yaw)];
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const fwd = norm(sub([0, ty, 0], cam));
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const v = sub(point, cam), z = dot(v, fwd);
    return [dot(v, right) / (z * tanV * aspect), dot(v, up) / (z * tanV)];
  }
  for (const aspect of [0.46, 0.75, 1, 1.78]) {
    const [hx, hy] = project(aspect, [0, 0, 0]);
    const [cx, cy] = project(aspect, [CHARACTER_POS.x, CHARACTER_POS.y, CHARACTER_POS.z]);
    check(`hole centred, upper middle at aspect ${aspect}`,
      Math.abs(hx) < 0.01 && hy > 0.03 && hy < 0.45, `ndc (${hx.toFixed(2)}, ${hy.toFixed(2)})`);
    check(`character in frame at aspect ${aspect}`,
      Math.abs(cx) < 0.92 && Math.abs(cy) < 0.92, `ndc (${cx.toFixed(2)}, ${cy.toFixed(2)})`);
  }
}

// 12. Throw scaling: a thumb drag reaches orbit speed.
{
  const r = 13, vc = circularSpeed(r, MU);
  const half = aimSpeed(r * 0.5, r, MU);
  const full = aimSpeed(r, r, MU);
  const small = aimSpeed(r * 0.15, r, MU);
  check('half-radius drag near orbit speed', half > vc * 0.85 && half < vc * 1.15,
    `drag ${(r * 0.5).toFixed(1)} gives ${half.toFixed(2)}, circular ${vc.toFixed(2)}`);
  check('full-radius drag heads for escape', full > vc * 1.25 && full < vc * 1.45,
    `${full.toFixed(2)} vs escape ${(vc * Math.SQRT2).toFixed(2)}`);
  check('short drag is a gentle throw', small > 0 && small < vc * 0.6, small.toFixed(2));
  check('throw speed capped', aimSpeed(500, r, MU) <= 11);
  // And a half-radius tangential throw actually stays in orbit.
  const sim = createSim();
  throwPlanet(sim, 'rocky', vec(r, 0, 0), vec(0, 0, half));
  for (let i = 0; i < 60 * 20; i++) stepSim(sim, 1 / 60);
  check('thumb-drag throw orbits, not eaten', sim.planets.length === 1 && sim.eaten === 0,
    `eaten ${sim.eaten}, orbiting ${inOrbitCount(sim)}`);
}

// 13. Disc field shape at every elevation. Mirrors the shader terms
// in world.js with the streak noise averaged out. The preview
// distorted at mid elevations: the disc collapsed into an eye
// shape with pointed sides. Here the disc outline must stay a true
// ellipse (minor axis scaling with tilt), the arc contour must not
// pinch at the sides, and arc height must fall smoothly as
// elevation rises toward top-down.
{
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function discAlpha(x, y, tilt) {
    const r = Math.hypot(x, y / Math.max(tilt, 0.07));
    let a = sstep(DISC_INNER - 0.12, DISC_INNER + 0.3, r)
      * (1 - sstep(DISC_OUTER * 0.66, DISC_OUTER, r));
    const t = clamp((r - DISC_INNER) / (DISC_OUTER - DISC_INNER), 0, 1);
    a *= clamp(0.3 + 0.9 * 0.5 - t * 0.55, 0, 1); // noise at its mean
    return a;
  }
  function arcAlpha(x, y, tilt) {
    const squash = 1 + (Math.max(tilt, 0.07) - 1) * sstep(0.15, 0.85, tilt);
    const arcR = Math.hypot(x, y / squash);
    const phi = Math.atan2(y, x);
    const profile = Math.exp(-Math.max(arcR - HORIZON, 0) / (HORIZON * 0.40));
    const weight = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(phi)), 1.2);
    const arcTilt = Math.pow(clamp(1.05 - tilt, 0, 1), 1.3);
    return profile * weight * arcTilt * (0.55 + 0.6 * 0.5)
      * (1 - sstep(HORIZON * 1.55, HORIZON * 2.3, arcR));
  }
  // Radius along a ray where a field last crosses a threshold.
  function outerCrossing(field, tilt, theta, thresh) {
    let found = NaN, prev = field(0.01 * Math.cos(theta), 0.01 * Math.sin(theta), tilt);
    for (let r = 0.02; r < 16; r += 0.01) {
      const v = field(r * Math.cos(theta), r * Math.sin(theta), tilt);
      if (prev >= thresh && v < thresh) found = r;
      prev = v;
    }
    return found;
  }
  let prevArcTop = Infinity, arcMonotonic = true;
  const widths = [];
  for (const elev of [0, 20, 40, 60, 90]) {
    const tilt = Math.sin(elev * Math.PI / 180);
    // Disc outline is an ellipse: width fixed, height scales with
    // tilt, diagonal matches the ellipse equation.
    const w = outerCrossing(discAlpha, tilt, 0, 0.1);
    const h = outerCrossing(discAlpha, tilt, Math.PI / 2, 0.1);
    const diag = outerCrossing(discAlpha, tilt, Math.PI / 4, 0.1);
    const ellipseDiag = 1 / Math.sqrt((Math.cos(Math.PI / 4) / w) ** 2
      + (Math.sin(Math.PI / 4) / Math.max(h, 0.01)) ** 2);
    check(`disc outline is an ellipse at ${elev} deg elevation`,
      Math.abs(diag - ellipseDiag) < 0.35,
      `width ${w.toFixed(2)}, height ${h.toFixed(2)}, diag ${diag.toFixed(2)} vs ellipse ${ellipseDiag.toFixed(2)}`);
    widths.push([w, h]);
    // Arc contour at the side (theta 0) stays finite and smooth
    // into neighbouring angles: no pointed pinch.
    const side = outerCrossing(arcAlpha, tilt, 0, 0.06);
    const near = outerCrossing(arcAlpha, tilt, 0.12, 0.06);
    // High up the arc has faded out entirely, which is the point.
    const faded = !Number.isFinite(side) && !Number.isFinite(near);
    check(`arc contour does not pinch at ${elev} deg elevation`,
      faded || (Number.isFinite(side) && Math.abs(side - near) < 0.45),
      faded ? 'arc faded out' : `side ${side.toFixed(2)}, 7 deg up ${near.toFixed(2)}`);
    // Arc height over the top falls as elevation rises.
    const arcTopRaw = outerCrossing(arcAlpha, tilt, Math.PI / 2, 0.06);
    const arcTop = Number.isFinite(arcTopRaw) ? arcTopRaw : 0;
    if (arcTop > prevArcTop + 0.01) arcMonotonic = false;
    prevArcTop = arcTop;
  }
  check('arc height falls smoothly toward top-down', arcMonotonic,
    `top crossing ends at ${prevArcTop.toFixed(2)}`);
  check('disc width constant, height grows with elevation',
    widths.every(([w]) => Math.abs(w - widths[0][0]) < 0.05)
      && widths.every(([, h], i) => i === 0 || h > widths[i - 1][1]),
    widths.map(([w, h]) => `${w.toFixed(1)}x${h.toFixed(1)}`).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
