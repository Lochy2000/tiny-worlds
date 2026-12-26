// character.js: the little walker. Owns position and the random
// stroll along roads, plazas and bridges. Drawing lives in
// render.js; this module only decides where he goes next.

import { SIZE } from './config.js';
import { VARIANTS, isWalkable, DIRS } from './tiles.js';
import { settledVariant, idx, inBoard } from './wfc.js';

function walkableCells(board) {
  const cells = [];
  for (let i = 0; i < board.domains.length; i++) {
    const v = settledVariant(board, i);
    if (v >= 0 && isWalkable(VARIANTS[v])) {
      cells.push({ x: i % SIZE, y: Math.floor(i / SIZE) });
    }
  }
  return cells;
}

export function createCharacter(board) {
  const cells = walkableCells(board);
  const start = cells.length
    ? cells[Math.floor(cells.length / 2)]
    : { x: 4, y: 4 };
  return {
    x: start.x, y: start.y,
    tx: start.x, ty: start.y,
    fromX: start.x, fromY: start.y,
    t: 1, moving: false, wait: 0, lastKey: ''
  };
}

export function updateCharacter(c, board, dt) {
  if (c.t < 1) {
    c.t = Math.min(1, c.t + dt * 1.15);
    const e = c.t * c.t * (3 - 2 * c.t);
    c.x = c.fromX + (c.tx - c.fromX) * e;
    c.y = c.fromY + (c.ty - c.fromY) * e;
    c.moving = c.t < 1;
    return;
  }
  c.moving = false;
  c.wait -= dt;
  if (c.wait > 0) return;

  // If the street under him was re-rolled away, step to the
  // nearest road rather than wandering the rooftops.
  const here = settledVariant(board, idx(Math.round(c.x), Math.round(c.y)));
  if (here < 0 || !isWalkable(VARIANTS[here])) {
    const cells = walkableCells(board);
    if (cells.length) {
      cells.sort((a, b) =>
        (Math.abs(a.x - c.x) + Math.abs(a.y - c.y)) -
        (Math.abs(b.x - c.x) + Math.abs(b.y - c.y)));
      c.x = c.tx = c.fromX = cells[0].x;
      c.y = c.ty = c.fromY = cells[0].y;
    }
    c.wait = 0.6;
    return;
  }

  const cx = Math.round(c.x), cy = Math.round(c.y);
  const options = [];
  for (const d of DIRS) {
    const nx = cx + d.dx, ny = cy + d.dy;
    if (!inBoard(nx, ny)) continue;
    const v = settledVariant(board, idx(nx, ny));
    if (v >= 0 && isWalkable(VARIANTS[v])) {
      options.push({ x: nx, y: ny, key: nx + ',' + ny });
    }
  }
  if (!options.length) { c.wait = 1.2; return; }
  const fresh = options.filter((o) => o.key !== c.lastKey);
  const pool = fresh.length ? fresh : options;
  const next = pool[Math.floor(Math.random() * pool.length)];
  c.lastKey = cx + ',' + cy;
  c.fromX = c.x; c.fromY = c.y;
  c.tx = next.x; c.ty = next.y;
  c.t = 0;
  c.moving = true;
  c.wait = 0.15 + Math.random() * 0.5;
}
