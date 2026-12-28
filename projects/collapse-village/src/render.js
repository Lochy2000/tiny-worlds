// render.js: isometric canvas drawing. Owns geometry, tile art,
// season palettes, night blend, ghost hints, ripples and the
// character sprite. Day and season timing lives in cycle.js;
// main passes nightF (0 day to 1 night), the blended season
// palette and winterF in the view.
// No game state lives here; main passes a view object in.
//
// Geometry: tile (x, y) centre sits at
//   sx = ox + (x - y) * tw / 2
//   sy = oy + (x + y) * th / 2      with th = tw / 2
// so east runs down-right and south runs down-left. Picking is
// the same equations solved backwards, in pickCell below.
// Painter order is by x + y, back row first, which is what makes
// houses overlap the tiles behind them correctly.

import { SIZE, COL } from './config.js';
import { VARIANTS } from './tiles.js';
import { settledVariant } from './wfc.js';
// The walker is the same traveller as every other piece. The
// palette and proportions come from the shared spec, pure data,
// so this flat drawing cannot drift into a different person.
import { COLOURS, PROPORTIONS }
  from '../../../shared/character-spec.js';

// Visual extent of the island in tile-width units, measured
// from oy (the centre of tile 0,0). Above covers the church
// spire on the back tile; below covers the front diamond point
// plus the cliff drop. Centring uses these, so the whole
// island, cliff included, sits in the middle of the band
// between the top labels and the tool row. Anchoring oy near
// the top of the screen instead left tall phones with the
// board up under the counters and an empty bottom half.
export const BOARD_VISUAL = { above: 1.42, below: 5.10 };

export function boardBounds(geom) {
  return {
    top: geom.oy - BOARD_VISUAL.above * geom.tw,
    bottom: geom.oy + BOARD_VISUAL.below * geom.tw,
    left: geom.ox - SIZE * geom.tw / 2,
    right: geom.ox + SIZE * geom.tw / 2
  };
}

export function boardGeometry(w, h, layout) {
  // layout.top and layout.bottom are the screen bands taken by
  // the top labels and the tool row, in CSS pixels, measured
  // by main.js. The board is centred in what is left. With no
  // layout (the postcard) it centres in the whole frame.
  const top = layout && layout.top ? layout.top : 0;
  const bottom = layout && layout.bottom ? layout.bottom : 0;
  const bandH = Math.max(120, h - top - bottom);
  const visualH = BOARD_VISUAL.above + BOARD_VISUAL.below;
  const twByWidth = (w * 0.94) / SIZE;
  const twByHeight = bandH / visualH;
  const tw = Math.min(twByWidth, twByHeight);
  const th = tw / 2;
  const bandCentre = top + bandH / 2;
  return {
    tw, th,
    ox: w / 2,
    oy: bandCentre -
      (BOARD_VISUAL.below - BOARD_VISUAL.above) / 2 * tw,
    cliff: tw * 0.85,
    layoutTop: top,
    layoutBottom: bottom
  };
}

export function cellCentre(geom, x, y) {
  return {
    sx: geom.ox + (x - y) * geom.tw / 2,
    sy: geom.oy + (x + y) * geom.th / 2
  };
}

export function pickCell(geom, px, py) {
  const a = (px - geom.ox) / (geom.tw / 2);   // x - y
  const b = (py - geom.oy) / (geom.th / 2);   // x + y
  const x = Math.round((a + b) / 2);
  const y = Math.round((b - a) / 2);
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return null;
  // Reject taps in the diamond corners that belong to no tile.
  const c = cellCentre(geom, x, y);
  const inside = Math.abs(px - c.sx) / (geom.tw / 2) +
    Math.abs(py - c.sy) / (geom.th / 2) <= 1.02;
  return inside ? { x, y } : null;
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.round(((n >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((n >> 8) & 255) * f));
  const b = Math.min(255, Math.round((n & 255) * f));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

function mix(a, b, t) { return a + (b - a) * t; }

function hexRgb(colour) {
  // Palettes start as hex, snapshots come back as rgb() strings.
  if (colour.startsWith('rgb')) {
    return colour.match(/\d+/g).slice(0, 3).map(Number);
  }
  const n = parseInt(colour.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function lerpColour(a, b, t) {
  const ca = hexRgb(a), cb = hexRgb(b);
  return 'rgb(' + ca.map((v, i) => Math.round(mix(v, cb[i], t))).join(',') + ')';
}

// Window and lamp warmth over nightF 0.2 to 0.65.
function lampT(nightF) {
  const t = Math.min(1, Math.max(0, (nightF - 0.2) / 0.45));
  return t * t * (3 - 2 * t);
}

// Deterministic per-cell jitter, so trees and flowers sit in the
// same place every frame and every visit.
function hash(x, y, salt) {
  let n = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const SEASON_GROUND = [
  { grass: '#7FA05F', meadow: '#8FAE68', forest: '#5C7F4C', field: '#B7A15E', tree: '#4A6B3F', sky: '#EAF0E2' },
  { grass: '#6E8B57', meadow: '#7C9A5E', forest: '#4A6B3F', field: '#C98A1B', tree: '#3E5F36', sky: '#E6EFE4' },
  { grass: '#9A8B52', meadow: '#A8945A', forest: '#7A6238', field: '#A63A2A', tree: '#B45A28', sky: '#F0E7D8' },
  { grass: '#E4E7DC', meadow: '#E9EBE0', forest: '#C9D2C4', field: '#D9C3A3', tree: '#5C7263', sky: '#E8ECEE' }
];

export function seasonPalette(i) {
  return { ...SEASON_GROUND[i] };
}

export function blendPalette(a, b, t) {
  const out = {};
  for (const k of Object.keys(b)) out[k] = lerpColour(a[k], b[k], t);
  return out;
}

// Palette on screen for a season blend state from cycle.js.
// fromPalette, when set, is the snapshot taken as the fade
// started, so a jump mid-fade blends from what was showing.
export function paletteForBlend(blend) {
  const from = blend.fromPalette || SEASON_GROUND[blend.fromIdx];
  if (blend.t >= 1) return { ...SEASON_GROUND[blend.toIdx] };
  return blendPalette(from, SEASON_GROUND[blend.toIdx], blend.t);
}

function diamond(ctx, cx, cy, tw, th) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - th / 2);
  ctx.lineTo(cx + tw / 2, cy);
  ctx.lineTo(cx, cy + th / 2);
  ctx.lineTo(cx - tw / 2, cy);
  ctx.closePath();
}

// Edge midpoints for sockets N E S W, as offsets from centre.
function edgeMid(geom, dir) {
  const { tw, th } = geom;
  return [
    { dx: tw / 4, dy: -th / 4 },   // N, neighbour up-right
    { dx: tw / 4, dy: th / 4 },    // E, neighbour down-right
    { dx: -tw / 4, dy: th / 4 },   // S, neighbour down-left
    { dx: -tw / 4, dy: -th / 4 }   // W, neighbour up-left
  ][dir];
}

function arms(ctx, geom, cx, cy, sockets, letter, colour, width) {
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  for (let d = 0; d < 4; d++) {
    if (sockets[d] !== letter) continue;
    const m = edgeMid(geom, d);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + m.dx * 2, cy + m.dy * 2);
    ctx.stroke();
  }
}

function drawTree(ctx, geom, cx, cy, palette, nightF, winterF, scale) {
  const tw = geom.tw * scale;
  ctx.strokeStyle = shade(COL.roofDark, mix(1, 0.6, nightF));
  ctx.lineWidth = Math.max(1.5, tw * 0.06);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - tw * 0.34);
  ctx.stroke();
  ctx.fillStyle = shade(palette.tree, mix(1, 0.55, nightF));
  for (const [ox, oy, r] of [[0, -0.52, 0.30], [-0.16, -0.38, 0.21], [0.16, -0.38, 0.21]]) {
    ctx.beginPath();
    ctx.arc(cx + ox * tw, cy + oy * tw, r * tw, 0, Math.PI * 2);
    ctx.fill();
  }
  if (winterF > 0.5) {
    ctx.fillStyle = 'rgba(243,239,230,' +
      (0.9 * Math.min(1, (winterF - 0.5) * 2)).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(cx, cy - tw * 0.62, tw * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBuilding(ctx, geom, cx, cy, variant, x, y, nightF, winterF) {
  const tw = geom.tw, th = geom.th;
  const tall = variant.kind === 'church' ? 1.5 : variant.kind === 'shop' ? 0.95 : 1;
  const bw = tw * 0.52, bh = th * 0.52, wall = tw * 0.40 * tall;
  const dim = mix(1, 0.72, nightF);
  const wallCol = variant.kind === 'church' ? COL.paper
    : variant.kind === 'shop' ? '#E8D9B8' : COL.cream;
  const roofCol = variant.kind === 'church' ? COL.teal
    : variant.kind === 'cottage' ? COL.ochre : COL.brick;

  // Two wall faces, left darker than right.
  ctx.fillStyle = shade(wallCol, dim * 0.82);
  ctx.beginPath();
  ctx.moveTo(cx - bw / 2, cy);
  ctx.lineTo(cx, cy + bh / 2);
  ctx.lineTo(cx, cy + bh / 2 - wall);
  ctx.lineTo(cx - bw / 2, cy - wall);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(wallCol, dim);
  ctx.beginPath();
  ctx.moveTo(cx + bw / 2, cy);
  ctx.lineTo(cx, cy + bh / 2);
  ctx.lineTo(cx, cy + bh / 2 - wall);
  ctx.lineTo(cx + bw / 2, cy - wall);
  ctx.closePath(); ctx.fill();

  // Roof: two slabs meeting at a ridge running back-left.
  const rh = tw * 0.26 * tall;
  ctx.fillStyle = shade(roofCol, dim * 0.8);
  ctx.beginPath();
  ctx.moveTo(cx - bw / 2 - 2, cy - wall);
  ctx.lineTo(cx, cy + bh / 2 - wall);
  ctx.lineTo(cx, cy + bh / 2 - wall - rh);
  ctx.lineTo(cx - bw / 2 - 2, cy - wall - rh);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(roofCol, dim);
  ctx.beginPath();
  ctx.moveTo(cx + bw / 2 + 2, cy - wall);
  ctx.lineTo(cx, cy + bh / 2 - wall);
  ctx.lineTo(cx, cy + bh / 2 - wall - rh);
  ctx.lineTo(cx + bw / 2 + 2, cy - wall - rh);
  ctx.closePath(); ctx.fill();

  if (winterF > 0.5) {
    ctx.fillStyle = 'rgba(243,239,230,' +
      (0.85 * Math.min(1, (winterF - 0.5) * 2)).toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(cx - bw / 2 - 2, cy - wall - rh);
    ctx.lineTo(cx, cy + bh / 2 - wall - rh);
    ctx.lineTo(cx + bw / 2 + 2, cy - wall - rh);
    ctx.lineTo(cx, cy - wall - rh - tw * 0.06);
    ctx.closePath(); ctx.fill();
  }

  if (variant.kind === 'church') {
    // Tower and spire at the back corner.
    const tx = cx - bw * 0.28, ty = cy - wall - rh * 0.4;
    ctx.fillStyle = shade(COL.paper, dim);
    ctx.fillRect(tx - tw * 0.09, ty - tw * 0.34, tw * 0.18, tw * 0.38);
    ctx.fillStyle = shade(COL.teal, dim);
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.13, ty - tw * 0.34);
    ctx.lineTo(tx + tw * 0.13, ty - tw * 0.34);
    ctx.lineTo(tx, ty - tw * 0.62);
    ctx.closePath(); ctx.fill();
  } else if (hash(x, y, 7) > 0.45) {
    ctx.fillStyle = shade(COL.stone, dim);
    ctx.fillRect(cx + bw * 0.18, cy - wall - rh - tw * 0.10, tw * 0.09, tw * 0.16);
  }

  // Door on the frontage side, windows either side of it. The
  // front socket direction tells us which face the door is on.
  const front = variant.sockets.indexOf('F');
  const m = edgeMid(geom, front);
  const doorX = cx + m.dx * 0.72, doorY = cy + m.dy * 0.72;
  ctx.fillStyle = shade(COL.roofDark, dim);
  ctx.fillRect(doorX - tw * 0.055, doorY - tw * 0.20, tw * 0.11, tw * 0.20);
  if (variant.kind === 'shop') {
    ctx.fillStyle = shade(COL.brick, dim);
    ctx.fillRect(doorX - tw * 0.16, doorY - tw * 0.27, tw * 0.32, tw * 0.07);
  }
  const winCol = lerpColour('#4E93A4', '#F2C14E', lampT(nightF));
  ctx.fillStyle = winCol;
  for (const s of [-1, 1]) {
    const wx = cx + s * bw * 0.26, wy = cy + bh * 0.10 - wall * 0.55;
    ctx.fillRect(wx - tw * 0.045, wy, tw * 0.09, tw * 0.11);
    if (nightF > 0.05) {
      ctx.fillStyle = 'rgba(242,193,78,' +
        (0.25 * lampT(nightF)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(wx, wy + tw * 0.05, tw * 0.13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = winCol;
    }
  }
}

function drawTile(ctx, geom, view, x, y) {
  const { board, palette, nightF, winterF } = view;
  const i = y * SIZE + x;
  const { sx: cx, sy: cy } = cellCentre(geom, x, y);
  const { tw, th, cliff } = geom;
  const dim = mix(1, 0.62, nightF);
  const ground = palette;

  // Cliff faces on the two front edges of the island.
  if (y === SIZE - 1) {
    ctx.fillStyle = shade(COL.cliffDark, dim);
    ctx.beginPath();
    ctx.moveTo(cx - tw / 2, cy);
    ctx.lineTo(cx, cy + th / 2);
    ctx.lineTo(cx, cy + th / 2 + cliff);
    ctx.lineTo(cx - tw / 2, cy + cliff);
    ctx.closePath(); ctx.fill();
  }
  if (x === SIZE - 1) {
    ctx.fillStyle = shade(COL.cliff, dim);
    ctx.beginPath();
    ctx.moveTo(cx + tw / 2, cy);
    ctx.lineTo(cx, cy + th / 2);
    ctx.lineTo(cx, cy + th / 2 + cliff);
    ctx.lineTo(cx + tw / 2, cy + cliff);
    ctx.closePath(); ctx.fill();
  }

  const variantId = settledVariant(board, i);
  if (variantId < 0) {
    // Ghost tile: pale diamond, faint dots for how many variants
    // it could still become. Fewer dots, closer to settled.
    ctx.fillStyle = 'rgba(' +
      Math.round(mix(243, 90, nightF)) + ',' +
      Math.round(mix(239, 104, nightF)) + ',' +
      Math.round(mix(230, 120, nightF)) + ',' +
      mix(0.75, 0.55, nightF).toFixed(3) + ')';
    diamond(ctx, cx, cy, tw, th);
    ctx.fill();
    ctx.strokeStyle = nightF > 0.45
      ? 'rgba(243,239,230,0.25)' : 'rgba(26,23,20,0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const n = Math.min(board.domains[i].length, 12);
    ctx.fillStyle = nightF > 0.45
      ? 'rgba(243,239,230,0.5)' : 'rgba(26,23,20,0.35)';
    for (let k = 0; k < n; k++) {
      const a = (k / Math.max(n, 1)) * Math.PI * 2;
      const r = n === 1 ? 0 : 0.22;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * tw * r, cy + Math.sin(a) * th * r,
        Math.max(1.2, tw * 0.022), 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  const v = VARIANTS[variantId];
  let base = ground.grass;
  if (v.kind === 'meadow') base = ground.meadow;
  if (v.kind === 'forest') base = ground.forest;
  if (v.kind === 'field') base = ground.field;
  if (v.kind === 'sand') base = COL.sand;
  if (v.kind === 'pond') base = COL.water;
  if (v.kind === 'plaza') base = '#D8C6A4';
  ctx.fillStyle = shade(base, dim * (0.96 + hash(x, y, 3) * 0.08));
  diamond(ctx, cx, cy, tw, th);
  ctx.fill();
  ctx.strokeStyle = 'rgba(26,23,20,0.10)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  diamond(ctx, cx, cy, tw, th);
  ctx.clip();

  if (v.sockets.includes('W') && v.kind !== 'pond') {
    arms(ctx, geom, cx, cy, v.sockets, 'W', shade(COL.water, dim), tw * 0.34);
    arms(ctx, geom, cx, cy, v.sockets, 'W', shade(COL.waterLight, dim), tw * 0.16);
  }
  if (v.kind === 'pond') {
    ctx.fillStyle = shade(COL.waterLight, dim);
    ctx.beginPath();
    ctx.ellipse(cx, cy, tw * 0.30, th * 0.30, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (v.kind === 'spring') {
    ctx.fillStyle = shade(COL.stone, dim);
    for (const [ox, oy] of [[-0.2, 0.05], [0.18, 0.1], [0, -0.12]]) {
      ctx.beginPath();
      ctx.arc(cx + ox * tw, cy + oy * tw, tw * 0.10, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (v.sockets.includes('R')) {
    if (v.kind === 'plaza') {
      ctx.fillStyle = shade(COL.road, dim);
      diamond(ctx, cx, cy, tw * 0.82, th * 0.82);
      ctx.fill();
      ctx.strokeStyle = shade(COL.stone, dim);
      ctx.stroke();
    } else {
      arms(ctx, geom, cx, cy, v.sockets, 'R', shade(COL.road, dim), tw * 0.36);
      arms(ctx, geom, cx, cy, v.sockets, 'R',
        nightF > 0.45 ? 'rgba(243,239,230,0.35)'
          : 'rgba(26,23,20,0.25)', 1.5);
    }
  }
  if (v.kind === 'bridge') {
    // Planks across the water, along the road direction.
    const roadDir = v.sockets.indexOf('R');
    const m = edgeMid(geom, roadDir);
    ctx.strokeStyle = shade(COL.roofDark, dim);
    ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      const px = cx + m.dx * k * 0.42, py = cy + m.dy * k * 0.42;
      ctx.beginPath();
      ctx.moveTo(px - m.dy * 0.9, py + m.dx * 0.45);
      ctx.lineTo(px + m.dy * 0.9, py - m.dx * 0.45);
      ctx.stroke();
    }
  }
  if (v.kind === 'field') {
    ctx.strokeStyle = shade(palette.field, dim * 0.9);
    ctx.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(cx - tw * 0.4, cy + k * th * 0.18);
      ctx.lineTo(cx + tw * 0.4, cy + k * th * 0.18 - th * 0.2);
      ctx.stroke();
    }
  }
  if (v.kind === 'meadow') {
    const cols = [COL.brick, COL.ochre, COL.paper, '#C46A8A'];
    for (let k = 0; k < 7; k++) {
      ctx.fillStyle = shade(cols[k % cols.length], dim);
      ctx.beginPath();
      ctx.arc(cx + (hash(x, y, 20 + k) - 0.5) * tw * 0.6,
        cy + (hash(x, y, 40 + k) - 0.5) * th * 0.6,
        Math.max(1.4, tw * 0.028), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  if (v.category === 'house') drawBuilding(ctx, geom, cx, cy, v, x, y, nightF, winterF);
  if (v.kind === 'forest') {
    drawTree(ctx, geom, cx - tw * 0.18, cy + th * 0.08, palette, nightF, winterF, 1);
    drawTree(ctx, geom, cx + tw * 0.16, cy - th * 0.05, palette, nightF, winterF, 1.15);
    drawTree(ctx, geom, cx + tw * 0.02, cy + th * 0.22, palette, nightF, winterF, 0.8);
  }
  if ((v.kind === 'grass' || v.kind === 'meadow') && hash(x, y, 9) > 0.72) {
    drawTree(ctx, geom, cx + tw * 0.2, cy, palette, nightF, winterF, 0.75);
  }
  if (nightF > 0.05 && (v.kind === 'road' || v.kind === 'plaza') &&
      hash(x, y, 11) > 0.55) {
    const lx = cx + tw * 0.30, ly = cy - th * 0.1;
    ctx.strokeStyle = 'rgba(26,23,20,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx, ly - tw * 0.3); ctx.stroke();
    ctx.fillStyle = 'rgba(242,193,78,' +
      (0.35 * lampT(nightF)).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(lx, ly - tw * 0.32, tw * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = lerpColour('#8A8178', '#F2C14E', lampT(nightF));
    ctx.beginPath(); ctx.arc(lx, ly - tw * 0.32, tw * 0.05, 0, Math.PI * 2); ctx.fill();
  }
  if (board.locked[i]) {
    ctx.strokeStyle = COL.brick;
    ctx.lineWidth = 2;
    diamond(ctx, cx, cy, tw * 0.92, th * 0.92);
    ctx.stroke();
  }
}

// Traveller metrics in draw units, for the harness. Height is
// the old wanderer's 57 units; everything else is the shared
// spec scaled by that height, so the head stays about 30
// percent of the figure like Small Planet.
export const TRAVELLER_DRAW = {
  height: 57,
  headRatio: (2 * PROPORTIONS.headRadius) / PROPORTIONS.height,
  brimRatio: (2 * PROPORTIONS.hatBrimRadius) / PROPORTIONS.height
};

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// The traveller, drawn flat. Brick brimmed hat with ochre band,
// big head, teal coat, brick scarf trailing opposite the walk,
// ochre pack with a cream bedroll. Facing comes from the walk
// direction in character.js: east and south walk toward the
// camera (front-side, face showing), north and west walk away
// (back-side, pack showing). dirF flips left and right and
// eases through the turn, so the figure narrows mid-turn
// instead of snapping. Steering and speed are untouched.
export function drawCharacter(ctx, geom, view) {
  const c = view.character;
  if (!c) return;
  const { sx, sy } = cellCentre(geom, c.x, c.y);
  const s = geom.tw * 0.011;
  const phase = c.stepPhase || 0;
  const speedF = c.speedF || 0;
  const bob = Math.abs(Math.sin(phase)) * 2.2 * s * speedF;
  const baseY = sy + geom.th * 0.18;
  ctx.fillStyle = 'rgba(26,23,20,0.25)';
  ctx.beginPath();
  ctx.ellipse(sx, baseY, 10.5 * s, 3.6 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Canonical units to draw units.
  const k = TRAVELLER_DRAW.height / PROPORTIONS.height;
  const headR = PROPORTIONS.headRadius * k;
  const headCy = -PROPORTIONS.headCentreY * k;
  const hatY = -(PROPORTIONS.headCentreY + 0.14) * k;
  const brimRx = PROPORTIONS.hatBrimRadius * k;

  // Screen facing. dirX/dirY is the grid heading; east and
  // south run down-screen toward the camera, north and west
  // run up-screen away from it. Cardinal walks are all
  // three-quarter views, so front and back are 0.71 at most.
  const dirX = c.dirX === undefined ? 1 : c.dirX;
  const dirY = c.dirY === undefined ? 0 : c.dirY;
  const front = (dirX + dirY) / Math.SQRT2;
  const frontF = Math.max(0, front);
  const backF = Math.max(0, -front);
  const face = c.dirF === undefined ? 1 : c.dirF;
  const faceSign = face < 0 ? -1 : 1;
  const squash = 0.7 + 0.3 * Math.abs(face);

  // Night dims the figure a little, like the buildings, but
  // never enough to lose the hat, scarf and bedroll.
  const dimF = mix(1, 0.8, view.nightF || 0);
  const C = (hex) => shade(hex, dimF);
  const swing = Math.sin(phase) * 5.2 * speedF;
  const time = view.time || 0;

  ctx.save();
  ctx.translate(sx, baseY - bob);
  ctx.scale(s * squash, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  function arm(sideSign, colour, swingAmt) {
    const shX = sideSign * 6.8, shY = -31.5;
    const handX = sideSign * 8.6 + faceSign * swingAmt;
    const handY = -19 + Math.abs(swingAmt) * 0.25;
    const elX = (shX + handX) / 2 + sideSign * 1.2;
    const elY = (shY + handY) / 2;
    ctx.strokeStyle = C(colour);
    ctx.lineWidth = 4.4;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(elX, elY);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    // Cream cuff, then the mitten hand.
    ctx.strokeStyle = C(COLOURS.cream);
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(handX - (handX - elX) * 0.22,
      handY - (handY - elY) * 0.22);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.fillStyle = C(COLOURS.skin);
    ctx.beginPath();
    ctx.arc(handX, handY + 0.6, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  function pack() {
    // Side-on the pack peeks out behind the coat; walking away
    // it swings round to cover the back. Bedroll on top either
    // way, brick flap under it, canteen on the side.
    const cx = -faceSign * 9.0 * (1 - backF);
    const w = 7.5 + 9.5 * backF;
    const bedW = 10.5 + 11 * backF;
    ctx.fillStyle = C(COLOURS.cream);
    roundedRect(ctx, cx - bedW / 2, -40.2, bedW, 5.6, 2.8);
    ctx.fill();
    ctx.fillStyle = C(COLOURS.bedrollShade);
    ctx.beginPath();
    ctx.ellipse(cx - faceSign * (bedW / 2 - 1.2), -36.8,
      1.3, 2.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C(COLOURS.brown);
    ctx.lineWidth = 1.4;
    for (const tx of [-0.28, 0.28]) {
      ctx.beginPath();
      ctx.moveTo(cx + tx * bedW, -40.2);
      ctx.lineTo(cx + tx * bedW, -34.2);
      ctx.stroke();
    }
    ctx.fillStyle = C(COLOURS.ochre);
    roundedRect(ctx, cx - w / 2, -34.6, w, 17, 3);
    ctx.fill();
    ctx.fillStyle = C(COLOURS.brick);
    roundedRect(ctx, cx - w / 2, -34.6, w, 5.2, 2.4);
    ctx.fill();
    if (backF > 0.25) {
      // Back view: brick pocket low, brown straps, cream buckles.
      ctx.globalAlpha = Math.min(1, backF * 1.8);
      ctx.fillStyle = C(COLOURS.brick);
      roundedRect(ctx, cx - 3.6, -24.5, 7.2, 5.4, 1.6);
      ctx.fill();
      ctx.strokeStyle = C(COLOURS.brown);
      ctx.lineWidth = 1.8;
      for (const sxOff of [-4.4, 4.4]) {
        ctx.beginPath();
        ctx.moveTo(cx + sxOff, -29.4);
        ctx.lineTo(cx + sxOff, -18.4);
        ctx.stroke();
        ctx.fillStyle = C(COLOURS.cream);
        ctx.fillRect(cx + sxOff - 1.1, -22.6, 2.2, 2.2);
      }
      ctx.globalAlpha = 1;
    }
    // Canteen hanging on the pack side, the one ocean teal.
    const canX = cx - faceSign * (w / 2 + 0.7);
    ctx.fillStyle = C(COLOURS.canteen);
    roundedRect(ctx, canX - 1.7, -27.5, 3.4, 5, 1.5);
    ctx.fill();
    ctx.fillStyle = C(COLOURS.brown);
    ctx.fillRect(canX - 0.9, -29.2, 1.8, 1.8);
  }

  // Far arm first, in the darker coat tone, then the pack when
  // it sits behind the body.
  arm(-faceSign, COLOURS.coatDark, swing * 0.8);
  if (front >= 0) pack();

  // Legs in trousers, boots with dark soles, toes pointing
  // the way the walk faces.
  ctx.strokeStyle = C(COLOURS.trousers);
  ctx.lineWidth = 4.6;
  const feet = [
    { hip: -3.4, foot: -3.6 + faceSign * swing },
    { hip: 3.4, foot: 3.6 - faceSign * swing }
  ];
  for (const leg of feet) {
    ctx.beginPath();
    ctx.moveTo(leg.hip, -16.5);
    ctx.lineTo(leg.foot, -2.4);
    ctx.stroke();
  }
  for (const leg of feet) {
    const toe = faceSign * (2.2 + 2.6 * Math.abs(front));
    ctx.fillStyle = C(COLOURS.hairBoots);
    roundedRect(ctx, Math.min(leg.foot - 2, leg.foot + toe),
      -3.4, Math.abs(toe) + 2, 3.2, 1.4);
    ctx.fill();
    ctx.fillStyle = C(COLOURS.ink);
    ctx.fillRect(Math.min(leg.foot - 2, leg.foot + toe),
      -1.1, Math.abs(toe) + 2, 1.1);
  }

  // Coat: flared hem, pinched waist, rounded shoulders.
  ctx.fillStyle = C(COLOURS.coat);
  ctx.beginPath();
  ctx.moveTo(-8.6, -11);
  ctx.quadraticCurveTo(-7.2, -18, -6.4, -22);
  ctx.quadraticCurveTo(-7.4, -29, -6.2, -33.4);
  ctx.quadraticCurveTo(-3.4, -35.6, 0, -35.6);
  ctx.quadraticCurveTo(3.4, -35.6, 6.2, -33.4);
  ctx.quadraticCurveTo(7.4, -29, 6.4, -22);
  ctx.quadraticCurveTo(7.2, -18, 8.6, -11);
  ctx.quadraticCurveTo(0, -8.8, -8.6, -11);
  ctx.closePath();
  ctx.fill();

  if (front < 0) pack();

  // Belt all the way round; buckle, placket, buttons and
  // shoulder straps only where the front shows.
  ctx.fillStyle = C(COLOURS.brown);
  ctx.fillRect(-6.7, -21.6, 13.4, 2.9);
  if (frontF > 0.12) {
    ctx.globalAlpha = Math.min(1, frontF * 1.9);
    ctx.fillStyle = C(COLOURS.ochre);
    ctx.fillRect(-1.7, -21.5, 3.4, 2.7);
    ctx.fillStyle = C(COLOURS.cream);
    ctx.fillRect(-0.8, -20.8, 1.6, 1.3);
    ctx.strokeStyle = C(COLOURS.coatDark);
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(faceSign * 0.9, -34.6);
    ctx.lineTo(faceSign * 0.9, -11.6);
    ctx.stroke();
    ctx.fillStyle = C(COLOURS.ochre);
    for (const by of [-30.5, -26.5]) {
      ctx.beginPath();
      ctx.arc(faceSign * 0.9, by, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }
    // Pack shoulder straps over the coat front, chest strap
    // joining them.
    ctx.strokeStyle = C(COLOURS.brown);
    ctx.lineWidth = 2.1;
    for (const sxOff of [-4.3, 4.3]) {
      ctx.beginPath();
      ctx.moveTo(sxOff, -34.2);
      ctx.lineTo(sxOff * 0.92, -21.8);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-4.1, -27.6);
    ctx.lineTo(4.1, -27.6);
    ctx.stroke();
    ctx.fillStyle = C(COLOURS.ochre);
    ctx.fillRect(-1.1, -28.6, 2.2, 2);
    ctx.globalAlpha = 1;
  }

  // Scarf tail trailing opposite the walk, offset to the side
  // so it streams clear of the pack. Shorter and droopier at
  // a standstill, longer and wavier at speed.
  const tailLen = 0.55 + 0.45 * speedF;
  const wave = Math.sin(time * 3 + phase * 0.6) * 1.8;
  const tailEndX = -(dirX - dirY) * 13.5 * tailLen;
  const tailEndY = -33.5 - (dirX + dirY) * 3.4 * tailLen
    + wave + (1 - speedF) * 3.5;
  ctx.strokeStyle = C(COLOURS.brick);
  ctx.lineWidth = 4.7;
  ctx.beginPath();
  ctx.moveTo(-faceSign * 2.4, -36.6);
  ctx.quadraticCurveTo(
    -(dirX - dirY) * 8.5 * tailLen - faceSign * 1.5,
    -41.6 + wave * 0.6,
    tailEndX, tailEndY);
  ctx.stroke();
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(tailEndX, tailEndY);
  ctx.lineTo(tailEndX - (dirX - dirY) * 3.2 * tailLen,
    tailEndY + 1.6 + wave * 0.4);
  ctx.stroke();

  // Near arm over the coat, counter-swinging with the legs.
  arm(faceSign, COLOURS.coat, -swing * 0.8);

  // Scarf wrap and knot at the neck.
  ctx.fillStyle = C(COLOURS.brick);
  ctx.beginPath();
  ctx.ellipse(0, -35.9, 6.5, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = shade(COLOURS.brick, dimF * 0.88);
  ctx.beginPath();
  ctx.arc(faceSign * 4.9, -34.7, 2.35, 0, Math.PI * 2);
  ctx.fill();

  // Head. Hair cap behind and above the skin, so the back
  // view reads as hair and the front keeps a fringe tuft
  // under the brim.
  ctx.fillStyle = C(COLOURS.hairBoots);
  ctx.beginPath();
  ctx.arc(-faceSign * (1.1 + 1.6 * backF), headCy - 1.1 - backF,
    headR * (1.01 + 0.04 * backF), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C(COLOURS.skin);
  ctx.beginPath();
  ctx.arc(faceSign * (0.7 + 1.4 * frontF),
    headCy + 0.4 + 2.6 * backF,
    headR * (0.97 - 0.16 * backF), 0, Math.PI * 2);
  ctx.fill();
  if (backF > 0.12) {
    // Back of the head is hair, down to the scarf.
    ctx.globalAlpha = Math.min(1, backF * 1.9);
    ctx.fillStyle = C(COLOURS.hairBoots);
    ctx.beginPath();
    ctx.ellipse(-faceSign * 0.8, headCy + 0.4,
      headR * 0.94, headR * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();
    // A cheek of skin low on the facing side, nothing more.
    ctx.fillStyle = C(COLOURS.skin);
    ctx.beginPath();
    ctx.ellipse(faceSign * 3.4, headCy + 4.6, 4.6, 3.4,
      0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  if (frontF > 0.12) {
    ctx.globalAlpha = Math.min(1, frontF * 1.9);
    // Fringe tuft under the brim.
    ctx.fillStyle = C(COLOURS.hairBoots);
    ctx.beginPath();
    ctx.ellipse(faceSign * 1.6, headCy - headR + 2.6,
      4.4, 2.1, faceSign * 0.25, 0, Math.PI * 2);
    ctx.fill();
    // Face, shifted toward the facing side: eyes, brows,
    // cheek, nose, smile. Small, but it is there.
    const eyeSep = 3.0 * (0.45 + 0.55 * frontF);
    const eyeCx = faceSign * (1.4 + 1.6 * frontF);
    ctx.fillStyle = C(COLOURS.ink);
    for (const e of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(eyeCx + e * eyeSep, headCy - 0.4,
        1.0, 1.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = C(COLOURS.hairBoots);
    ctx.lineWidth = 1.15;
    for (const e of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(eyeCx + e * eyeSep - 1.5, headCy - 3.1);
      ctx.lineTo(eyeCx + e * eyeSep + 1.5,
        headCy - 3.1 - e * faceSign * 0.5);
      ctx.stroke();
    }
    ctx.fillStyle = C(COLOURS.cheek);
    ctx.beginPath();
    ctx.arc(eyeCx + faceSign * 3.4, headCy + 2.7, 1.75,
      0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = C(COLOURS.nose);
    ctx.beginPath();
    ctx.arc(eyeCx + faceSign * 2.2, headCy + 1.5, 1.1,
      0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C(COLOURS.ink);
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(eyeCx + faceSign * 0.8, headCy + 3.1, 2.3,
      Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Hat: brick brim and crown, ochre band at the crown base,
  // the canonical slight tilt. Never a cone, never a cap.
  ctx.save();
  ctx.translate(0, hatY);
  ctx.rotate(faceSign * PROPORTIONS.hatTiltZ);
  ctx.fillStyle = C(COLOURS.brick);
  ctx.beginPath();
  ctx.ellipse(0, 0, brimRx, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  const crownBase = 0.20 * k, crownTop = 0.155 * k;
  const crownH = 0.20 * k;
  ctx.beginPath();
  ctx.moveTo(-crownBase, 0.6);
  ctx.lineTo(-crownTop, -crownH + 1.6);
  ctx.quadraticCurveTo(0, -crownH - 1.8, crownTop, -crownH + 1.6);
  ctx.lineTo(crownBase, 0.6);
  ctx.quadraticCurveTo(0, 2.2, -crownBase, 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C(COLOURS.ochre);
  ctx.beginPath();
  ctx.moveTo(-crownBase + 0.25, -0.5);
  ctx.lineTo(-crownBase + 0.85, -3.4);
  ctx.lineTo(crownBase - 0.85, -3.4);
  ctx.lineTo(crownBase - 0.25, -0.5);
  ctx.quadraticCurveTo(0, 0.9, -crownBase + 0.25, -0.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

export function drawScene(ctx, w, h, view) {
  const geom = boardGeometry(w, h, view.layout);
  const { palette, nightF, time } = view;
  ctx.fillStyle = lerpColour(palette.sky, '#141C2A', nightF);
  ctx.fillRect(0, 0, w, h);

  // Sky dressing stays below the top labels. Clouds drift in
  // the empty sky above the island, never behind the counters.
  const skyTop = geom.layoutTop + 26;
  const boardTop = boardBounds(geom).top;
  if (nightF > 0.03) {
    ctx.fillStyle = 'rgba(243,239,230,' +
      (0.85 * nightF).toFixed(3) + ')';
    for (let k = 0; k < 90; k++) {
      const sx = hash(k, 1, 5) * w;
      const sy = skyTop + hash(k, 2, 6) *
        Math.max(40, (h - geom.layoutBottom - skyTop) * 0.6);
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    const moonY = Math.max(skyTop + 8, boardTop - 34);
    ctx.fillStyle = 'rgba(243,239,230,' + nightF.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(w * 0.86, moonY, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = lerpColour(palette.sky, '#141C2A', nightF);
    ctx.beginPath(); ctx.arc(w * 0.86 + 8, moonY - 4, 14, 0, Math.PI * 2); ctx.fill();
  }
  if (nightF < 0.97) {
    ctx.fillStyle = 'rgba(255,255,255,' +
      (0.75 * (1 - nightF)).toFixed(3) + ')';
    const cloudBand = Math.max(24, boardTop - 30 - skyTop);
    for (let k = 0; k < 4; k++) {
      const cx = ((hash(k, 3, 8) + time * 0.004 * (k + 1)) % 1.15 - 0.07) * w;
      const cy = skyTop + hash(k, 4, 9) * cloudBand;
      for (const [ox, oy, r] of [[0, 0, 20], [18, 3, 14], [-18, 4, 13]]) {
        ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  const charSum = view.character ? view.character.x + view.character.y : -1;
  let charDrawn = false;
  for (let sum = 0; sum <= (SIZE - 1) * 2; sum++) {
    if (!charDrawn && charSum >= 0 && sum > charSum + 0.4) {
      drawCharacter(ctx, geom, view);
      charDrawn = true;
    }
    for (let x = 0; x < SIZE; x++) {
      const y = sum - x;
      if (y < 0 || y >= SIZE) continue;
      drawTile(ctx, geom, view, x, y);
    }
  }
  if (!charDrawn) drawCharacter(ctx, geom, view);

  // Ripples where domains just narrowed or a tile settled.
  if (view.ripples) {
    for (const [i, start] of view.ripples) {
      const age = (view.now - start) / 650;
      if (age < 0 || age > 1) continue;
      const x = i % SIZE, y = Math.floor(i / SIZE);
      const { sx, sy } = cellCentre(geom, x, y);
      ctx.strokeStyle = 'rgba(166,58,42,' + (0.75 * (1 - age)).toFixed(3) + ')';
      ctx.lineWidth = 2;
      diamond(ctx, sx, sy, geom.tw * (0.35 + age * 0.75), geom.th * (0.35 + age * 0.75));
      ctx.stroke();
    }
  }
  if (view.hover) {
    const { sx, sy } = cellCentre(geom, view.hover.x, view.hover.y);
    ctx.strokeStyle = COL.brick;
    ctx.lineWidth = 2;
    diamond(ctx, sx, sy, geom.tw * 0.98, geom.th * 0.98);
    ctx.stroke();
  }
  return geom;
}
