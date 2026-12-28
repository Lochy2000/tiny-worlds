// main.js: wiring. Owns game state (board, tool, day and
// season cycle, auto-collapse, undo) and the animation loop.
// Rules live in wfc.js, timing in cycle.js, drawing in
// render.js, labels in ui.js.

import { SIZE, START_SETTLED, SPEEDS, SEASONS } from './config.js';
import {
  createBoard, initialise, collapseAt, forceCategory, autoStep,
  rerollUnlocked, rerollTile, counts, snapshot, restore,
  settledVariant, idx
} from './wfc.js';
import { VARIANTS } from './tiles.js';
import { drawScene, paletteForBlend } from './render.js';
import {
  createCycle, updateCycle, jumpSeason, nightFactor,
  seasonBlend, winterFactor
} from './cycle.js';
import { createCharacter, updateCharacter } from './character.js';
import { attachInput } from './input.js';
import { createUi } from './ui.js';
import { pop, thud, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
let seed = parseInt(params.get('seed'), 10);
if (!Number.isFinite(seed)) seed = Math.floor(Math.random() * 900000) + 100000;

let board = initialise(createBoard(seed), START_SETTLED);
let character = createCharacter(board);
let tool = 'collapse';
const cycle = createCycle();
let auto = false;
let speedIndex = 0;
let autoClock = 0;
let hover = null;
const ripples = new Map();
const undoStack = [];

const ui = createUi({ onTool, onAction });

// Screen bands taken by the top labels and the tool row. The
// board centres between them, so a tall phone gets the island
// in the middle instead of up under the counters. Measured
// from the DOM, so safe areas and wrapped rows count too.
function layoutInsets() {
  const topbar = document.getElementById('topbar');
  const bottombar = document.getElementById('bottombar');
  return {
    top: Math.ceil(topbar.getBoundingClientRect().bottom) + 10,
    bottom: Math.ceil(bottombar.getBoundingClientRect().height) + 10
  };
}

function currentPalette() {
  return paletteForBlend(seasonBlend(cycle));
}

function viewState(extra) {
  return {
    board,
    palette: currentPalette(),
    nightF: nightFactor(cycle.dayPhase),
    winterF: winterFactor(cycle),
    character,
    ...extra
  };
}

function refresh() {
  ui.updateCounters(counts(board), seed, SEASONS[cycle.seasonIdx]);
  ui.setTool(tool);
  ui.setActionLabel('season', 'Season: ' + SEASONS[cycle.seasonIdx]);
  ui.setActionLabel('auto', auto ? 'Pause' : 'Auto');
  ui.setActionActive('auto', auto);
  ui.setActionLabel('speed', 'Speed ' + SPEEDS[speedIndex] + 'x');
  ui.setActionLabel('sound', isMuted() ? 'Sound off' : 'Sound on');
  document.body.classList.toggle(
    'night', nightFactor(cycle.dayPhase) > 0.45);
}

function pushUndo() {
  undoStack.push(snapshot(board));
  if (undoStack.length > 60) undoStack.shift();
}

function markRipples(changed) {
  const now = performance.now();
  for (const i of changed) ripples.set(i, now);
}

function applyResult(res, pitch) {
  if (res.ok) {
    markRipples(res.changed);
    pop(pitch);
    refresh();
  }
  return res.ok;
}

function onTap(x, y) {
  const i = idx(x, y);
  if (tool === 'lock') {
    if (settledVariant(board, i) < 0) {
      ui.say('Only settled tiles can lock.');
      thud();
      return;
    }
    pushUndo();
    board.locked[i] = !board.locked[i];
    markRipples([i]);
    pop(board.locked[i] ? 0.8 : 1.2);
    ui.say(board.locked[i] ? 'Locked. Re-roll will keep it.' : 'Lock off.');
    refresh();
    return;
  }

  pushUndo();
  let res;
  if (tool === 'collapse') {
    // Tapping a settled tile re-rolls just that tile.
    res = settledVariant(board, i) >= 0
      ? rerollTile(board, x, y)
      : collapseAt(board, x, y);
    if (!res.ok) {
      undoStack.pop();
      ui.say(res.locked ? 'That tile is locked.' : 'The rules resist. Nothing fits there now.');
      thud();
      return;
    }
    applyResult(res, 1);
    if (counts(board).settled === SIZE * SIZE) {
      ui.say('Village complete. Lock what you love and re-roll the rest.');
    }
    return;
  }

  // Force tools: river, road, house, trees.
  res = forceCategory(board, x, y, tool);
  if (!res.ok) {
    undoStack.pop();
    ui.say(res.locked ? 'That tile is locked.' : 'The rules resist. Try another tile.');
    thud();
    return;
  }
  applyResult(res, tool === 'river' ? 0.7 : tool === 'house' ? 1.15 : 0.95);
}

function onTool(next) {
  tool = next;
  refresh();
}

function reseed(newSeed) {
  seed = newSeed;
  board = initialise(createBoard(seed), START_SETTLED);
  character = createCharacter(board);
  undoStack.length = 0;
  ripples.clear();
  auto = false;
  const url = new URL(location.href);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);
  ui.say('New village, seed ' + seed + '.');
  refresh();
}

function postcard() {
  const off = document.createElement('canvas');
  off.width = 1200;
  off.height = 1200;
  const octx = off.getContext('2d');
  drawScene(octx, off.width, off.height, viewState({
    time: performance.now() / 1000, now: performance.now(),
    ripples: null, hover: null,
    layout: { top: 36, bottom: 96 }
  }));
  octx.fillStyle =
    nightFactor(cycle.dayPhase) > 0.45 ? '#F3EFE6' : '#1A1714';
  octx.font = '500 30px "IBM Plex Mono", monospace';
  octx.fillText('Collapse Village - seed ' + seed, 36, off.height - 36);
  off.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'collapse-village-' + seed + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

function onAction(action) {
  if (action === 'auto') {
    auto = !auto;
    if (auto && counts(board).settled === SIZE * SIZE) {
      ui.say('Already settled. Re-roll or reseed.');
      auto = false;
    }
  } else if (action === 'speed') {
    speedIndex = (speedIndex + 1) % SPEEDS.length;
  } else if (action === 'undo') {
    const snap = undoStack.pop();
    if (snap) {
      restore(board, snap);
      ui.say('Undone.');
      pop(0.6);
    } else {
      ui.say('Nothing to undo.');
    }
  } else if (action === 'reroll') {
    pushUndo();
    const res = rerollUnlocked(board);
    if (res.ok) {
      markRipples(res.changed);
      pop(0.85);
      ui.say('Re-rolled. Locked tiles stayed.');
    } else {
      undoStack.pop();
      ui.say('The locked tiles leave no village. Free one up.');
      thud();
    }
  } else if (action === 'season') {
    jumpSeason(cycle, currentPalette());
    ui.say(SEASONS[cycle.seasonIdx] + '.');
  } else if (action === 'reseed') {
    reseed(Math.floor(Math.random() * 900000) + 100000);
    return;
  } else if (action === 'postcard') {
    postcard();
    ui.say('Postcard saved.');
  } else if (action === 'sound') {
    setMuted(!isMuted());
    if (!isMuted()) pop(1);
  }
  refresh();
}

attachInput(canvas, {
  layout: layoutInsets,
  onTap,
  onHover(cell) { hover = cell; },
  onKey(key) {
    const tools = { 1: 'collapse', 2: 'river', 3: 'road', 4: 'house', 5: 'trees', 6: 'lock' };
    if (tools[key]) onTool(tools[key]);
    else if (key === ' ') onAction('auto');
    else if (key === 'u') onAction('undo');
    else if (key === 'r') onAction('reroll');
    else if (key === 'm') onAction('sound');
  }
});

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();
refresh();
ui.say('Tap a ghost tile to collapse it.');

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (auto) {
    autoClock += dt * SPEEDS[speedIndex];
    while (autoClock > 0.32) {
      autoClock -= 0.32;
      pushUndo();
      const res = autoStep(board);
      if (!res.ok || res.done) {
        auto = false;
        if (res.done) ui.say('Village complete.');
        refresh();
        break;
      }
      markRipples(res.changed);
      pop(0.9 + Math.random() * 0.3);
      refresh();
    }
  }

  const seasonChanged = updateCycle(cycle, dt, currentPalette);
  const isNight = nightFactor(cycle.dayPhase) > 0.45;
  if (seasonChanged ||
      document.body.classList.contains('night') !== isNight) {
    refresh();
  }
  updateCharacter(character, board, dt);
  for (const [i, start] of ripples) {
    if (now - start > 700) ripples.delete(i);
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawScene(ctx, innerWidth, innerHeight, viewState({
    time: now / 1000, now, ripples, hover,
    layout: layoutInsets()
  }));
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Named so the tile kinds read in one place for anyone tracing
// a counter back to its source.
export const TILE_KINDS = [...new Set(VARIANTS.map((v) => v.kind))];
