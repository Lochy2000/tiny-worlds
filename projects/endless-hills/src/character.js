// character.js: the traveller in the hills.
// The model and poses are the shared ones in shared/, the same
// traveller as Small Planet: brick brimmed hat with ochre band,
// teal lathed coat, brick scarf clear of the ochre backpack,
// cream bedroll, jointed limbs, blinking face. This file only
// maps the flat-ground mover onto the shared blended poses.
import * as THREE from 'three';
import { buildTraveller, poseTargets, blendPose, blendedAngles,
  applyTravellerPose } from '../../../shared/traveller3d.js';

export function buildCharacter() {
  const trav = buildTraveller(THREE);
  trav.prevHeading = null;
  trav.turnSm = 0;
  trav.sit = 0;
  // Keep the old joint names around for anything that pokes them.
  trav.limbs = {
    L: { arm: trav.armL, elbow: trav.elbowL, leg: trav.legL, knee: trav.kneeL },
    R: { arm: trav.armR, elbow: trav.elbowR, leg: trav.legR, knee: trav.kneeR }
  };
  return trav;
}

const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));

// Pose from mover state. dt seconds, t total time.
export function poseCharacter(c, m, dt, t) {
  c.root.position.set(m.x, m.y, m.z);
  c.root.rotation.y = m.heading;

  // Lean into turns, smoothed and clamped like Small Planet.
  if (c.prevHeading === null) c.prevHeading = m.heading;
  const turnRate = dt > 0 ? wrapAngle(m.heading - c.prevHeading) / dt : 0;
  c.prevHeading = m.heading;
  const leanTarget = Math.max(-0.16, Math.min(0.16, turnRate * 0.09));
  c.turnSm += (leanTarget - c.turnSm) * (1 - Math.exp(-dt * 8));

  // Stride phase follows ground speed. The rate keeps the old
  // cadence at full speed; the angles are the canonical ones.
  c.phase += dt * m.speed * 2.9;
  if (m.landed) c.squash = m.landed;

  const sitting = m.grounded && m.idleTime > 9;
  c.sit = sitting ? 1 : 0;
  const target = poseTargets({
    moving: m.moving || m.speed > 0.35,
    sailing: false,
    sitting,
    grounded: m.grounded
  });
  blendPose(c.pose, target, Math.max(dt, 0.0001));
  const a = blendedAngles(c.pose, c.phase, t);
  applyTravellerPose(c, a, {
    dt, t, phase: c.phase,
    jumpV: m.grounded ? 0 : m.vy,
    turn: c.turnSm
  });
}
