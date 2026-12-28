// collision.js: sphere collision for houses and fences.
// Pushes the character direction out along the tangent so diagonal
// input slides along walls. Trees have no colliders, on purpose.
import * as THREE from 'three';
import { R } from './config.js';
import { S } from './state.js';
import { slerpDir } from './planet.js';
import { char } from './character.js';

// Remove the into-wall part of walk velocity so easing does not
// keep pushing through a house or fence between steps.
function stopInto(away) {
  if (!char.vel) return;
  const into = char.vel.dot(away);
  if (into < 0) char.vel.addScaledVector(away, -into);
}

// Collision on a sphere: S.colliders are angular radii around a
// direction. If the character is inside one, push the direction
// out along the tangent away from the collider centre. The push
// only removes the into-wall part of the move, so diagonal input
// slides along the wall instead of sticking. Trees have no
// S.colliders, on purpose.
export function applyCollision() {
  for (const c of S.colliders) {
    const dist = char.dir.angleTo(c.dir);
    // House footprint: an oriented box on the tangent plane,
    // half extents from shared scale plus traveller radius.
    // A circle round a 4.13 by 3.35 house would block the
    // whole village. Push out through the nearest face, so
    // diagonal input still slides along the wall.
    if (c.halfW && dist < c.radius + 0.02) {
      const q = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0), c.dir.clone().normalize());
      const bx = new THREE.Vector3(Math.cos(c.spin), 0, -Math.sin(c.spin))
        .applyQuaternion(q);
      const bz = new THREE.Vector3(Math.sin(c.spin), 0, Math.cos(c.spin))
        .applyQuaternion(q);
      const off = char.dir.clone()
        .addScaledVector(c.dir, -char.dir.dot(c.dir))
        .multiplyScalar(R);
      let x = off.dot(bx), z = off.dot(bz);
      if (Math.abs(x) < c.halfW && Math.abs(z) < c.halfD) {
        let away;
        if (c.halfW - Math.abs(x) < c.halfD - Math.abs(z)) {
          const sign = x >= 0 ? 1 : -1;
          x = sign * c.halfW;
          away = bx.clone().multiplyScalar(sign);
        } else {
          const sign = z >= 0 ? 1 : -1;
          z = sign * c.halfD;
          away = bz.clone().multiplyScalar(sign);
        }
        char.dir.copy(c.dir.clone()
          .addScaledVector(bx, x / R)
          .addScaledVector(bz, z / R).normalize());
        stopInto(away);
      }
      continue;
    }
    if (dist < c.radius && dist > 0.00001) {
      const away = char.dir.clone()
        .addScaledVector(c.dir, -char.dir.dot(c.dir)).normalize();
      char.dir.copy(c.dir.clone()
        .addScaledVector(away, Math.tan(c.radius)).normalize());
      stopInto(away);
    }
  }
  for (const seg of S.fenceSegs) {
    // Closest point on the fence run, sampled along the arc.
    let closest = null, closestDist = 1e9;
    for (let i = 0; i <= 8; i++) {
      const pt = slerpDir(seg.a, seg.b, i / 8);
      const d = char.dir.angleTo(pt);
      if (d < closestDist) { closestDist = d; closest = pt; }
    }
    const radius = 0.024;
    if (closestDist < radius && closestDist > 0.00001) {
      const away = char.dir.clone()
        .addScaledVector(closest, -char.dir.dot(closest)).normalize();
      char.dir.copy(closest.clone()
        .addScaledVector(away, Math.tan(radius)).normalize());
      stopInto(away);
    }
  }
  char.heading.addScaledVector(char.dir, -char.heading.dot(char.dir)).normalize();
}
