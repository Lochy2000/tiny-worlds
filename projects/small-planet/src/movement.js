// movement.js: pure movement maths from the declutter pass.
// Sun cycle, fixed-step accumulator, walk easing, camera spring,
// boat collision and small control rules. No DOM, no scene, so
// the Node harness can measure the exact values the preview used.
import * as THREE from 'three';

export const DAY_PERIOD = 300;        // seconds, one full sun cycle
export const PHYS_STEP = 1 / 120;     // fixed physics step
export const PHYS_MAX_STEPS = 12;     // per frame, then time is dropped
export const FRAME_DT_MAX = 0.1;      // clamp long frames and tab returns

export const WALK_ACCEL_RATE = 7;     // velocity ease toward target, /s
export const WALK_STOP_RATE = 9;      // velocity ease toward zero, /s
export const HEADING_RATE = 8;        // heading ease, /s
export const MOVE_AMT_RATE = 8;       // walk pose amount ease, /s
export const TURN_LEAN_MAX = 0.16;    // rad, body roll into a turn

export const CAMERA_K = 38;           // spring stiffness
export const CAMERA_C = 2 * Math.sqrt(38); // critical damping, 12.33
export const CAM_DIST_MIN = 2.6;      // zoom target limits
export const CAM_DIST_DEFAULT = 7.4;  // walk framing, grown props
export const CAM_PITCH_DEFAULT = 0.58;
export const CAM_DIST_MAX = 15;
export const CAM_FROM_MIN = 2.4;      // actual distance from target limits
export const CAM_FROM_MAX = 16.5;
export const CAM_PITCH_MIN = 0.06;
export const CAM_PITCH_MAX = 1.25;

export const BOAT_THRUST = 2.2;
export const BOAT_THRUST_DIR_RATE = 2.5; // thrust direction ease, /s
export const BOAT_DRAG = 0.55;           // velocity decay, exp(-0.55 dt)
export const BOAT_HEADING_RATE = 1.9;
export const BOAT_HEEL_RATE = 3.5;
export const BOAT_HEEL_MAX = 0.18;

export const ISLET_BOAT_CLEARANCE = 0.095; // grown dinghy half-length
export const ISLET_STONE_RADIUS = 0.17;   // pickup angle at the islet
export const STONE_RADIUS = 0.075;         // pickup angle elsewhere
export const SAIL_NEAR_ANGLE = 0.20;       // Sail shows this close to boat
export const SAIL_WADE_H = 0.02;           // or wading shallower than this
export const RAISE_REBUILD_DELTA = 0.004;  // terrain rebuild throttle

// Sun direction at a cycle time. The base direction is the spawn
// noon direction, so sunFace at the start point runs 1 at 0s, 0
// at 75s, -1 at 150s, 0 at 225s and back to 1 at 300s. The far
// side of the planet is at -1 when the cycle starts.
export function sunAxisFor(base) {
  return new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, 0))
    .normalize();
}
export function sunDirAt(elapsed, base, axis, out) {
  const angle = (elapsed / DAY_PERIOD) * Math.PI * 2;
  return out.copy(base).applyAxisAngle(axis, angle).normalize();
}
// Mutates sunDir in place. Shader uniforms hold a reference to
// the same vector, so they follow the cycle with no extra wiring.
export function updateSunCycle(elapsed, sunDir, base, axis) {
  if (!Number.isFinite(elapsed)) elapsed = 0;
  return sunDirAt(elapsed, base, axis, sunDir);
}

// Fixed-step accumulator. Frame time is clamped, NaN and
// negative frames count as zero, and at most PHYS_MAX_STEPS run
// per frame so a slow frame cannot spiral into more work.
export function advanceAccumulator(acc, frameDt) {
  let dt = Number.isFinite(frameDt) ? frameDt : 0;
  dt = Math.min(Math.max(dt, 0), FRAME_DT_MAX);
  let total = (Number.isFinite(acc) ? acc : 0) + dt;
  let steps = Math.floor(total / PHYS_STEP);
  if (steps > PHYS_MAX_STEPS) {
    steps = PHYS_MAX_STEPS;
    total = 0;
  } else {
    total -= steps * PHYS_STEP;
  }
  return { steps, acc: total };
}

// Tangent velocity eased toward the target. Exponential ease is
// frame-rate independent: 95 percent of walk speed in about
// 0.43s, and a stop from full speed to under 0.25 in about 0.28s.
export function stepWalkVelocity(vel, target, dt, tuning = null) {
  const rate = target.lengthSq() > 0.0001
    ? (tuning ? tuning.accel : WALK_ACCEL_RATE)
    : (tuning ? tuning.stop : WALK_STOP_RATE);
  vel.lerp(target, 1 - Math.exp(-dt * rate));
  return vel;
}
export function easeAmount(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-dt * rate));
}

// Calm movement, approved 29 Dec 2026: top speed 2.2,
// wider deadzone, power curve so half stick is a stroll,
// slower accel, stop and heading, camera lags turns.
export function moveTuning() {
  return {
    topSpeed: 2.2, deadzone: 0.14, curve: 1.35,
    accel: 4.5, stop: 6.5, heading: 5.5, camFollow: 2.2 };
}
// Stick magnitude to speed fraction. Keys report len 1 or
// more, so they still get full speed.
export function stickSpeedFraction(len, tuning) {
  if (!(len > tuning.deadzone)) return 0;
  const deflect = Math.min(1,
    (len - tuning.deadzone) / (1 - tuning.deadzone));
  return Math.pow(deflect, tuning.curve);
}

// Critically damped camera spring, correct sign: acceleration
// pulls the camera toward the desired point and damping opposes
// its velocity. A flipped sign here is what sent the Parcel
// Island camera zooming away to black. Substeps at PHYS_STEP.
export function stepCameraSpring(pos, vel, desired, dt) {
  let frame = Number.isFinite(dt) ? dt : 0;
  frame = Math.min(Math.max(frame, 0), FRAME_DT_MAX);
  const steps = Math.max(1, Math.min(PHYS_MAX_STEPS,
    Math.ceil(frame / PHYS_STEP)));
  const h = frame / steps;
  const accel = new THREE.Vector3();
  for (let i = 0; i < steps; i++) {
    accel.copy(desired).sub(pos).multiplyScalar(CAMERA_K)
      .addScaledVector(vel, -CAMERA_C);
    vel.addScaledVector(accel, h);
    pos.addScaledVector(vel, h);
  }
  return pos;
}
export function isFiniteVec(v) {
  return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) &&
    Number.isFinite(v.z);
}

// Boat against the rock islet. Houses do not block the boat, the
// islet does: push the boat out to rock radius plus clearance,
// remove the velocity heading into the rock, and damp what is
// left a touch so a grazing pass slides round and a head-on hit
// stops instead of sailing through.
export function applyBoatCollision(boatLike, colliders) {
  for (const c of colliders) {
    if (c.kind !== 'islet') continue;
    const minAngle = c.radius + ISLET_BOAT_CLEARANCE;
    const dist = boatLike.dir.angleTo(c.dir);
    if (dist >= minAngle) continue;
    let away = boatLike.dir.clone()
      .addScaledVector(c.dir, -boatLike.dir.dot(c.dir));
    if (away.lengthSq() < 1e-8) {
      away = boatLike.heading.clone()
        .addScaledVector(c.dir, -boatLike.heading.dot(c.dir));
    }
    if (away.lengthSq() < 1e-8) continue;
    away.normalize();
    boatLike.dir.copy(c.dir.clone()
      .addScaledVector(away, Math.tan(minAngle)).normalize());
    const into = boatLike.vel.dot(away);
    if (into < 0) boatLike.vel.addScaledVector(away, -into);
    boatLike.vel.multiplyScalar(0.985);
    boatLike.vel.addScaledVector(boatLike.dir,
      -boatLike.vel.dot(boatLike.dir));
  }
  return boatLike;
}

// Sail is contextual: shown while sailing (as Step ashore), near
// the moored boat, or wading. Not a permanent button.
export function sailVisible({ sailing, boatAngle, height }) {
  return !!sailing || boatAngle < SAIL_NEAR_ANGLE || height < SAIL_WADE_H;
}
export function stonePickupRadius(stone) {
  return stone && stone.islet ? ISLET_STONE_RADIUS : STONE_RADIUS;
}

// Wide raised framing, approved 29 Dec 2026. One distance
// and pitch on land, village included, so walking past a
// house cannot zoom the view. Desktop is the main target;
// phone pulls farther back so the same world fits portrait.
// Boat framing changes only when boarding or stepping ashore.
export function cameraFraming({ sailing = false, aspect = 1 } = {}) {
  const phone = Number.isFinite(aspect) && aspect < 0.72;
  if (sailing) return {
    dist: phone ? 14.2 : 12.0, pitch: 0.84,
    targetH: 0.88, yawOffset: 0.42 };
  return {
    dist: phone ? 13.0 : 10.8, pitch: phone ? 0.80 : 0.74,
    targetH: 0.72, yawOffset: 0 };
}

// Fade tree canopy only. Nothing else ghosts: roofs, walls,
// trunks, boat, clouds and props stay solid. Between camera
// and traveller gets a strong ghost, ahead a weaker one.
export function fadeOpacityForBlocker(blocker, where) {
  if (!blocker || blocker.part !== 'canopy') return 1;
  return where === 'between' ? 0.16 : 0.30;
}

// Blockers in the cone he is about to walk or look through.
// Axis and up are tangent and surface normal at the traveller.
// The cone is wide near him and reaches 4.8 units, about two
// seconds of walking, so a canopy ghosts before it fills the
// frame rather than popping when it crosses the view line.
export function aheadConeBlockers(target, axis, up, blockers) {
  if (!isFiniteVec(target) || !isFiniteVec(axis) ||
      axis.lengthSq() < 1e-8) return [];
  const a = axis.clone().normalize();
  const u = isFiniteVec(up) && up.lengthSq() > 1e-8
    ? up.clone().normalize() : new THREE.Vector3(0, 1, 0);
  const out = [], seen = new Set();
  for (const b of blockers || []) {
    const centre = blockerCentre(b);
    const radius = blockerRadius(b);
    if (!centre || !(radius > 0)) continue;
    const rel = centre.clone().sub(target);
    const along = rel.dot(a);
    const height = rel.dot(u);
    if (along < -0.45 || along > 4.8 || height < -0.45 ||
        height > 4.4) continue;
    const perpSq = Math.max(0, rel.lengthSq() - along * along -
      height * height);
    const width = 0.95 + radius * 0.72 + Math.max(0, along) * 0.10;
    if (perpSq > width * width) continue;
    const base = b.group || b.item || b;
    const key = (base.uuid || base.index || '') + '|' +
      (b.part || '') + '|' + (b.kind || '');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(b);
  }
  return out;
}

// Camera occlusion, pure maths. Blockers are spheres
// { centre, radius, house?, group?, kind?, fade? }. The old
// version ignored any hit closer than 0.7 to the target and
// floored the pull-in at minDist, so a wall right behind the
// traveller was skipped and the floored stop could sit inside
// the wall itself: black or hollow geometry filling the frame
// (seeds 478606 / 202289). Now every hit is reported raw.
//
// occlusionDistance stays backward compatible: dist is still
// the pull-in stop floored at minDist and house is still the
// blocking house. Extra fields carry the truth the floor used
// to hide: hitDist is the raw first hit along target ->
// desired (Infinity when clear), blocked says the segment is
// obstructed at all, blocker is that sphere, and
// containsTarget / nearTarget mark geometry the traveller is
// standing in or hugging, which no camera placement can dodge
// and which the caller should fade instead. When hitDist -
// margin is below minDist, dist is NOT a safe place to put the
// camera; use cameraClearPosition, which moves sideways or up.
export const CAMERA_MARGIN = 0.32;    // camera to blocker surface
export const CAMERA_MIN_FRAMING = 4.1; // below this he fills frame

function blockerCentre(b) {
  const c = b && (b.centre || b.center);
  return isFiniteVec(c) ? c : null;
}
function blockerRadius(b) {
  const r = b && b.radius;
  return Number.isFinite(r) && r > 0 ? r : 0;
}
// First hit of segment target -> target + dir * full against
// one sphere, or null. dir must be unit length. A target
// inside the sphere hits at 0: that is reported, not ignored.
export function segmentBlockerHit(target, dir, full, b) {
  const centre = blockerCentre(b);
  const radius = blockerRadius(b);
  if (!centre || !(radius > 0) || !(full > 0)) return null;
  const tx = centre.x - target.x, ty = centre.y - target.y,
    tz = centre.z - target.z;
  const along = tx * dir.x + ty * dir.y + tz * dir.z;
  const centreSq = tx * tx + ty * ty + tz * tz;
  const perpSq = centreSq - along * along;
  const rSq = radius * radius;
  if (perpSq >= rSq) return null;
  const half = Math.sqrt(rSq - perpSq);
  const hit = along - half;
  const exit = along + half;
  if (exit < 0 || hit > full) return null;
  const containsTarget = centreSq < rSq;
  return { hit: Math.max(0, hit), exit, along, containsTarget,
    // At the traveller: standing in it, hit within arm's
    // reach, or centre within a step of its surface. No
    // camera placement dodges geometry he is next to; fade
    // it if it can fade. Capped by radius so one huge
    // registered sphere cannot exempt a whole wall.
    nearTarget: containsTarget || hit < 0.45 ||
      (radius <= 1.35 && centreSq < (radius + 0.55) ** 2) };
}

export function occlusionDistance(target, desired, blockers,
  minDist = 2.7) {
  const opts = (minDist && typeof minDist === 'object') ? minDist : {};
  const floor = Number.isFinite(opts.minDist) ? opts.minDist
    : (Number.isFinite(minDist) ? minDist : 2.7);
  const margin = Number.isFinite(opts.margin) ? opts.margin : 0.35;
  const ray = desired.clone().sub(target);
  const full = ray.length();
  if (!(full > 0.001)) {
    return { dist: full, house: null, blocker: null,
      hitDist: Infinity, blocked: false, containsTarget: false,
      nearTarget: false, hitNearTarget: false };
  }
  const dir = ray.clone().multiplyScalar(1 / full);
  let hitDist = Infinity, blocker = null, hitNearTarget = false;
  let containsTarget = false, nearBlocker = null;
  for (const b of blockers || []) {
    const hit = segmentBlockerHit(target, dir, full, b);
    if (!hit) continue;
    if (hit.containsTarget) {
      containsTarget = true;
      if (!nearBlocker) nearBlocker = b;
      continue;
    }
    if (hit.hit < hitDist) {
      hitDist = hit.hit; blocker = b; hitNearTarget = hit.nearTarget;
    }
  }
  const blocked = hitDist < full;
  const stop = blocked
    ? Math.min(full, Math.max(floor, hitDist - margin)) : full;
  const lead = blocker || nearBlocker;
  return {
    dist: stop,
    house: (lead && lead.house) || null,
    blocker: lead || null,
    hitDist,
    blocked,
    containsTarget,
    // Geometry within arm's reach of the traveller: the camera
    // cannot get between him and it, so fade it if it can fade.
    nearTarget: containsTarget || hitNearTarget,
    hitNearTarget
  };
}

// Signed clearance from a point to the nearest blocker surface.
// Negative means inside that sphere. Infinity when no blockers.
export function pointBlockerClearance(pos, blockers) {
  let best = Infinity, worst = null;
  for (const b of blockers || []) {
    const centre = blockerCentre(b);
    const radius = blockerRadius(b);
    if (!centre || !(radius > 0)) continue;
    const clear = pos.distanceTo(centre) - radius;
    if (clear < best) { best = clear; worst = b; }
  }
  return { clearance: best, blocker: worst };
}

// Push a point out of every blocker sphere plus margin, in
// place. Iterated because leaving one sphere can enter the
// next (house wall grid, tree canopy pair). A point at a
// sphere centre has no gradient, so it leaves along
// fallbackDir, then up, then +X. Returns how far it moved.
export function pushOutOfBlockers(pos, blockers, opts = {}) {
  const margin = Number.isFinite(opts.margin) ? opts.margin
    : CAMERA_MARGIN;
  const before = pos.clone();
  for (let pass = 0; pass < 10; pass++) {
    let moved = false;
    for (const b of blockers || []) {
      const centre = blockerCentre(b);
      const radius = blockerRadius(b);
      if (!centre || !(radius > 0)) continue;
      const away = pos.clone().sub(centre);
      const dist = away.length();
      const need = radius + margin;
      if (dist >= need) continue;
      if (dist < 1e-6) {
        away.copy(opts.fallbackDir || opts.up ||
          new THREE.Vector3(0, 1, 0));
        if (away.lengthSq() < 1e-8) away.set(1, 0, 0);
        away.normalize();
      } else {
        away.multiplyScalar(1 / dist);
      }
      pos.copy(centre).addScaledVector(away, need);
      moved = true;
    }
    if (!moved) break;
  }
  return pos.distanceTo(before);
}

// Blockers the view segment target -> pos passes through,
// including any the target stands inside. The caller fades
// the ones with a group; instanced ones have none and must be
// dodged by placement instead. Deduped by group where present.
export function segmentBlockers(target, pos, blockers) {
  const ray = pos.clone().sub(target);
  const full = ray.length();
  if (!(full > 0.001)) return [];
  const dir = ray.clone().multiplyScalar(1 / full);
  const out = [], seenGroups = new Set();
  for (const b of blockers || []) {
    const hit = segmentBlockerHit(target, dir, full, b);
    if (!hit) continue;
    // A graze right at the camera end still fills the frame
    // edge, so it counts. Only a hit past the camera does not.
    if (hit.hit > full - 0.02 && !hit.containsTarget) continue;
    if (b.group) {
      const gkey = b.group.uuid + '|' + (b.part || '');
      if (seenGroups.has(gkey)) continue;
      seenGroups.add(gkey);
    }
    out.push(b);
  }
  return out;
}

// Find a camera position near desired that is actually clear:
// outside every blocker plus margin, with an unobstructed
// segment back to the target. Tries, in scored order, the
// desired spot, a pull-in before the first hit, sideways
// swings round the planet up axis, raised pitch, and
// swing-plus-raise combos. Pulling in under minFraming is
// penalised hard, so a wall behind him moves the camera round
// or over it at a readable distance instead of parking huge
// and close. Geometry containing or hugging the target is
// exempt from the segment test (he is standing in it; fade
// it) but the camera point itself must still be outside it.
//
// opts: up (planet normal at target), margin, minDist,
// maxDist, minFraming, preferDir (previous offset direction,
// small hysteresis so the swing side does not flip frame to
// frame), pointClear(pos) and segmentClear(target, pos)
// callbacks for terrain, checked lazily in score order.
// Returns { position, dist, blocked, adjusted, hitDist,
// fadeBlockers }. blocked means no candidate was fully clear
// and position is the least-bad pushed-out spot; the caller
// fades fadeBlockers with groups either way.
export function cameraClearPosition(target, desired, blockers,
  opts = {}) {
  const margin = Number.isFinite(opts.margin) ? opts.margin
    : CAMERA_MARGIN;
  const offset = desired.clone().sub(target);
  const wantDist = offset.length();
  if (!(wantDist > 0.001) || !isFiniteVec(desired)) {
    return { position: desired.clone(), dist: wantDist,
      blocked: true, adjusted: false, hitDist: Infinity,
      fadeBlockers: [] };
  }
  const dir0 = offset.clone().multiplyScalar(1 / wantDist);
  const minDist = Math.min(wantDist,
    Number.isFinite(opts.minDist) ? opts.minDist : CAM_FROM_MIN);
  const maxDist = Math.max(wantDist,
    Number.isFinite(opts.maxDist) ? opts.maxDist : CAM_FROM_MAX);
  const minFraming = Number.isFinite(opts.minFraming)
    ? opts.minFraming : CAMERA_MIN_FRAMING;
  let up = isFiniteVec(opts.up) && opts.up.lengthSq() > 1e-8
    ? opts.up.clone().normalize() : new THREE.Vector3(0, 1, 0);
  if (Math.abs(up.dot(dir0)) > 0.98) {
    up = Math.abs(dir0.y) < 0.9 ? new THREE.Vector3(0, 1, 0)
      : new THREE.Vector3(1, 0, 0);
  }
  // Broad phase: a blocker farther than the longest candidate
  // plus its radius cannot touch the point or the segment.
  const reach = maxDist + margin + 0.5;
  const near = [];
  for (const b of blockers || []) {
    const centre = blockerCentre(b);
    const radius = blockerRadius(b);
    if (!centre || !(radius > 0)) continue;
    if (centre.distanceTo(target) <= reach + radius) near.push(b);
  }
  const occ = occlusionDistance(target, desired, near,
    { minDist, margin });

  const candidates = [];
  const addCand = (dir, dist, kind) => {
    if (!isFiniteVec(dir) || dir.lengthSq() < 1e-8) return;
    const d = dir.clone().normalize();
    // Never look straight down the up axis: lookAt with camUp
    // along the view direction is degenerate and flips.
    if (d.dot(up) > 0.93) {
      d.addScaledVector(up, -(d.dot(up) - 0.93)).normalize();
    }
    const clamped = Math.min(maxDist, Math.max(minDist, dist));
    candidates.push({ dir: d, dist: clamped, kind,
      pos: target.clone().addScaledVector(d, clamped) });
  };
  addCand(dir0, wantDist, 'desired');
  if (occ.blocked && occ.hitDist - margin >= minDist) {
    addCand(dir0, occ.hitDist - margin, 'pull-in');
  }
  // Raised pitch: slerp the offset direction toward up.
  const raised = t => dir0.clone().multiplyScalar(1 - t)
    .addScaledVector(up, t).normalize();
  for (const t of [0.28, 0.5, 0.72]) {
    addCand(raised(t), wantDist, 'raise');
    addCand(raised(t), wantDist * 0.85, 'raise');
  }
  // Slightly lower can duck under a canopy or cloud.
  addCand(dir0.clone().multiplyScalar(1.18)
    .addScaledVector(up, -0.18).normalize(), wantDist, 'lower');
  addCand(raised(0.85), wantDist * 0.72, 'raise');
  for (const yaw of [0.3, -0.3, 0.55, -0.55, 0.85, -0.85,
    1.2, -1.2, 1.65, -1.65, 2.25, -2.25]) {
    const swung = dir0.clone().applyAxisAngle(up, yaw);
    addCand(swung, wantDist, 'swing');
    addCand(swung, wantDist * 0.82, 'swing');
    const swungRaised = swung.clone().multiplyScalar(0.62)
      .addScaledVector(up, 0.38).normalize();
    addCand(swungRaised, wantDist * 0.92, 'swing-raise');
  }

  const prefer = isFiniteVec(opts.preferDir) &&
    opts.preferDir.lengthSq() > 1e-8
    ? opts.preferDir.clone().normalize() : null;
  // One pass per candidate over the near blockers: point
  // clearance, hard segment block, and soft near-target
  // penalty together. Near-target geometry on the segment is
  // a soft block, not a free pass: a swing that clears the
  // canopy he is standing under beats staying behind it, but
  // if every candidate has it, the camera still places.
  // Fadeable groups cost less, fading handles them. Every
  // other sphere on the segment blocks however close to the
  // target it starts: that was the old 0.7 blind spot.
  for (const c of candidates) {
    let cost = c.dir.angleTo(dir0) * 2.1 +
      Math.abs(c.dist - wantDist) / wantDist * 1.1;
    if (c.dist < minFraming) cost += (minFraming - c.dist) * 0.85;
    if (prefer) cost += c.dir.angleTo(prefer) * 0.4;
    if (c.kind === 'raise' || c.kind === 'swing-raise') cost += 0.06;
    let soft = 0, clearance = Infinity, segOk = true;
    for (const b of near) {
      const centre = b.centre || b.center;
      const dx = c.pos.x - centre.x, dy = c.pos.y - centre.y,
        dz = c.pos.z - centre.z;
      const clear = Math.sqrt(dx * dx + dy * dy + dz * dz) - b.radius;
      if (clear < clearance) clearance = clear;
      const hit = segmentBlockerHit(target, c.dir, c.dist, b);
      if (!hit || hit.hit >= c.dist - 0.02) continue;
      if (hit.nearTarget) {
        soft += (b.group && b.fade !== false) ? 0.35 : 1.6;
      } else {
        segOk = false;
      }
    }
    c.cost = cost + Math.min(2.4, soft);
    c.segOk = segOk;
    c.penetration = Math.max(0, margin - clearance);
  }
  candidates.sort((a, b) => a.cost - b.cost);

  let bestEffort = null;
  for (const c of candidates) {
    const pointOk = c.penetration <= 0.001 &&
      (!opts.pointClear || opts.pointClear(c.pos));
    if (c.segOk && pointOk &&
        (!opts.segmentClear || opts.segmentClear(target, c.pos))) {
      return { position: c.pos, dist: c.dist, blocked: false,
        adjusted: c.kind !== 'desired', hitDist: occ.hitDist,
        fadeBlockers: segmentBlockers(target, c.pos, near) };
    }
    const badness = c.penetration * 3 + (c.segOk ? 0 : 1.2) +
      (pointOk ? 0 : 0.8) + c.cost * 0.12;
    if (!bestEffort || badness < bestEffort.badness) {
      bestEffort = { ...c, badness };
    }
  }
  // Nothing fully clear: least-bad spot, pushed out of every
  // sphere so the camera is at least never inside geometry.
  // The caller fades what is left on the segment.
  const pos = bestEffort.pos.clone();
  pushOutOfBlockers(pos, near,
    { margin, fallbackDir: bestEffort.dir, up });
  if (opts.pointClear && !opts.pointClear(pos) && opts.liftPoint) {
    opts.liftPoint(pos);
    pushOutOfBlockers(pos, near,
      { margin, fallbackDir: bestEffort.dir, up });
  }
  return { position: pos, dist: pos.distanceTo(target),
    blocked: true, adjusted: true, hitDist: occ.hitDist,
    fadeBlockers: segmentBlockers(target, pos, near) };
}
