// collision.js: player collision on the sphere.
//
// The old solver ran once after the move and pushed out of a
// house through whichever face was nearest. Deep or diagonal
// entry picked the wrong face, one pass over houses then fences
// could leave him wedged in the corner between them, and trees,
// lamps and stones had no colliders at all. That is the stuck
// on a building glitch.
//
// This solver is swept and iterative instead:
// - the move from prevDir to dir is split into substeps of at
//   most 0.05 units, so no step can tunnel through a wall, a
//   fence line or a trunk at any speed or frame rate;
// - each substep runs several projection passes over every
//   collider and fence segment, alternating order, so a house
//   wall plus a fence corner resolves to the corner point
//   instead of oscillating between the two;
// - leaving a house uses the face he entered through (segment
//   test from the previous position), never the nearest face,
//   so he cannot pop out of the far side;
// - house corners are rounded by the player radius, so sliding
//   round a corner is smooth instead of snagging on an
//   invisible square corner;
// - velocity into a wall is removed, tangent velocity is kept,
//   so diagonal input slides and head-on input just stops.
//   Reverse or sideways input always walks away: projection
//   only happens while penetrating, and he is left a skin
//   outside the surface, never inside it;
// - if a pocket is genuinely narrower than the player and the
//   passes cannot clear it, he falls back to the last clear
//   position rather than staying buried in geometry.
//
// Heights: every collider and fence segment carries a height.
// Jump clears anything shorter than the feet (fence, stone
// plinth, big rock). Houses, lamps and trunks are taller than
// a jump, so there is no landing on a roof or in a canopy.
// Tree canopies have no collider: the trunk blocks, the crown
// is overhead. Bushes and small rocks stay walk-through.
//
// Collider shapes registered in S.colliders:
//   box:    { dir, kind, spin, coreHalfW, coreHalfD,
//             playerRadius, halfW, halfD, radius, height }
//             halfW/halfD/radius stay as the expanded extents
//             and broad-phase angle older code reads.
//   circle: { dir, kind, radiusUnits, height, item? }
//             radiusUnits includes the player radius.
//             item.cleared skips it (cleared scatter).
//   kind 'islet' is the boat collider and is skipped here
//   unless radiusUnits is set: he stands on the islet.
// Fence segments in S.fenceSegs:
//   { a, b, radiusUnits, height } along the great-circle arc.
import * as THREE from 'three';
import { R } from './config.js';
import { S } from './state.js';
import { char } from './character.js';

export const PLAYER_RADIUS = 0.22; // units, traveller half width
const SKIN = 0.002;                // left this far outside a surface
const SUBSTEP = 0.05;              // max swept substep, units
const MAX_SUBSTEPS = 40;
const PASSES = 6;                  // projection passes per substep
const TELEPORT = 2.0;              // longer moves are not swept

function tangentPart(v, up) {
  return v.clone().addScaledVector(up, -v.dot(up));
}
function anyTangent(up) {
  const seed = Math.abs(up.y) < 0.9
    ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  return tangentPart(seed, up).normalize();
}
// Side to push out when the position gives no side at all:
// back the way he came, else against velocity, else anywhere.
function escapeSide(centre, pos, prev, vel) {
  if (prev) {
    const back = tangentPart(prev, centre);
    if (back.lengthSq() > 1e-8) return back.normalize();
  }
  if (vel && vel.lengthSq() > 1e-8) {
    const against = tangentPart(vel, centre).negate();
    if (against.lengthSq() > 1e-8) return against.normalize();
  }
  return anyTangent(centre);
}
function slerp(a, b, t) {
  const angle = a.angleTo(b);
  if (angle < 1e-9) return a.clone();
  const s = Math.sin(angle);
  return a.clone().multiplyScalar(Math.sin((1 - t) * angle) / s)
    .addScaledVector(b, Math.sin(t * angle) / s).normalize();
}
function cleared(c) {
  return c.disabled || (c.item && c.item.cleared);
}
function heightBlocks(height, jumpH) {
  return jumpH < (height === undefined ? Infinity : height) - 0.02;
}

/* ---------- house box ---------- */

function boxBasis(c) {
  if (!c._bx) {
    const q = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0), c.dir.clone().normalize());
    const spin = c.spin || 0;
    c._bx = new THREE.Vector3(Math.cos(spin), 0, -Math.sin(spin))
      .applyQuaternion(q);
    c._bz = new THREE.Vector3(Math.sin(spin), 0, Math.cos(spin))
      .applyQuaternion(q);
  }
  return c;
}
function boxLocal(c, pos) {
  boxBasis(c);
  // Gnomonic tangent-plane coords: divide by pos.c so this is
  // the exact inverse of boxSet below. The old R*sin(theta)
  // offset paired with a tan(theta) push-back disagreed by
  // about 0.06 units at a house wall, so every contact fix
  // shrank his position along the wall back toward the house
  // centre. Sliding along a wall fought itself and crawled.
  // That, plus nearest-face exit, is the stuck-on-a-building
  // glitch. Broad phase keeps pos.c near 1, so no blow-up.
  const off = tangentPart(pos, c.dir)
    .multiplyScalar(R / Math.max(0.5, pos.dot(c.dir)));
  return { x: off.dot(c._bx), z: off.dot(c._bz) };
}
function boxSet(c, pos, x, z) {
  pos.copy(c.dir).addScaledVector(c._bx, x / R)
    .addScaledVector(c._bz, z / R).normalize();
}
// Face he entered through, from the segment prev -> pos against
// the expanded box. Returns '+x', '-x', '+z', '-z' or null when
// prev was already inside (spawn, teleport, step ashore).
function entryFace(px, pz, x, z, hw, hd) {
  const dx = x - px, dz = z - pz;
  let tEnter = -Infinity, face = null;
  const slabs = [
    [px, dx, hw, '+x', '-x'], [pz, dz, hd, '+z', '-z']
  ];
  for (const [p, d, half, plus, minus] of slabs) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(p) > half) return null;
      continue;
    }
    let t1 = (-half - p) / d, t2 = (half - p) / d;
    let f1 = minus, f2 = plus;
    if (t1 > t2) { [t1, t2] = [t2, t1]; [f1, f2] = [f2, f1]; }
    if (t1 > tEnter) { tEnter = t1; face = f1; }
    if (tEnter > Math.min(t2, 1)) return null;
  }
  return tEnter >= 0 && tEnter <= 1 ? face : null;
}

function boxContact(c, pos, prev, vel, jumpH) {
  if (!heightBlocks(c.height, jumpH)) return null;
  const broad = (c.radius || 0.35) + 0.02;
  if (pos.dot(c.dir) < Math.cos(broad)) return null;
  const pr = c.playerRadius === undefined
    ? PLAYER_RADIUS : c.playerRadius;
  // Legacy colliders stored only the expanded extents.
  const hw = c.coreHalfW === undefined
    ? Math.max(0.1, c.halfW - PLAYER_RADIUS) : c.coreHalfW;
  const hd = c.coreHalfD === undefined
    ? Math.max(0.1, c.halfD - PLAYER_RADIUS) : c.coreHalfD;
  const { x, z } = boxLocal(c, pos);
  const qx = Math.max(-hw, Math.min(hw, x));
  const qz = Math.max(-hd, Math.min(hd, z));
  const dx = x - qx, dz = z - qz;
  const d2 = dx * dx + dz * dz;
  if (d2 > pr * pr) return null;

  if (d2 > 1e-10) {
    // Outside the core, inside the player radius: push radially
    // from the closest core point. Corners come out rounded.
    const d = Math.sqrt(d2);
    const ax = dx / d, az = dz / d;
    return {
      kind: c.kind || 'house', depth: pr - d,
      away: c._bx.clone().multiplyScalar(ax)
        .addScaledVector(c._bz, az).normalize(),
      fix(p) { boxSet(c, p, qx + ax * (pr + SKIN), qz + az * (pr + SKIN)); }
    };
  }

  // Inside the core. Exit through the entry face if he walked
  // in; otherwise the cheapest face, biased toward where he is
  // heading so spawning inside a wall walks out the near side.
  let face = null;
  if (prev) {
    const pl = boxLocal(c, prev);
    face = entryFace(pl.x, pl.z, x, z, hw + pr, hd + pr);
  }
  const exits = [
    { face: '+x', dist: hw + pr - x, ax: 1, az: 0 },
    { face: '-x', dist: x + hw + pr, ax: -1, az: 0 },
    { face: '+z', dist: hd + pr - z, ax: 0, az: 1 },
    { face: '-z', dist: z + hd + pr, ax: 0, az: -1 }
  ];
  let exit = exits.find(e => e.face === face);
  if (!exit) {
    const velLocal = vel && vel.lengthSq() > 1e-8
      ? { x: vel.clone().normalize().dot(c._bx),
          z: vel.clone().normalize().dot(c._bz) }
      : { x: 0, z: 0 };
    exit = exits.reduce((best, e) => {
      const score = e.dist -
        0.35 * Math.max(0, e.ax * velLocal.x + e.az * velLocal.z);
      return !best || score < best.score ? { ...e, score } : best;
    }, null);
  }
  const away = c._bx.clone().multiplyScalar(exit.ax)
    .addScaledVector(c._bz, exit.az).normalize();
  return {
    kind: c.kind || 'house', depth: exit.dist, away,
    fix(p) {
      if (exit.ax) boxSet(c, p, exit.ax * (hw + pr + SKIN), z);
      else boxSet(c, p, x, exit.az * (hd + pr + SKIN));
    }
  };
}

/* ---------- circles: lamp, trunk, stone, rock ---------- */

function circleContact(c, pos, prev, vel, jumpH) {
  if (c.kind === 'islet' && c.radiusUnits === undefined) return null;
  if (!heightBlocks(c.height, jumpH)) return null;
  const ru = c.radiusUnits === undefined
    ? (c.radius || 0) * R : c.radiusUnits;
  if (!(ru > 0)) return null;
  const ar = ru / R;
  if (pos.dot(c.dir) < Math.cos(ar + 0.02)) return null;
  const theta = pos.angleTo(c.dir);
  if (theta >= ar) return null;
  let away = tangentPart(pos, c.dir);
  if (away.lengthSq() < 1e-10) {
    away = escapeSide(c.dir, pos, prev, vel);
  } else away.normalize();
  return {
    kind: c.kind || 'circle', depth: (ar - theta) * R, away,
    fix(p) {
      p.copy(c.dir).addScaledVector(away, Math.tan(ar + SKIN / R))
        .normalize();
    }
  };
}

/* ---------- fence segments ---------- */

function segFrame(seg) {
  if (!seg._u) {
    seg._u = seg.a.clone().normalize();
    const v = tangentPart(seg.b, seg._u);
    seg._total = seg.a.angleTo(seg.b);
    seg._v = v.lengthSq() > 1e-12 ? v.normalize() : anyTangent(seg._u);
    seg._mid = slerp(seg.a, seg.b, 0.5);
  }
  return seg;
}
function segClosest(seg, pos) {
  segFrame(seg);
  // Closest point on the great circle, clamped to the arc.
  // Exact, where the old 9-sample search left scallops he
  // could slip into and stick on between samples.
  const n = new THREE.Vector3().crossVectors(seg._u, seg._v);
  const proj = pos.clone().addScaledVector(n, -pos.dot(n));
  if (proj.lengthSq() < 1e-12) return seg._u.clone();
  proj.normalize();
  const along = Math.atan2(proj.dot(seg._v), proj.dot(seg._u));
  const clamped = Math.max(0, Math.min(seg._total, along));
  return seg._u.clone().multiplyScalar(Math.cos(clamped))
    .addScaledVector(seg._v, Math.sin(clamped)).normalize();
}

function segContact(seg, pos, prev, vel, jumpH) {
  if (!heightBlocks(seg.height === undefined ? 0.54 : seg.height, jumpH)) {
    return null;
  }
  segFrame(seg);
  const ru = seg.radiusUnits === undefined ? 0.24 : seg.radiusUnits;
  const ar = ru / R;
  const broad = seg._total / 2 + ar + 0.02;
  if (pos.dot(seg._mid) < Math.cos(broad)) return null;
  const closest = segClosest(seg, pos);
  const theta = pos.angleTo(closest);
  if (theta >= ar) return null;
  let away = tangentPart(pos, closest);
  if (away.lengthSq() < 1e-10) {
    // Dead on the fence line: out the side he came from.
    away = escapeSide(closest, pos, prev, vel);
  } else away.normalize();
  return {
    kind: 'fence', depth: (ar - theta) * R, away,
    fix(p) {
      p.copy(closest).addScaledVector(away, Math.tan(ar + SKIN / R))
        .normalize();
    }
  };
}

/* ---------- solver ---------- */

function contactFor(item, isSeg, pos, prev, vel, jumpH) {
  if (isSeg) return segContact(item, pos, prev, vel, jumpH);
  if (cleared(item)) return null;
  return item.halfW || item.coreHalfW
    ? boxContact(item, pos, prev, vel, jumpH)
    : circleContact(item, pos, prev, vel, jumpH);
}

// Deepest penetration at a position, units. Zero or less is
// clear. Pure: does not move anything.
export function penetrationDepth(pos, colliders, fenceSegs, jumpH = 0) {
  let depth = 0;
  for (const c of colliders || []) {
    const hit = contactFor(c, false, pos, pos, null, jumpH);
    if (hit) depth = Math.max(depth, hit.depth);
  }
  for (const seg of fenceSegs || []) {
    const hit = contactFor(seg, true, pos, pos, null, jumpH);
    if (hit) depth = Math.max(depth, hit.depth);
  }
  return depth;
}

function stripInto(vel, pos, aways) {
  if (!vel) return;
  for (const away of aways) {
    const a = tangentPart(away, pos);
    if (a.lengthSq() < 1e-10) continue;
    a.normalize();
    const into = vel.dot(a);
    if (into < 0) vel.addScaledVector(a, -into);
  }
  vel.addScaledVector(pos, -vel.dot(pos));
}

// One position, projected out of everything it penetrates.
// Passes alternate direction so collider order cannot trap him
// in a corner. Returns the contacts it resolved.
function resolveOnce(pos, prev, vel, colliders, fenceSegs, jumpH) {
  const contacts = [];
  const items = [];
  for (const c of colliders || []) items.push([c, false]);
  for (const seg of fenceSegs || []) items.push([seg, true]);
  for (let pass = 0; pass < PASSES; pass++) {
    let moved = 0;
    const order = pass % 2 ? [...items].reverse() : items;
    for (const [item, isSeg] of order) {
      const hit = contactFor(item, isSeg, pos, prev, vel, jumpH);
      if (!hit || hit.depth <= 0) continue;
      hit.fix(pos);
      pos.normalize();
      moved = Math.max(moved, hit.depth);
      contacts.push(hit);
    }
    if (moved < 1e-4) break;
  }
  stripInto(vel, pos, contacts.map(h => h.away));
  return contacts;
}

// Swept resolve: walk prev -> pos in small substeps, resolving
// each, so the entry side is always known and nothing tunnels.
// Mutates pos and vel. Pure apart from that: the harness can
// drive it with plain vectors and collider lists.
export function resolvePlayerCollisions(pos, prev, vel,
  colliders, fenceSegs, jumpH = 0) {
  const start = prev ? prev.clone() : pos.clone();
  const target = pos.clone();
  const dist = start.angleTo(target) * R;
  const contacts = [];
  let fallback = false;

  if (!(dist > 1e-9) || dist > TELEPORT) {
    // Standing still inside something, or a teleport: just
    // depenetrate where he is. Prev still names the entry
    // side however far away it is, so a deep position exits
    // back the way he came, never through the far wall.
    contacts.push(...resolveOnce(pos, start,
      vel, colliders, fenceSegs, jumpH));
  } else {
    const steps = Math.min(MAX_SUBSTEPS, Math.ceil(dist / SUBSTEP));
    let lastClear = start.clone();
    for (let i = 1; i <= steps; i++) {
      const stepPrev = pos.clone();
      pos.copy(slerp(start, target, i / steps));
      const before = contacts.length;
      contacts.push(...resolveOnce(pos, stepPrev, vel,
        colliders, fenceSegs, jumpH));
      if (contacts.length === before ||
          penetrationDepth(pos, colliders, fenceSegs, jumpH) <= 0.01) {
        lastClear = pos.clone();
      }
    }
    // Pocket narrower than the player: the passes could not
    // clear it. Try keeping only the slide along the first
    // wall, then give up to the last clear spot. Either way he
    // is never left buried, and reverse input walks out.
    if (penetrationDepth(pos, colliders, fenceSegs, jumpH) > 0.03) {
      const first = contacts[0];
      let slid = false;
      if (first) {
        const move = tangentPart(target, start);
        const away = tangentPart(first.away, start).normalize();
        const into = move.dot(away);
        if (into < 0) move.addScaledVector(away, -into);
        const slideUnits = move.length() * R;
        if (slideUnits > 1e-4) {
          const trial = start.clone()
            .addScaledVector(move.normalize(),
              Math.min(dist, slideUnits) / R).normalize();
          resolveOnce(trial, start, vel, colliders, fenceSegs, jumpH);
          if (penetrationDepth(trial, colliders, fenceSegs, jumpH) <= 0.03) {
            pos.copy(trial);
            slid = true;
          }
        }
      }
      if (!slid) {
        pos.copy(lastClear);
        fallback = true;
      }
      stripInto(vel, pos, contacts.map(h => h.away));
    }
  }
  return { hit: contacts.length > 0, contacts, fallback };
}

/* ---------- planted trees ---------- */

// Planted trees are built by tools.js, which this file cannot
// ask to register a collider. Spot them in S.placed instead:
// a tree group is trunk cylinder plus two icosahedron crowns,
// which no house, lamp, stone, flag or flower matches. Scan
// only when the placed count changes.
const registeredPlaced = new WeakSet();
let scannedPlaced = -1;
function geoType(mesh) {
  const g = mesh && mesh.geometry;
  return g && (g.type || (g.constructor && g.constructor.name));
}
function isTreeGroup(obj) {
  return obj && obj.children && obj.children.length === 3 &&
    geoType(obj.children[0]) === 'CylinderGeometry' &&
    geoType(obj.children[1]) === 'IcosahedronGeometry';
}
export function registerPlantedTrees() {
  if (!S.placed || S.placed.length === scannedPlaced) return;
  scannedPlaced = S.placed.length;
  for (const obj of S.placed) {
    if (registeredPlaced.has(obj)) continue;
    registeredPlaced.add(obj);
    if (!isTreeGroup(obj) || !obj.userData || !obj.userData.dir) continue;
    // Pop-in animation starts the group near scale zero; the
    // target scale is the tree he will actually walk into.
    const pop = (S.popAnims || []).find(p => p.obj === obj);
    let scale = pop ? pop.target : obj.scale.x;
    if (!(scale > 0.5)) scale = 2.25;
    const dir = obj.userData.dir.clone();
    S.colliders.push({
      dir, kind: 'planted', height: 1.6, group: obj,
      radiusUnits: 0.10 * scale + 0.14
    });
    (S.cameraOccluders || (S.cameraOccluders = [])).push({
      dir, lift: 0.95 * scale, radius: 0.54 * scale,
      group: obj, kind: 'planted'
    });
  }
}

/* ---------- character entry point ---------- */

// prevDir is where he stood before this step's move. character.js
// passes it every substep; without it this still depenetrates.
export function applyCollision(prevDir) {
  registerPlantedTrees();
  const result = resolvePlayerCollisions(char.dir,
    prevDir || char.dir, char.vel, S.colliders, S.fenceSegs,
    char.jumpH || 0);
  const heading = tangentPart(char.heading, char.dir);
  if (heading.lengthSq() > 1e-10) char.heading.copy(heading.normalize());
  if (char.vel) {
    char.vel.addScaledVector(char.dir, -char.vel.dot(char.dir));
  }
  return result;
}
