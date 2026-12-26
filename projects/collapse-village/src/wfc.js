// wfc.js: wave function collapse solver. Pure logic, no DOM, so
// the harness can stress it over many seeds in Node.
//
// The board is a grid of domains. A domain is the list of tile
// variants that cell could still be. A settled cell has one
// variant left. Collapsing picks one variant for a cell, then
// propagation does the real work: every neighbour keeps only the
// variants that have at least one compatible partner facing them,
// and that narrowing ripples outward until nothing changes. That
// is arc consistency, and it is why forcing a river makes banks
// and bridges appear around it without any special-case code.
//
// A pick can still paint the board into a corner that arc
// consistency only notices a few cells later, so collapsing tries
// candidates in weighted random order and backtracks: clone the
// domains, try one, and if propagation hits an empty domain,
// throw the clone away and try the next. The board the player
// sees is never left corrupted or dead. A force that no
// candidate can satisfy is refused, and the caller says so.

import { SIZE } from './config.js';
import { DIRS, VARIANTS, FITS, variantsInCategory } from './tiles.js';

// Small seeded RNG so a seed in the URL rebuilds the same start.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function idx(x, y, size = SIZE) { return y * size + x; }
export function inBoard(x, y, size = SIZE) {
  return x >= 0 && y >= 0 && x < size && y < size;
}

function fullDomain() { return VARIANTS.map((v) => v.id); }

export function createBoard(seed) {
  const domains = [];
  for (let i = 0; i < SIZE * SIZE; i++) domains.push(fullDomain());
  return {
    size: SIZE,
    seed,
    rng: makeRng(seed),
    domains,
    locked: new Array(SIZE * SIZE).fill(false)
  };
}

export function settledVariant(board, i) {
  const d = board.domains[i];
  return d.length === 1 ? d[0] : -1;
}

export function settledCount(board) {
  let n = 0;
  for (const d of board.domains) if (d.length === 1) n++;
  return n;
}

function cloneDomains(domains) { return domains.map((d) => d.slice()); }

// Arc consistency. Starts from the given cells (or everywhere)
// and narrows neighbours until stable. Returns the set of cells
// whose domain shrank, or null if some domain emptied, which is
// a contradiction the caller must backtrack from.
export function propagate(domains, size, startCells) {
  const changed = new Set();
  const queue = startCells ? startCells.slice() : domains.map((_, i) => i);
  const inQueue = new Set(queue);
  while (queue.length) {
    const i = queue.shift();
    inQueue.delete(i);
    const x = i % size, y = Math.floor(i / size);
    for (let d = 0; d < 4; d++) {
      const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
      if (!inBoard(nx, ny, size)) continue;
      const j = idx(nx, ny, size);
      const before = domains[j].length;
      if (before === 0) return null;
      const fits = FITS[d];
      domains[j] = domains[j].filter((b) =>
        domains[i].some((a) => fits.has(a + ',' + b)));
      if (domains[j].length === 0) return null;
      if (domains[j].length !== before) {
        changed.add(j);
        if (!inQueue.has(j)) { queue.push(j); inQueue.add(j); }
      }
    }
  }
  return changed;
}

// Weighted random order: heavier tiles tend to come first, but
// every candidate gets its turn if the early ones contradict.
function weightedOrder(ids, rng) {
  const pool = ids.slice();
  const out = [];
  while (pool.length) {
    let total = 0;
    for (const id of pool) total += VARIANTS[id].weight;
    let pick = rng() * total;
    let at = 0;
    while (at < pool.length - 1 && pick > VARIANTS[pool[at]].weight) {
      pick -= VARIANTS[pool[at]].weight;
      at++;
    }
    out.push(pool.splice(at, 1)[0]);
  }
  return out;
}

// Try to settle cell i to one of candidateIds. On success the
// board is updated and the changed cells come back for the
// ripple animation. On failure the board is untouched.
function trySettle(board, i, candidateIds) {
  for (const id of weightedOrder(candidateIds, board.rng)) {
    const trial = cloneDomains(board.domains);
    trial[i] = [id];
    const changed = propagate(trial, board.size, [i]);
    if (changed) {
      board.domains = trial;
      changed.add(i);
      return { ok: true, variant: id, changed: [...changed] };
    }
  }
  return { ok: false, changed: [] };
}

export function collapseAt(board, x, y) {
  const i = idx(x, y, board.size);
  if (board.domains[i].length === 1) {
    return { ok: true, variant: board.domains[i][0], changed: [], already: true };
  }
  return trySettle(board, i, board.domains[i]);
}

// Force a category onto a cell. First try inside the current
// domains. If the narrowing so far rules it out, rebuild the
// domains from the settled cells only and try again, so a force
// is refused only when the settled village truly resists it.
export function forceCategory(board, x, y, category) {
  const i = idx(x, y, board.size);
  const current = settledVariant(board, i);
  if (current >= 0 && VARIANTS[current].category === category) {
    return { ok: true, variant: current, changed: [], already: true };
  }
  if (board.locked[i]) return { ok: false, changed: [], locked: true };
  const wanted = variantsInCategory(category);

  const inDomain = board.domains[i].filter((id) => wanted.includes(id));
  if (inDomain.length && current < 0) {
    const res = trySettle(board, i, inDomain);
    if (res.ok) return res;
  }

  const saved = board.domains;
  const rebuilt = [];
  for (let j = 0; j < board.size * board.size; j++) {
    if (j === i) rebuilt.push(wanted.slice());
    else if (board.domains[j].length === 1) rebuilt.push(board.domains[j].slice());
    else rebuilt.push(fullDomain());
  }
  board.domains = rebuilt;
  const changed = propagate(board.domains, board.size);
  if (!changed) { board.domains = saved; return { ok: false, changed: [] }; }
  const candidates = board.domains[i].filter((id) => wanted.includes(id));
  const res = candidates.length
    ? trySettle(board, i, candidates)
    : { ok: false, changed: [] };
  if (!res.ok) { board.domains = saved; return { ok: false, changed: [] }; }
  for (const c of changed) if (!res.changed.includes(c)) res.changed.push(c);
  return res;
}

// Lowest entropy first, with a little jitter so auto-collapse
// does not always march in the same pattern.
export function pickAutoCell(board) {
  let best = -1, bestScore = Infinity;
  for (let i = 0; i < board.domains.length; i++) {
    const n = board.domains[i].length;
    if (n <= 1) continue;
    const score = n + board.rng() * 2;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

export function autoStep(board) {
  const i = pickAutoCell(board);
  if (i < 0) return { ok: true, done: true, changed: [] };
  const x = i % board.size, y = Math.floor(i / board.size);
  const res = collapseAt(board, x, y);
  return { ...res, done: settledCount(board) === board.size * board.size };
}

// Collapse everything, backtracking over cell choices as well as
// variant choices. Used by re-roll and the harness. A node
// budget keeps a pathological board from hanging the page; on
// failure the board is restored untouched.
export function solveAll(board, budget = 40000) {
  const saved = board.domains;
  let nodes = 0;
  function search(domains) {
    if (++nodes > budget) return null;
    let best = -1, bestN = Infinity;
    for (let i = 0; i < domains.length; i++) {
      const n = domains[i].length;
      if (n > 1 && n < bestN) { bestN = n; best = i; }
    }
    if (best < 0) return domains;
    for (const id of weightedOrder(domains[best], board.rng)) {
      const trial = cloneDomains(domains);
      trial[best] = [id];
      if (!propagate(trial, board.size, [best])) continue;
      const solved = search(trial);
      if (solved) return solved;
    }
    return null;
  }
  const solved = search(cloneDomains(board.domains));
  if (!solved) { board.domains = saved; return { ok: false, nodes }; }
  board.domains = solved;
  return { ok: true, nodes };
}

// Keep locked settled tiles, clear the rest, and settle the
// board again from there. Locked ghosts keep nothing, so the
// caller only locks settled tiles.
export function rerollUnlocked(board) {
  const saved = board.domains;
  const rebuilt = [];
  for (let i = 0; i < board.size * board.size; i++) {
    if (board.locked[i] && board.domains[i].length === 1) {
      rebuilt.push(board.domains[i].slice());
    } else {
      rebuilt.push(fullDomain());
    }
  }
  board.domains = rebuilt;
  if (!propagate(board.domains, board.size)) {
    board.domains = saved;
    return { ok: false, changed: [] };
  }
  const res = solveAll(board);
  if (!res.ok) { board.domains = saved; return { ok: false, changed: [] }; }
  return { ok: true, changed: board.domains.map((_, i) => i) };
}

// Re-roll one tile to something different, respecting its
// settled neighbours. Refused when locked or when the neighbours
// leave no alternative.
export function rerollTile(board, x, y) {
  const i = idx(x, y, board.size);
  if (board.locked[i]) return { ok: false, changed: [], locked: true };
  const old = settledVariant(board, i);
  const saved = board.domains;
  const rebuilt = [];
  for (let j = 0; j < board.size * board.size; j++) {
    if (j === i) rebuilt.push(fullDomain().filter((id) => id !== old));
    else if (board.domains[j].length === 1) rebuilt.push(board.domains[j].slice());
    else rebuilt.push(fullDomain());
  }
  board.domains = rebuilt;
  if (!propagate(board.domains, board.size)) {
    board.domains = saved;
    return { ok: false, changed: [] };
  }
  const res = trySettle(board, i, board.domains[i]);
  if (!res.ok) { board.domains = saved; return { ok: false, changed: [] }; }
  return res;
}

// Arrival state: a road through the middle, then random
// collapses until about half the board is settled and the rest
// is ghost tiles showing what they could still become.
export function initialise(board, target) {
  const mid = Math.floor(board.size / 2);
  forceCategory(board, mid, mid, 'road');
  let guard = 0;
  while (settledCount(board) < target && guard++ < 400) {
    // Grow the settled half as one blob from the middle. Scattered
    // settled tiles box every ghost in, so forcing a river or a
    // wood gets refused everywhere. A blob leaves the ghost half
    // open, which is where the player steers.
    const frontier = [];
    const open = [];
    for (let i = 0; i < board.domains.length; i++) {
      if (board.domains[i].length <= 1) continue;
      open.push(i);
      const x = i % board.size, y = Math.floor(i / board.size);
      const touches = DIRS.some((d) => {
        const nx = x + d.dx, ny = y + d.dy;
        return inBoard(nx, ny, board.size) &&
          board.domains[idx(nx, ny, board.size)].length === 1;
      });
      if (touches) frontier.push(i);
    }
    const pool = frontier.length ? frontier : open;
    if (!pool.length) break;
    const i = pool[Math.floor(board.rng() * pool.length)];
    collapseAt(board, i % board.size, Math.floor(i / board.size));
  }
  return board;
}

export function counts(board) {
  const out = { houses: 0, trees: 0, river: 0, roads: 0, settled: 0 };
  for (const d of board.domains) {
    if (d.length !== 1) continue;
    out.settled++;
    const v = VARIANTS[d[0]];
    if (v.category === 'house') out.houses++;
    if (v.category === 'trees') out.trees++;
    if (v.category === 'river') out.river++;
    if (v.category === 'road') out.roads++;
  }
  return out;
}

// Full check used by the harness: no empty domains, and every
// settled pair of neighbours has fitting facing sockets.
export function checkBoard(board) {
  const problems = [];
  for (let y = 0; y < board.size; y++) {
    for (let x = 0; x < board.size; x++) {
      const i = idx(x, y, board.size);
      if (board.domains[i].length === 0) problems.push('empty domain at ' + x + ',' + y);
      const a = settledVariant(board, i);
      if (a < 0) continue;
      for (let d = 0; d < 4; d++) {
        const nx = x + DIRS[d].dx, ny = y + DIRS[d].dy;
        if (!inBoard(nx, ny, board.size)) continue;
        const b = settledVariant(board, idx(nx, ny, board.size));
        if (b < 0) continue;
        if (!FITS[d].has(a + ',' + b)) {
          problems.push('socket clash ' + x + ',' + y + ' dir ' + DIRS[d].name);
        }
      }
    }
  }
  return problems;
}

export function snapshot(board) {
  return { domains: cloneDomains(board.domains), locked: board.locked.slice() };
}

export function restore(board, snap) {
  board.domains = cloneDomains(snap.domains);
  board.locked = snap.locked.slice();
}
