// harness.mjs: checks the pure logic in Node. Run: node tests/harness.mjs
import { readFileSync } from 'node:fs';
import { MU, HORIZON, CHARACTER_POS, SOFTENING, STEP,
  GRAVITY_SLIDER, TIME_SLIDER, SLIDER_DIM_OPACITY, SLIDER_DIM_MS,
  HINT_FADE_MS, nudgeSlider } from '../src/config.js';
import { fitDistance, discWidthFraction, targetYFor, FOV_DEG } from '../src/framing.js';
import { vec, length, stepBody, energy, circularSpeed, predictPath, mergeBodies, stretchAt, aimSpeed, MAX_STRETCH } from '../src/physics.js';
import { createSim, throwPlanet, stepSim, muOf, horizonOf, inOrbitCount, resetSim } from '../src/sim.js';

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

// 13. Two-field disc shader shape at every elevation. Mirrors the
// exact alpha formulas in world.js, in shadow radii (shadow r = 1).
// The arc alpha has no streak noise in it, so this is the real
// field, not an average. Two past failures set the checks: a
// single warped field pinched the disc into an eye shape at mid
// elevations, and a later port faded the arc out as the camera
// rose, losing the arc over the top. So here the disc outline
// must stay a true ellipse, and the arc must be present over and
// under the shadow at every elevation, top-down included.
{
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // b = clamp(|sin(elevation)|, 0.07, 1), as in the shader.
  const tiltOf = (elev) => clamp(Math.abs(Math.sin(elev * Math.PI / 180)), 0.07, 1);
  function discAlpha(x, y, b) {
    const q = Math.hypot(x, y / b);
    return clamp(1.25 * Math.exp(-Math.max(q - 1.08, 0) * 0.60), 0, 1)
      * sstep(0.96, 1.10, q) * (1 - sstep(4.85, 5.65, q));
  }
  function arcAlpha(x, y, b) {
    const r = Math.hypot(x, y);
    const phi = Math.atan2(y, x);
    const rise = sstep(0.25, 0.95, b);
    const env = Math.pow(Math.abs(Math.sin(phi)), 0.70)
      + (1 - Math.pow(Math.abs(Math.sin(phi)), 0.70)) * sstep(0.38, 0.92, b);
    let height = 1.08 + (0.66 - 1.08) * rise;
    if (y < 0) height *= 0.82 + (1.0 - 0.82) * rise;
    const d = Math.max(r - 1, 0) / height;
    return clamp(1.18 * Math.exp(-1.85 * d), 0, 1)
      * (1 - sstep(0.62, 0.92, d)) * sstep(-0.015, 0.045, d) * env;
  }
  // Radius along a ray where a field last crosses a threshold.
  function outerCrossing(field, b, theta, thresh) {
    let found = NaN, prev = field(0.01 * Math.cos(theta), 0.01 * Math.sin(theta), b);
    for (let r = 0.02; r < 8; r += 0.005) {
      const v = field(r * Math.cos(theta), r * Math.sin(theta), b);
      if (prev >= thresh && v < thresh) found = r;
      prev = v;
    }
    return found;
  }
  const widths = [];
  for (const elev of [2, 13, 34, 60, 77]) {
    const b = tiltOf(elev);
    // Disc outline is an ellipse: width fixed, height scales with
    // b, diagonal matches the ellipse equation.
    const w = outerCrossing(discAlpha, b, 0, 0.1);
    const h = outerCrossing(discAlpha, b, Math.PI / 2, 0.1);
    const diag = outerCrossing(discAlpha, b, Math.PI / 4, 0.1);
    const ellipseDiag = 1 / Math.sqrt((Math.cos(Math.PI / 4) / w) ** 2
      + (Math.sin(Math.PI / 4) / Math.max(h, 0.01)) ** 2);
    check(`disc outline is an ellipse at ${elev} deg elevation`,
      Math.abs(diag - ellipseDiag) < 0.05,
      `width ${w.toFixed(2)}, height ${h.toFixed(2)}, diag ${diag.toFixed(2)} vs ellipse ${ellipseDiag.toFixed(2)}`);
    widths.push([w, h]);
  }
  check('disc width constant, height grows with elevation',
    widths.every(([w]) => Math.abs(w - widths[0][0]) < 0.02)
      && widths.every(([, h], i) => i === 0 || h > widths[i - 1][1]),
    widths.map(([w, h]) => `${w.toFixed(2)}x${h.toFixed(2)}`).join(' '));
  // The arc is there at every angle: strong alpha just over the
  // top of the shadow and just under the bottom, from near
  // edge-on to near top-down. No fade with elevation.
  for (const elev of [2, 13, 34, 77]) {
    const b = tiltOf(elev);
    const top = arcAlpha(0, 1.3, b);
    const bottom = arcAlpha(0, -1.3, b);
    const arcTop = outerCrossing(arcAlpha, b, Math.PI / 2, 0.06);
    check(`arc present over and under shadow at ${elev} deg elevation`,
      top > 0.35 && bottom > 0.35 && arcTop > 1.2,
      `alpha top ${top.toFixed(2)}, bottom ${bottom.toFixed(2)}, arc reaches r ${arcTop.toFixed(2)}`);
  }
  // Top-down the envelope opens into a full ring: arc alpha at
  // the side of the shadow is strong too, not just over the top.
  const sideTopDown = arcAlpha(1.3, 0, tiltOf(77));
  const sideLow = arcAlpha(1.3, 0, tiltOf(13));
  check('arc ring hugs shadow top-down, domes low down',
    sideTopDown > 0.35 && sideLow < sideTopDown,
    `side alpha 13 deg ${sideLow.toFixed(2)}, 77 deg ${sideTopDown.toFixed(2)}`);
}

// 14. Declutter shell: one Menu, sliders, no zoom or More buttons.
{
  const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const shell = read('../index.html');
  const styles = read('../styles.css');
  const ui = read('../src/ui.js');
  const main = read('../src/main.js');
  const world = read('../src/world.js');
  const character = read('../src/character.js');
  for (const id of ['menuBtn', 'pauseBtn', 'clearBtn', 'resetBtn',
      'postcardBtn', 'soundBtn', 'helpBtn', 'throwBtn', 'lookBtn',
      'gravitySlider', 'timeSlider']) {
    check(`shell has ${id}`, shell.includes(`id="${id}"`));
  }
  for (const gone of ['zoomInBtn', 'zoomOutBtn', 'moreBtn', 'gravityBtn',
      'timeBtn', '>More<', '>Zoom<']) {
    check(`shell has no ${gone}`, !shell.includes(gone) && !ui.includes(gone));
  }
  check('marker visible in hint and menu',
    (shell.match(/event-horizon-traveller-2026-12-28/g) || []).length >= 3
      && ui.includes('event-horizon-traveller-2026-12-28')
      && !shell.includes('event-horizon-declutter-2026-12-27')
      && !ui.includes('event-horizon-declutter-2026-12-27'));
  // Same traveller as the other pieces: the rock figure is
  // the shared builder at 1.45 scale, posed in character.js.
  // The old simplified figure and its colours are gone.
  check('character imports the shared traveller builder',
    character.includes("from '../../../shared/traveller3d.js'")
      && character.includes('buildTraveller')
      && character.includes('blinkScale'));
  check('world uses the rock character adapter',
    world.includes('buildRockCharacter(THREE)')
      && world.includes('poseRockCharacter(character.userData, elapsed)')
      && !world.includes('function buildCharacter()'));
  check('old figure colours gone from character and world',
    !character.includes('#D9A066') && !world.includes('#D9A066')
      && !character.includes('#3A3F4A') && !world.includes('#3A3F4A'));
  check('traveller scale and base match the old figure',
    character.includes('TRAVELLER_SCALE = 1.45')
      && character.includes('FIGURE_BASE_Y = 0.35')
      && character.includes('Math.sin(elapsed * 1.7) * 0.04'));
  check('rock meshes unchanged',
    character.includes('DodecahedronGeometry(1.5, 0)')
      && character.includes('rock.scale.set(1.25, 0.75, 1)')
      && character.includes('DodecahedronGeometry(0.7, 0)'));
  check('wave keeps the old speed and swing, arm raised',
    character.includes('Math.sin(elapsed * 5.2)')
      && character.includes('2.5 + wave * 0.38'));
  check('scarf flipped to stream toward the hole',
    character.includes('scarfBase = [1.9, 0.65, 0.15, -0.1]')
      && character.includes('Math.sin(elapsed * 6 - i * 1.2)'));
  check('braced legs and blink in the pose',
    character.includes('t.legL.rotation.set(-0.18, 0, -0.16)')
      && character.includes('blinkScale(elapsed)'));
  check('gravity slider range in shell',
    shell.includes('min="0.50" max="1.80" step="0.05" value="1.00"'));
  check('time slider range in shell',
    shell.includes('min="0.25" max="3.00" step="0.25" value="1.00"'));
  check('slider specs exact',
    GRAVITY_SLIDER.min === 0.50 && GRAVITY_SLIDER.max === 1.80
      && GRAVITY_SLIDER.step === 0.05 && GRAVITY_SLIDER.value === 1.00
      && GRAVITY_SLIDER.nudge === 0.15
      && TIME_SLIDER.min === 0.25 && TIME_SLIDER.max === 3.00
      && TIME_SLIDER.step === 0.25 && TIME_SLIDER.value === 1.00
      && TIME_SLIDER.nudge === 0.25);
  check('dim and hint timings exact',
    SLIDER_DIM_OPACITY === 0.42 && SLIDER_DIM_MS === 3500 && HINT_FADE_MS === 5000
      && styles.includes('opacity: 0.42'));
  check('G nudge wraps', nudgeSlider(1.00, GRAVITY_SLIDER) === 1.15
    && nudgeSlider(1.75, GRAVITY_SLIDER) === 0.50);
  check('T nudge wraps', nudgeSlider(1.00, TIME_SLIDER) === 1.25
    && nudgeSlider(3.00, TIME_SLIDER) === 0.25);
  check('zoom keys and pinch/scroll kept',
    main.includes("key === '+'") && main.includes("key === '-'")
      && read('../src/input.js').includes('onZoom'));
  // Gravity slider drives mu, Reset keeps it.
  const sim = createSim();
  check('gravity default 1x', sim.gravityScale === 1 && muOf(sim) === MU);
  sim.gravityScale = 1.5;
  check('gravity slider scales mu', Math.abs(muOf(sim) - MU * 1.5) < 1e-9);
  throwPlanet(sim, 'moon', vec(20, 0, 0), vec(0, 0, 3));
  resetSim(sim);
  check('reset keeps gravity slider, clears planets',
    sim.gravityScale === 1.5 && sim.planets.length === 0);
  // Shader constants unchanged in the declutter pass. The full
  // world.js diff against the pre-push copy is reported at push
  // time; these pin the signature formulas in the harness.
  for (const frag of [
      'float omega = 0.55 / pow(max(rho, 1.0), 1.5);',
      'float doppler = 1.0 - 0.27 * cos(theta) * uSide;',
      'vec4 discField(float rho, float theta, float dim)',
      '1.25 * exp(-max(rho - 1.08, 0.0) * 0.82)',
      '1.25 * exp(-max(rho - 1.08, 0.0) * 0.60)',
      'vec4 arcField(float d, float theta, float dim)',
      '1.65 * exp(-2.35 * d)',
      '1.18 * exp(-1.85 * d)',
      'float rise = smoothstep(0.25, 0.95, b);',
      'mix(pow(abs(sin(phi)), 0.70), 1.0, smoothstep(0.38, 0.92, b))',
      'discField(q, thetaD, 0.95)']) {
    check(`shader keeps ${frag.slice(0, 42)}`, world.includes(frag));
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
