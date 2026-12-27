// sim.js: the state of the piece. Planets, the hole, counters, achievements.
// Pure logic, no three.js. The view reads this and draws it. Events are
// queued so the view can play sounds, flashes and captions.

import { MU, HORIZON, ESCAPE_R, STEP, MAX_PLANETS, TYPES } from './config.js';
import { vec, clone, length, stepBody, energy, mergeBodies } from './physics.js';

let nextId = 1;

export function createSim() {
  return {
    planets: [],
    time: 0,
    thrown: 0,
    eaten: 0,
    escaped: 0,
    bestOrbit: 0,          // longest time a planet stayed bound, seconds
    massFactor: 1,         // hole grows as it eats
    flare: 0,              // disc flare, decays over time
    gravityScale: 1,   // slider value, Reset keeps it
    achievements: new Set(),
    events: []
  };
}

export function muOf(sim) {
  return MU * sim.massFactor * sim.gravityScale;
}

export function horizonOf(sim) {
  return HORIZON * Math.sqrt(sim.massFactor);
}

export function throwPlanet(sim, typeKey, pos, vel) {
  if (sim.planets.length >= MAX_PLANETS) {
    sim.events.push({ kind: 'caption', text: 'That is plenty of planets. Press C to clear.' });
    return null;
  }
  const type = TYPES[typeKey];
  const planet = {
    id: nextId++,
    type: typeKey,
    pos: clone(pos),
    vel: clone(vel),
    radius: type.radius,
    mass: type.mass,
    age: 0,
    boundTime: 0,
    angleSwept: 0,
    lastDir: null,
    minR: length(pos),
    throwSpeed: length(vel),
    spin: Math.random() * Math.PI * 2,
    spinRate: 0.4 + Math.random() * 0.8
  };
  sim.planets.push(planet);
  sim.thrown += 1;
  sim.events.push({ kind: 'throw', planet });
  return planet;
}

function award(sim, key, text) {
  if (sim.achievements.has(key)) return;
  sim.achievements.add(key);
  sim.events.push({ kind: 'caption', text });
  sim.events.push({ kind: 'achievement', key });
}

function angleBetween(a, b) {
  const la = length(a), lb = length(b);
  if (la < 0.001 || lb < 0.001) return 0;
  const c = (a.x * b.x + a.y * b.y + a.z * b.z) / (la * lb);
  return Math.acos(Math.min(1, Math.max(-1, c)));
}

// Advance the whole sim by dt seconds in fixed substeps, so the feel does
// not change with frame rate.
export function stepSim(sim, dt) {
  let remaining = dt;
  while (remaining > 0) {
    const h = Math.min(STEP, remaining);
    stepOnce(sim, h);
    remaining -= h;
  }
  sim.flare = Math.max(0, sim.flare - dt * 0.55);
}

function stepOnce(sim, dt) {
  sim.time += dt;
  const mu = muOf(sim);
  const horizon = horizonOf(sim);
  const dead = [];

  for (const p of sim.planets) {
    stepBody(p, mu, dt);
    p.age += dt;
    p.spin += p.spinRate * dt;
    const r = length(p.pos);
    if (r < p.minR) p.minR = r;

    // Track how far round the hole it has travelled, for the full loop.
    const dir = { x: p.pos.x / r, y: p.pos.y / r, z: p.pos.z / r };
    if (p.lastDir) p.angleSwept += angleBetween(p.lastDir, dir);
    p.lastDir = dir;

    const bound = energy(p, mu) < 0 && r > horizon;
    if (bound) {
      p.boundTime += dt;
      if (p.boundTime > sim.bestOrbit) sim.bestOrbit = p.boundTime;
      if (p.boundTime > 3) award(sim, 'first-orbit', 'First orbit. It is staying.');
      if (p.angleSwept > Math.PI * 2) award(sim, 'full-loop', 'A full loop round the hole.');
    }

    if (r < horizon + p.radius * 0.35) {
      dead.push(p);
      sim.eaten += 1;
      sim.massFactor = Math.min(1.9, sim.massFactor + p.mass * 0.012);
      sim.flare = Math.min(1.6, sim.flare + 0.7);
      sim.events.push({ kind: 'eaten', planet: p, at: clone(p.pos) });
      if (sim.eaten === 1) award(sim, 'first-feed', 'Fed. The disc flares.');
      if (sim.eaten >= 10) award(sim, 'feed-ten', 'Ten planets down. It is getting big.');
    } else if (r > ESCAPE_R) {
      dead.push(p);
      sim.escaped += 1;
      sim.events.push({ kind: 'escaped', planet: p });
      // Swung in close and still got away: a slingshot. Net speed cannot
      // beat the throw with a static hole, energy is conserved, but the
      // direction change and the speed at closest approach are the trick.
      if (p.minR < 11) {
        award(sim, 'slingshot', 'Slingshot escape. Round the hole and away.');
      }
    }
  }

  if (dead.length) sim.planets = sim.planets.filter((p) => !dead.includes(p));

  // Planet on planet: they merge. Simple, physical, no explosions needed.
  for (let i = 0; i < sim.planets.length; i++) {
    for (let j = i + 1; j < sim.planets.length; j++) {
      const a = sim.planets[i], b = sim.planets[j];
      const d = length(vec(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z));
      if (d < (a.radius + b.radius) * 0.85) {
        const merged = mergeBodies(a, b);
        const keep = a.mass >= b.mass ? a : b;
        const gone = keep === a ? b : a;
        keep.pos = merged.pos;
        keep.vel = merged.vel;
        keep.mass = merged.mass;
        keep.radius = merged.radius;
        sim.planets = sim.planets.filter((p) => p !== gone);
        sim.events.push({ kind: 'merged', planet: keep, at: clone(keep.pos) });
        award(sim, 'merge', 'Two planets became one.');
        i = -1; // restart the pair scan with the new list
        break;
      }
    }
  }
}

export function inOrbitCount(sim) {
  const mu = muOf(sim);
  return sim.planets.filter((p) => energy(p, mu) < 0).length;
}

export function clearPlanets(sim) {
  sim.planets = [];
  sim.events.push({ kind: 'caption', text: 'Cleared. The hole waits.' });
}

export function resetSim(sim) {
  const gravityScale = sim.gravityScale;
  const fresh = createSim();
  Object.assign(sim, fresh);
  sim.gravityScale = gravityScale;
  sim.events.push({ kind: 'caption', text: 'A fresh hole. Drag to throw a planet.' });
}
