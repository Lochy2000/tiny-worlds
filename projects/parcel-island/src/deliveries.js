// deliveries.js: pure delivery round state machine. Pick up at
// the depot, carry to the addressed house against the clock,
// chain deliveries for combo time. Every fourth parcel is the
// special one for the lighthouse keeper. No three.js, no DOM.
import { HOUSES, KEEPER, DEPOT } from './config.js';

export function newRound(rand = Math.random) {
  return {
    phase: 'toDepot',       // toDepot, carrying
    target: null,           // house or keeper while carrying
    special: false,
    timer: 0, timerMax: 0,
    delivered: 0, streak: 0, best: 0,
    lastHouse: null, rand
  };
}

function pickHouse(round) {
  let house = HOUSES[Math.floor(round.rand() * HOUSES.length)];
  if (HOUSES.length > 1) {
    while (house === round.lastHouse) {
      house = HOUSES[Math.floor(round.rand() * HOUSES.length)];
    }
  }
  round.lastHouse = house;
  return house;
}

// Time allowed scales with the run from the depot, so a far
// house is tight but fair and a near one is a breather.
export function timeFor(target) {
  const d = Math.hypot(target.x - DEPOT.x, target.z - DEPOT.z);
  return Math.round(10 + d * 0.45);
}

export function pickup(round) {
  if (round.phase !== 'toDepot') return null;
  round.special = (round.delivered + 1) % 4 === 0;
  round.target = round.special
    ? { name: KEEPER.name, x: KEEPER.x, z: KEEPER.z, doorX: KEEPER.x, doorZ: KEEPER.z }
    : pickHouse(round);
  round.timerMax = timeFor(round.target);
  round.timer = round.timerMax;
  round.phase = 'carrying';
  return round.target;
}

// Returns the combo seconds banked, or null if not carrying.
// Fast deliveries bank time onto the next parcel.
export function deliver(round) {
  if (round.phase !== 'carrying') return null;
  const banked = Math.round(Math.max(0, round.timer) * 0.35);
  round.delivered++;
  round.streak++;
  round.best = Math.max(round.best, round.streak);
  round.phase = 'toDepot';
  const wasSpecial = round.special;
  round.target = null;
  round.special = false;
  round.banked = banked;
  return { banked, wasSpecial, delivered: round.delivered, streak: round.streak };
}

// Apply banked combo time when the next parcel is picked up.
export function applyBanked(round) {
  if (round.phase === 'carrying' && round.banked) {
    round.timer += round.banked;
    round.timerMax += round.banked;
    const b = round.banked;
    round.banked = 0;
    return b;
  }
  return 0;
}

// Tick the clock. Returns 'timeout' once when it runs out: the
// parcel still delivers, but the streak ends.
export function tickRound(round, dt) {
  if (round.phase !== 'carrying' || round.timer <= 0) return null;
  round.timer -= dt;
  if (round.timer <= 0) {
    round.timer = 0;
    round.streak = 0;
    return 'timeout';
  }
  return null;
}

export function objectiveOf(round) {
  if (round.phase === 'toDepot') {
    return { label: 'Pick up a parcel at the depot', x: DEPOT.doorX, z: DEPOT.doorZ };
  }
  return {
    label: 'Deliver to ' + round.target.name,
    x: round.target.doorX, z: round.target.doorZ
  };
}
