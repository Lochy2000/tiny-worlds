// collision.js: sphere collision for houses and fences.
// Pushes the character direction out along the tangent so diagonal
// input slides along walls. Trees have no colliders, on purpose.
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
    const radius = 0.026;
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
