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

export function boardGeometry(w, h) {
  // Board width is SIZE * tw. Board height is SIZE * th plus the
  // cliff drop and headroom for roofs and the church spire.
  const twByWidth = (w * 0.94) / SIZE;
  const twByHeight = (h * 0.86) / (SIZE * 0.5 + 1.15);
  const tw = Math.min(twByWidth, twByHeight);
  const th = tw / 2;
  return {
    tw, th,
    ox: w / 2,
    oy: h * 0.06 + th,
    cliff: tw * 0.85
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

function drawCharacter(ctx, geom, view) {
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
  ctx.ellipse(sx, baseY, 9 * s, 3.4 * s, 0, 0, Math.PI * 2);
  ctx.fill();
  const y = baseY - bob;
  const swing = Math.sin(phase) * 5 * s * speedF;
  const face = c.dirF === undefined ? 1 : c.dirF;
  // Legs, coat, backpack, scarf, head, brick hat. Same little
  // figure as Small Planet and Event Horizon, drawn flat.
  ctx.strokeStyle = '#33414E';
  ctx.lineWidth = 4.4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, y - 16 * s); ctx.lineTo(sx - 4 * s + swing, y);
  ctx.moveTo(sx, y - 16 * s); ctx.lineTo(sx + 4 * s - swing, y);
  ctx.stroke();
  ctx.fillStyle = COL.ochre;
  ctx.fillRect(sx - face * 11 * s - (face < 0 ? 8 * s : 0), y - 34 * s, 8 * s, 15 * s);
  ctx.fillStyle = COL.paper;
  ctx.fillRect(sx - face * 11 * s - (face < 0 ? 8 * s : 0), y - 38 * s, 8 * s, 5 * s);
  ctx.fillStyle = '#2E4A5E';
  ctx.beginPath();
  ctx.moveTo(sx - 7 * s, y - 15 * s);
  ctx.lineTo(sx + 7 * s, y - 15 * s);
  ctx.lineTo(sx + 5.5 * s, y - 36 * s);
  ctx.lineTo(sx - 5.5 * s, y - 36 * s);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#2E4A5E';
  ctx.lineWidth = 4 * s;
  ctx.beginPath();
  ctx.moveTo(sx + face * 5 * s, y - 33 * s);
  ctx.lineTo(sx + face * 10 * s - swing * 0.7, y - 20 * s);
  ctx.stroke();
  ctx.strokeStyle = COL.brick;
  ctx.lineWidth = 4.6 * s;
  ctx.beginPath();
  ctx.moveTo(sx - face * 3 * s, y - 38 * s);
  ctx.quadraticCurveTo(
    sx - face * 15 * s, y - 36 * s + Math.sin(view.time * 3) * 2 * s,
    sx - face * 20 * s, y - 30 * s + Math.sin(view.time * 3 + 1) * 2.4 * s);
  ctx.stroke();
  ctx.fillStyle = '#E8B98F';
  ctx.beginPath(); ctx.arc(sx, y - 43 * s, 7 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = COL.brick;
  ctx.fillRect(sx - 8.5 * s, y - 50 * s, 17 * s, 3.4 * s);
  ctx.fillRect(sx - 6 * s, y - 57 * s, 12 * s, 7.5 * s);
}

export function drawScene(ctx, w, h, view) {
  const geom = boardGeometry(w, h);
  const { palette, nightF, time } = view;
  ctx.fillStyle = lerpColour(palette.sky, '#141C2A', nightF);
  ctx.fillRect(0, 0, w, h);

  if (nightF > 0.03) {
    ctx.fillStyle = 'rgba(243,239,230,' +
      (0.85 * nightF).toFixed(3) + ')';
    for (let k = 0; k < 90; k++) {
      const sx = hash(k, 1, 5) * w, sy = hash(k, 2, 6) * h * 0.55;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.fillStyle = 'rgba(243,239,230,' + nightF.toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(w * 0.86, h * 0.10, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = lerpColour(palette.sky, '#141C2A', nightF);
    ctx.beginPath(); ctx.arc(w * 0.86 + 8, h * 0.10 - 4, 14, 0, Math.PI * 2); ctx.fill();
  }
  if (nightF < 0.97) {
    ctx.fillStyle = 'rgba(255,255,255,' +
      (0.75 * (1 - nightF)).toFixed(3) + ')';
    for (let k = 0; k < 4; k++) {
      const cx = ((hash(k, 3, 8) + time * 0.004 * (k + 1)) % 1.15 - 0.07) * w;
      const cy = h * (0.05 + hash(k, 4, 9) * 0.10);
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
