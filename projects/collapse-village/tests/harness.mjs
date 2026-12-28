// harness.mjs: logic measurements for Collapse Village.
// Run with: node tests/harness.mjs
// These checks prove the solver. They do not prove the look.

import { readFileSync } from 'node:fs';
import {
  SIZE, START_SETTLED, DAY_CYCLE, DAY_START_PHASE,
  SEASON_HOLD, SEASON_FADE, SEASON_JUMP_FADE
} from '../src/config.js';
import {
  createCycle, updateCycle, jumpSeason, nightFactor,
  seasonBlend, winterFactor
} from '../src/cycle.js';
import { paletteForBlend, blendPalette } from '../src/render.js';
import {
  createCharacter, updateCharacter,
  WALK_TOP_SPEED, WALK_EASE_RATE
} from '../src/character.js';
import { VARIANTS, socketsFit } from '../src/tiles.js';
import {
  createBoard, initialise, collapseAt, forceCategory, autoStep,
  solveAll, rerollUnlocked, rerollTile, settledCount, checkBoard,
  counts, snapshot, restore
} from '../src/wfc.js';
import {
  boardGeometry, boardBounds, pickCell, cellCentre,
  drawCharacter, TRAVELLER_DRAW
} from '../src/render.js';
import { COLOURS, PROPORTIONS }
  from '../../../shared/character-spec.js';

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

// Layout: the board centres in the band between the top labels
// and the tool row, at tall-phone, phone, narrow and desktop
// sizes. Regression for the 28 Dec phone screenshot: board up
// under the counters, empty bottom half. Picking must stay
// exact at the centred position, since input uses the same
// layout insets as the frame.
for (const [w, h, top, bottom, label] of [
  [390, 867, 104, 64, 'tall phone 1080x2400 aspect'],
  [390, 844, 104, 64, 'phone'],
  [320, 640, 100, 60, 'narrow phone'],
  [1440, 900, 104, 64, 'desktop'],
  [1200, 1200, 36, 96, 'postcard']
]) {
  const geom = boardGeometry(w, h, { top, bottom });
  const b = boardBounds(geom);
  const bandCentre = top + (h - top - bottom) / 2;
  const boardCentre = (b.top + b.bottom) / 2;
  let picking = true;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const c = cellCentre(geom, x, y);
      const picked = pickCell(geom, c.sx, c.sy);
      if (!picked || picked.x !== x || picked.y !== y) picking = false;
    }
  }
  check('board centred in band, ' + label,
    Math.abs(boardCentre - bandCentre) < 1 &&
    b.top >= top - 1 && b.bottom <= h - bottom + 1 &&
    b.left >= 0 && b.right <= w,
    'top ' + Math.round(b.top) + ' bottom ' + Math.round(b.bottom) +
    ' band ' + top + '..' + (h - bottom) +
    ' centre off by ' + Math.abs(boardCentre - bandCentre).toFixed(2));
  check('picking exact after centring, ' + label, picking);
}

// Declutter shell: one tool row, one Menu, no Night button,
// no second action row, visible build marker.
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const tools = [...html.matchAll(/data-tool="(\w+)"/g)].map((m) => m[1]);
  const actions = [...html.matchAll(/data-action="(\w+)"/g)].map((m) => m[1]);
  check('tool row is the game only',
    tools.join() === 'collapse,river,road,house,trees,lock', tools.join());
  check('menu holds the rest, no night',
    actions.join() ===
      'auto,speed,season,undo,reroll,reseed,postcard,sound,help' &&
      !html.includes('id="actions"'), actions.join());
  check('visible build marker',
    (html.match(/collapse-layout-2026-12-28/g) || []).length >= 2);
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  check('hint fades at 6.5s', css.includes('hintFade 6.5s'));
  const ui = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8');
  check('menu stay-open set',
    ui.includes("new Set(['speed', 'season', 'sound'])"));
}

// Day cycle: 240s, start phase, night factor shape.
{
  check('day cycle constants',
    DAY_CYCLE === 240 && DAY_START_PHASE === 0.14);
  const noon = nightFactor(0.25), mid = nightFactor(0.75);
  const duskMid = nightFactor(0.52), dawnMid = nightFactor(0);
  check('night factor noon and midnight', noon === 0 && mid === 1,
    'noon ' + noon + ' midnight ' + mid);
  check('night factor eases dusk and dawn',
    duskMid > 0.2 && duskMid < 0.95 && dawnMid > 0.05 && dawnMid < 0.8,
    'dusk ' + duskMid.toFixed(3) + ' dawn ' + dawnMid.toFixed(3));
  let maxStep = 0, prev = nightFactor(0);
  for (let i = 1; i <= 2400; i++) {
    const v = nightFactor(i / 2400);
    maxStep = Math.max(maxStep, Math.abs(v - prev));
    prev = v;
  }
  check('night factor has no jump', maxStep < 0.02,
    'max step per 0.1s ' + maxStep.toFixed(4));
  const c = createCycle();
  updateCycle(c, 60, null);
  check('phase advances a quarter in 60s',
    Math.abs(c.dayPhase - 0.39) < 1e-9, 'phase ' + c.dayPhase);
}

// Seasons: 90s hold, 12s fade, manual 1.2s jump resets clock,
// palette snapshot means a mid-fade jump does not snap.
{
  check('season constants',
    SEASON_HOLD === 90 && SEASON_FADE === 12 &&
    SEASON_JUMP_FADE === 1.2);
  const c = createCycle();
  let changed = false;
  for (let t = 0; t < 90; t += 0.5) {
    changed = updateCycle(c, 0.5, () => paletteForBlend(seasonBlend(c))) || changed;
  }
  check('season turns itself after 90s',
    changed && c.seasonIdx === 1 && c.fade && c.fade.dur === 12,
    'season ' + c.seasonIdx);
  const midPalette = paletteForBlend(seasonBlend(c));
  jumpSeason(c, midPalette);
  const after = paletteForBlend(seasonBlend(c));
  check('mid-fade jump does not snap',
    c.seasonIdx === 2 && c.fade.dur === 1.2 && c.seasonClock === 0 &&
    after.grass === midPalette.grass,
    after.grass + ' vs ' + midPalette.grass);
  for (let t = 0; t < 1.3; t += 0.1) updateCycle(c, 0.1, null);
  check('jump fade completes', c.fade === null);
  const w = createCycle();
  w.seasonIdx = 3;
  check('winter factor and snow gate', winterFactor(w) === 1);
  const blended = blendPalette(
    { grass: '#000000' }, { grass: '#FFFFFF' }, 0.5);
  check('palette blend midpoint', blended.grass === 'rgb(128,128,128)',
    blended.grass);
}

// Walker: eased velocity, top speed, facing and step phase,
// stays on walkable tiles over a long stroll.
{
  check('walker constants',
    WALK_TOP_SPEED === 1.45 && WALK_EASE_RATE === 3.4);
  const b = initialise(createBoard(481516), START_SETTLED);
  solveAll(b);
  const c = createCharacter(b);
  let maxSpeed = 0, offRoad = 0, moved = 0;
  let px = c.x, py = c.y;
  for (let t = 0; t < 120; t += 1 / 60) {
    updateCharacter(c, b, 1 / 60);
    maxSpeed = Math.max(maxSpeed, Math.hypot(c.vx, c.vy));
    moved += Math.hypot(c.x - px, c.y - py);
    px = c.x; py = c.y;
    const v = b.domains[Math.round(c.y) * SIZE + Math.round(c.x)][0];
    if (!VARIANTS[v] || ![ 'road', 'plaza', 'bridge' ].includes(VARIANTS[v].kind)) {
      // Rounded cell can be a house frontage neighbour at a
      // corner; count only clear violations far from a road.
      offRoad++;
    }
  }
  check('walker speed capped and moving',
    maxSpeed <= WALK_TOP_SPEED + 0.01 && moved > 20,
    'max ' + maxSpeed.toFixed(3) + ' tiles/s, moved ' +
    moved.toFixed(1) + ' tiles in 120s');
  check('walker mostly on streets', offRoad < 60,
    offRoad + ' of 7200 frames rounded off street');
  check('walker facing and step phase live',
    Math.abs(c.dirF) <= 1 && c.stepPhase > 10,
    'dirF ' + c.dirF.toFixed(2) + ' phase ' + c.stepPhase.toFixed(1));
}

// Traveller: the walker is the shared character, drawn flat.
// Canonical palette and proportions from shared/character-spec.js,
// front-side face toward the camera, pack toward the back,
// scarf trailing opposite the walk. Logic only; the look still
// wants eyes on the preview.
{
  const render = readFileSync(
    new URL('../src/render.js', import.meta.url), 'utf8');
  check('traveller imports the shared spec',
    render.includes("from '../../../shared/character-spec.js'") &&
    render.includes('COLOURS') && render.includes('PROPORTIONS'));
  check('old wanderer colours gone',
    !render.includes('#2E4A5E') && !render.includes('#33414E') &&
    !render.includes('#E8B98F'));
  check('head about 30 percent of height',
    Math.abs(TRAVELLER_DRAW.headRatio - 0.30) < 0.01 &&
    Math.abs(TRAVELLER_DRAW.headRatio -
      2 * PROPORTIONS.headRadius / PROPORTIONS.height) < 1e-9,
    'ratio ' + TRAVELLER_DRAW.headRatio.toFixed(3));
  check('brim wider than the head',
    TRAVELLER_DRAW.brimRatio > TRAVELLER_DRAW.headRatio,
    'brim ' + TRAVELLER_DRAW.brimRatio.toFixed(3));

  // Draw all four cardinal facings against a recording stub
  // and collect every colour the figure actually uses.
  function drawFacing(dirX, dirY) {
    const styles = [];
    const ctx = { globalAlpha: 1 };
    for (const m of ['beginPath', 'ellipse', 'arc', 'fill', 'stroke',
      'moveTo', 'lineTo', 'quadraticCurveTo', 'closePath', 'fillRect',
      'save', 'restore', 'translate', 'scale', 'rotate']) {
      ctx[m] = () => {};
    }
    for (const prop of ['fillStyle', 'strokeStyle', 'lineWidth',
      'lineCap', 'lineJoin']) {
      let value = '';
      Object.defineProperty(ctx, prop, {
        get: () => value,
        set: (v) => { value = v; styles.push(String(v)); }
      });
    }
    const geom = boardGeometry(1440, 900);
    drawCharacter(ctx, geom, {
      time: 2, nightF: 0,
      character: {
        x: 4, y: 4, dirX, dirY,
        dirF: (dirX - dirY) >= 0 ? 1 : -1,
        speedF: 1, stepPhase: 1.2
      }
    });
    return styles.join(' ');
  }
  const rgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return 'rgb(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) +
      ',' + (n & 255) + ')';
  };
  const facings = {
    east: drawFacing(1, 0), south: drawFacing(0, 1),
    north: drawFacing(0, -1), west: drawFacing(-1, 0)
  };
  const identity = ['brick', 'ochre', 'coat', 'skin', 'cream',
    'trousers', 'hairBoots', 'brown'];
  for (const [name, styles] of Object.entries(facings)) {
    check('traveller palette, ' + name,
      identity.every((key) => styles.includes(rgb(COLOURS[key]))),
      identity.filter((key) => !styles.includes(rgb(COLOURS[key])))
        .join(',') || 'all present');
  }
  check('face colours only toward the camera',
    facings.east.includes(rgb(COLOURS.cheek)) &&
    facings.south.includes(rgb(COLOURS.cheek)) &&
    !facings.north.includes(rgb(COLOURS.cheek)) &&
    !facings.west.includes(rgb(COLOURS.cheek)));
  check('bedroll and canteen every facing',
    Object.values(facings).every((styles) =>
      styles.includes(rgb(COLOURS.cream)) &&
      styles.includes(rgb(COLOURS.canteen))));
}

console.log('\n' + passed + '/' + (passed + failed) + ' checks passed');
if (failed) process.exit(1);
