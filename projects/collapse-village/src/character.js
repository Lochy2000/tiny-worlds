// character.js: the little walker. Owns position, velocity and
// the random stroll along roads, plazas and bridges. Drawing
// lives in render.js; this module only decides where she goes
// and how she eases there.
//
// Movement is velocity steering, not a fixed tween: velocity
// eases towards the desired velocity with rate 3.4 per second,
// top speed 1.45 tiles a second, slowing to 45 percent for
// sharp turns and easing arrival at each tile centre. dirF is
// the smoothed facing, speedF the speed as a fraction of top,
// stepPhase drives bob and leg swing in the renderer.

import { SIZE } from './config.js';
import { VARIANTS, isWalkable, DIRS } from './tiles.js';
import { settledVariant, idx, inBoard } from './wfc.js';

export const WALK_TOP_SPEED = 1.45; // tiles per second
export const WALK_EASE_RATE = 3.4;  // per second
export const WALK_TURN_SLOW = 0.45; // fraction kept on sharp turns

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

function walkableAt(board, x, y) {
  if (!inBoard(x, y)) return false;
  const v = settledVariant(board, idx(x, y));
  return v >= 0 && isWalkable(VARIANTS[v]);
}

export function createCharacter(board) {
  const cells = walkableCells(board);
  const start = cells.length
    ? cells[Math.floor(cells.length / 2)]
    : { x: 4, y: 4 };
  return {
    x: start.x, y: start.y,
    tx: start.x, ty: start.y,
    vx: 0, vy: 0,
    dirX: 1, dirY: 0, dirF: 1,
    speedF: 0, stepPhase: 0,
    moving: false, wait: 0, lastKey: ''
  };
}

function chooseNext(c, board) {
  const cx = Math.round(c.x), cy = Math.round(c.y);
  const options = [];
  for (const d of DIRS) {
    const nx = cx + d.dx, ny = cy + d.dy;
    if (walkableAt(board, nx, ny)) {
      options.push({ x: nx, y: ny, key: nx + ',' + ny });
    }
  }
  if (!options.length) { c.wait = 1.2; return false; }
  const fresh = options.filter((o) => o.key !== c.lastKey);
  const pool = fresh.length ? fresh : options;
  const next = pool[Math.floor(Math.random() * pool.length)];
  c.lastKey = cx + ',' + cy;
  c.tx = next.x; c.ty = next.y;
  c.wait = 0.15 + Math.random() * 0.5;
  return true;
}

export function updateCharacter(c, board, dt) {
  if (!(dt > 0)) return;
  const ease = 1 - Math.exp(-dt * WALK_EASE_RATE);

  // If the street under her was re-rolled away, step to the
  // nearest road rather than wandering the rooftops.
  if (!walkableAt(board, Math.round(c.x), Math.round(c.y))) {
    const cells = walkableCells(board);
    if (cells.length) {
      cells.sort((a, b) =>
        (Math.abs(a.x - c.x) + Math.abs(a.y - c.y)) -
        (Math.abs(b.x - c.x) + Math.abs(b.y - c.y)));
      c.x = c.tx = cells[0].x;
      c.y = c.ty = cells[0].y;
      c.vx = 0; c.vy = 0;
    }
    c.wait = 0.6;
  }

  const dx = c.tx - c.x, dy = c.ty - c.y;
  const dist = Math.hypot(dx, dy);
  let wantX = 0, wantY = 0;
  if (dist > 0.03) {
    // Desired speed: full, unless the turn from current heading
    // is sharp, and easing down as she arrives.
    let speed = WALK_TOP_SPEED;
    const cur = Math.hypot(c.vx, c.vy);
    if (cur > 0.05) {
      const dot = (c.vx * dx + c.vy * dy) / (cur * dist);
      if (dot < 0.35) speed *= WALK_TURN_SLOW;
    }
    speed *= Math.min(1, 0.35 + dist * 1.4);
    wantX = (dx / dist) * speed;
    wantY = (dy / dist) * speed;
  } else {
    c.x = c.tx; c.y = c.ty;
    c.wait -= dt;
    if (c.wait <= 0) chooseNext(c, board);
  }

  c.vx += (wantX - c.vx) * ease;
  c.vy += (wantY - c.vy) * ease;

  // Corner-cut guard: never step onto an unwalkable tile. If
  // the eased path would clip one, slide along the axis that
  // stays walkable, or stop.
  let nx = c.x + c.vx * dt;
  let ny = c.y + c.vy * dt;
  if (!walkableAt(board, Math.round(nx), Math.round(ny))) {
    if (walkableAt(board, Math.round(nx), Math.round(c.y))) {
      ny = c.y; c.vy = 0;
    } else if (walkableAt(board, Math.round(c.x), Math.round(ny))) {
      nx = c.x; c.vx = 0;
    } else {
      nx = c.x; ny = c.y; c.vx = 0; c.vy = 0;
    }
  }
  c.x = nx; c.y = ny;

  const speed = Math.hypot(c.vx, c.vy);
  c.speedF = Math.min(1, speed / WALK_TOP_SPEED);
  c.moving = speed > 0.04;
  if (speed > 0.04) {
    c.dirX = c.vx / speed;
    c.dirY = c.vy / speed;
    // Screen facing: east and south run right on screen.
    const facing = (c.dirX - c.dirY) >= 0 ? 1 : -1;
    c.dirF += (facing - c.dirF) * Math.min(1, dt * 6);
    c.stepPhase += dt * (4 + 7 * c.speedF);
  }
}
