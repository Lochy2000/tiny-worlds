// harness.mjs: logic measurements for Collapse Village.
// Run with: node tests/harness.mjs
// These checks prove the solver. They do not prove the look.

import { SIZE, START_SETTLED } from '../src/config.js';
import { VARIANTS, socketsFit } from '../src/tiles.js';
import {
  createBoard, initialise, collapseAt, forceCategory, autoStep,
  solveAll, rerollUnlocked, rerollTile, settledCount, checkBoard,
  counts, snapshot, restore
} from '../src/wfc.js';
import { boardGeometry, pickCell, cellCentre } from '../src/render.js';

let passed = 0, failed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; console.log('ok   ' + name + (detail ? '  ' + detail : '')); }
  else { failed++; console.log('FAIL ' + name + (detail ? '  ' + detail : '')); }
}

check('variant count', VARIANTS.length >= 45, VARIANTS.length + ' variants');
check('socket rules', socketsFit('F', 'R') && socketsFit('R', 'F') &&
  socketsFit('W', 'W') && !socketsFit('F', 'G') && !socketsFit('R', 'W'));

// Arrival state across seeds: about half settled, no clashes,
// no empty domains.
{
  let min = 99, max = 0, problems = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const b = initialise(createBoard(seed * 104729), START_SETTLED);
    min = Math.min(min, settledCount(b));
    max = Math.max(max, settledCount(b));
    problems += checkBoard(b).length;
  }
  check('arrival half settled, 60 seeds', min >= 38 && max <= 45,
    'settled ' + min + ' to ' + max + ' of 81');
  check('arrival socket clean, 60 seeds', problems === 0, problems + ' problems');
}

// Force each category onto ghost tiles. Some refusals are the
// rules working, not a bug, so the check is that most forces
// land, every refusal leaves the board clean, and no board dies.
{
  const tally = {};
  let problems = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const b = initialise(createBoard(seed * 7919), START_SETTLED);
    for (const cat of ['river', 'road', 'house', 'trees']) {
      const ghosts = b.domains.map((d, i) => (d.length > 1 ? i : -1)).filter((i) => i >= 0);
      if (!ghosts.length) break;
      const i = ghosts[Math.floor(b.rng() * ghosts.length)];
      const res = forceCategory(b, i % SIZE, Math.floor(i / SIZE), cat);
      tally[cat] = tally[cat] || [0, 0];
      tally[cat][res.ok ? 0 : 1]++;
      problems += checkBoard(b).length;
      if (b.domains.some((d) => d.length === 0)) problems++;
    }
  }
  const landed = Object.values(tally).reduce((n, t) => n + t[0], 0);
  const refused = Object.values(tally).reduce((n, t) => n + t[1], 0);
  check('ghost forces mostly land', landed >= 180,
    landed + ' landed, ' + refused + ' refused ' +
    JSON.stringify(tally));
  check('forces never corrupt the board', problems === 0, problems + ' problems');
}

// Collapse to completion, lock and re-roll, single-tile re-roll,
// force onto settled tiles, full socket check. 60 seeds.
{
  let solveFails = 0, rerollFails = 0, problems = 0, lockKept = 0, lockTotal = 0;
  let tileRerollOk = 0, tileRerollRefused = 0, forceSettled = 0;
  const t0 = Date.now();
  for (let seed = 1; seed <= 60; seed++) {
    const b = initialise(createBoard(seed * 31337), START_SETTLED);

    let steps = 0;
    while (settledCount(b) < SIZE * SIZE && steps++ < 200) {
      const res = autoStep(b);
      if (!res.ok) break;
    }
    if (settledCount(b) !== SIZE * SIZE) {
      if (!solveAll(b).ok) solveFails++;
    }

    // Force onto a settled tile: same category is a no-op,
    // a different one either lands cleanly or is refused cleanly.
    const before = snapshot(b);
    const res = forceCategory(b, seed % SIZE, (seed * 5) % SIZE, 'river');
    if (res.ok) forceSettled++;
    problems += checkBoard(b).length;
    restore(b, before);

    // Lock eight settled tiles, re-roll the rest, locks must stay.
    const lockedAt = [];
    for (let i = 0; i < b.domains.length && lockedAt.length < 8; i += 7) {
      b.locked[i] = true;
      lockedAt.push([i, b.domains[i][0]]);
    }
    const rr = rerollUnlocked(b);
    if (!rr.ok) rerollFails++;
    for (const [i, v] of lockedAt) {
      lockTotal++;
      if (b.domains[i].length === 1 && b.domains[i][0] === v) lockKept++;
    }
    if (settledCount(b) !== SIZE * SIZE) problems++;
    problems += checkBoard(b).length;

    // Single-tile re-roll on an unlocked tile.
    const open = b.domains.findIndex((d, i) => !b.locked[i]);
    const tr = rerollTile(b, open % SIZE, Math.floor(open / SIZE));
    if (tr.ok) tileRerollOk++; else tileRerollRefused++;
    problems += checkBoard(b).length;
  }
  check('collapse to completion, 60 seeds', solveFails === 0, solveFails + ' failures');
  check('lock and re-roll, 60 seeds', rerollFails === 0 && lockKept === lockTotal,
    lockKept + '/' + lockTotal + ' locked tiles kept');
  check('single-tile re-roll', tileRerollOk >= 40,
    tileRerollOk + ' landed, ' + tileRerollRefused + ' refused');
  check('force onto settled stays clean', problems === 0,
    forceSettled + ' landed, ' + problems + ' problems');
  console.log('     stress time ' + (Date.now() - t0) + 'ms for 60 seeds');
}

// Same seed, same arrival village. Counters add up.
{
  const a = initialise(createBoard(481516), START_SETTLED);
  const b = initialise(createBoard(481516), START_SETTLED);
  const same = a.domains.every((d, i) => d.join() === b.domains[i].join());
  check('seed reproduces arrival village', same);
  solveAll(a);
  const c = counts(a);
  check('counters after full solve', c.settled === 81 && c.houses > 0 && c.roads > 0,
    JSON.stringify(c));
}

// Houses front onto roads in finished villages.
{
  let fronts = 0, frontsOnRoad = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const b = initialise(createBoard(seed * 6151), START_SETTLED);
    solveAll(b);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = VARIANTS[b.domains[y * SIZE + x][0]];
        if (v.category !== 'house') continue;
        const front = v.sockets.indexOf('F');
        const dx = [0, 1, 0, -1][front], dy = [-1, 0, 1, 0][front];
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        fronts++;
        const n = VARIANTS[b.domains[ny * SIZE + nx][0]];
        if (n.sockets[[2, 3, 0, 1][front]] === 'R') frontsOnRoad++;
      }
    }
  }
  check('house fronts face roads', fronts > 0 && fronts === frontsOnRoad,
    frontsOnRoad + '/' + fronts);
}

// Picking: every tile centre picks itself, at phone and desktop
// sizes, and the board fits the width with margin.
for (const [w, h, label] of [[390, 844, 'phone'], [1440, 900, 'desktop'], [320, 640, 'narrow phone']]) {
  const geom = boardGeometry(w, h);
  let ok = true;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const c = cellCentre(geom, x, y);
      const picked = pickCell(geom, c.sx, c.sy);
      if (!picked || picked.x !== x || picked.y !== y) ok = false;
    }
  }
  const boardW = SIZE * geom.tw;
  check('picking and fit, ' + label, ok && boardW <= w * 0.95,
    'board ' + Math.round(boardW) + 'px of ' + w + 'px');
}

console.log('\n' + passed + '/' + (passed + failed) + ' checks passed');
if (failed) process.exit(1);
