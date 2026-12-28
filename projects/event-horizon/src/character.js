// character.js: the traveller on his rock.
// The model is the shared one from shared/traveller3d.js, the
// same traveller as Small Planet, Endless Hills and Parcel
// Island: brick brimmed hat with ochre band, brick scarf,
// ochre backpack with cream bedroll, jointed limbs, blinking
// face. This file only owns the rock and the pose: braced
// legs, one hand holding the rock, the other waving, scarf
// streaming toward the hole. The disc shader in world.js is
// not touched by any of this.
import { buildTraveller, blinkScale }
  from '../../../shared/traveller3d.js';

// Canonical traveller height is about 1.47 units. At 1.45
// inside the group he matches the old simplified figure,
// which stood about 2.13 units on the same rock.
export const TRAVELLER_SCALE = 1.45;
export const FIGURE_BASE_Y = 0.35;

export function buildRockCharacter(THREE) {
  const g = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial(
    { color: c, roughness: 0.95, flatShading: true });

  // The rock, unchanged from the old figure.
  const rock = new THREE.Mesh(
    new THREE.DodecahedronGeometry(1.5, 0), mat('#5A5148'));
  rock.scale.set(1.25, 0.75, 1);
  rock.position.y = -0.7;
  g.add(rock);
  const rock2 = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.7, 0), mat('#6B6156'));
  rock2.position.set(1.3, -1.1, 0.4);
  g.add(rock2);

  const figure = new THREE.Group();
  figure.position.y = FIGURE_BASE_Y;
  g.add(figure);

  // No shadow maps in this scene, so no shadow flags either.
  const traveller = buildTraveller(THREE,
    { scale: TRAVELLER_SCALE, shadows: false });
  figure.add(traveller.group);

  g.userData = { traveller, figure };
  poseRockCharacter(g.userData, 0);
  return g;
}

// Pose for one frame. elapsed is seconds since the scene
// started. Sign convention from the shared builder: local
// +z is forward (toward the hole here), positive rotation.x
// swings a limb backward, knees bend positive, elbows bend
// negative.
export function poseRockCharacter(userData, elapsed) {
  const { traveller: t, figure } = userData;

  // Same bob the old figure had.
  figure.position.y = FIGURE_BASE_Y
    + Math.sin(elapsed * 1.7) * 0.04;

  // Braced legs, slight split, knees soft. He is holding on
  // against the pull, not standing at ease.
  t.legL.rotation.set(-0.18, 0, -0.16);
  t.legR.rotation.set(0.22, 0, 0.16);
  t.kneeL.rotation.x = 0.28;
  t.kneeR.rotation.x = 0.18;
  t.body.rotation.x = 0.08;

  // Left arm down and out, hand on the rock.
  t.armL.rotation.set(0.25, 0, -0.85);
  t.elbowL.rotation.set(-0.25, 0, -0.15);

  // Right arm raised and waving. A hanging arm rotated
  // 2.5 rad about z points up and out; the wave keeps the
  // old speed and swing, 5.2 rad/s and 0.38 rad, with the
  // elbow flapping a beat behind the shoulder.
  const wave = Math.sin(elapsed * 5.2);
  t.armR.rotation.set(-0.15, 0, 2.5 + wave * 0.38);
  t.elbowR.rotation.set(-0.45,
    0, -0.35 + Math.sin(elapsed * 5.2 - 0.6) * 0.3);

  // Head turned a touch toward the hole, face still reading
  // three-quarter from the default camera. Blink on the
  // shared timing, hat lagging the bob a little.
  t.head.rotation.y = 0.32 + Math.sin(elapsed * 0.55) * 0.06;
  t.head.rotation.x = -0.1;
  const blink = blinkScale(elapsed);
  for (const eye of t.eyes) eye.scale.y = 1.25 * blink;
  t.hat.rotation.x = -0.06 + Math.sin(elapsed * 1.7) * 0.03;
  t.torso.position.y = 0.45
    + (Math.sin(elapsed * 1.7) * 0.5 + 0.5) * 0.012;

  // Scarf tail flipped forward so it streams toward the
  // hole (+z local) instead of trailing behind him. The
  // chain normally extends -z clear of the pack; the first
  // segment rotated 1.9 rad about x lifts it up and forward
  // past his shoulder, the next bends it over toward the
  // hole, and the rest wave. Splayed a touch to his right
  // so it clears the hat brim and the bedroll.
  const scarfBase = [1.9, 0.65, 0.15, -0.1];
  t.scarfSegs.forEach((seg, i) => {
    seg.rotation.x = scarfBase[i]
      + Math.sin(elapsed * 6 - i * 1.2) * 0.07 * (i + 1);
    seg.rotation.y = Math.sin(elapsed * 4.6 - i * 0.9) * 0.08;
    seg.rotation.z = i === 0 ? -0.28 : -0.05;
  });
}
