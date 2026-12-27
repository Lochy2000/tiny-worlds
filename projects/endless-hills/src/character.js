// character.js: the little walker and his pose.
// Same character as Small Planet: brick-red hat, ochre backpack,
// trailing scarf, swinging arms, look-around idle, sits down if
// left alone. Built from plain shapes, posed by hand each frame.
import * as THREE from 'three';

const mat = (c, flat = false) =>
  new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: flat });

export function buildCharacter() {
  const root = new THREE.Group();      // at ground, faces heading
  const body = new THREE.Group();      // squash and bob live here
  root.add(body);

  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.27, 0.52, 12), mat('#3E6B7E'));
  coat.position.y = 0.58; coat.castShadow = true; body.add(coat);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.255, 0.07, 12), mat('#6B4A2E'));
  belt.position.y = 0.42; body.add(belt);

  const head = new THREE.Group();
  head.position.y = 0.98; body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), mat('#E8C39A'));
  skull.castShadow = true; head.add(skull);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10), mat('#4A3421'));
  hair.position.set(0, 0.05, -0.04); hair.scale.set(1, 0.82, 1); head.add(hair);
  const dark = mat('#1A1714');
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), dark);
    eye.position.set(sx * 0.07, 0.02, 0.175); head.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), mat('#D98A6B'));
    cheek.position.set(sx * 0.115, -0.045, 0.145); cheek.scale.z = 0.4; head.add(cheek);
  }
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.035, 16), mat('#A63A2A'));
  brim.position.y = 0.13; brim.castShadow = true; head.add(brim);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 12), mat('#A63A2A', true));
  hat.position.y = 0.32; hat.rotation.z = 0.08; hat.castShadow = true; head.add(hat);

  // Backpack: ochre pack, brick flap, cream bedroll, straps.
  const pack = new THREE.Group();
  pack.position.set(0, 0.62, -0.27); body.add(pack);
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.18), mat('#C98A1B', true));
  packBody.castShadow = true; pack.add(packBody);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.2), mat('#A63A2A', true));
  flap.position.y = 0.16; pack.add(flap);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.36, 10), mat('#EFE6D4'));
  bedroll.rotation.z = Math.PI / 2; bedroll.position.y = 0.3; pack.add(bedroll);
  const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.18, 0.05), mat('#A63A2A'));
  pocket.position.set(0, -0.08, -0.11); pack.add(pocket);
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.03), mat('#6B4A2E'));
    strap.position.set(sx * 0.13, 0.02, 0.24); strap.rotation.x = 0.15; body.add(strap);
    strap.position.y = 0.62;
  }

  // Scarf: a wrap at the neck plus three trailing segments that
  // wave behind, offset to one side of the pack so it reads clean.
  const scarfMat = mat('#A63A2A', true);
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.055, 8, 14), scarfMat);
  wrap.rotation.x = Math.PI / 2; wrap.position.y = 0.86; body.add(wrap);
  const scarfSegs = [];
  let parent = body, px = 0.1, py = 0.84, pz = -0.14;
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Group();
    seg.position.set(px, py, pz);
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.035, 0.2), scarfMat);
    cloth.position.z = -0.1; cloth.castShadow = true; seg.add(cloth);
    parent.add(seg); scarfSegs.push(seg);
    parent = seg; px = 0; py = 0; pz = -0.2;
  }

  const limbs = {};
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? -1 : 1;
    // Jointed arm: shoulder, elbow, cream cuff, hand.
    const arm = new THREE.Group();
    arm.position.set(sx * 0.26, 0.78, 0); body.add(arm);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.19, 8), mat('#3E6B7E'));
    sleeve.position.y = -0.095; sleeve.castShadow = true; arm.add(sleeve);
    const elbow = new THREE.Group();
    elbow.position.y = -0.19; arm.add(elbow);
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.16, 8), mat('#3E6B7E'));
    forearm.position.y = -0.08; forearm.castShadow = true; elbow.add(forearm);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 8), mat('#EFE6D4'));
    cuff.position.y = -0.155; elbow.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 8), mat('#E8C39A'));
    hand.position.y = -0.21; elbow.add(hand);
    // Jointed leg: hip, knee, boot.
    const leg = new THREE.Group();
    leg.position.set(sx * 0.11, 0.34, 0); body.add(leg);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.17, 8), mat('#3A3630'));
    thigh.position.y = -0.085; leg.add(thigh);
    const knee = new THREE.Group();
    knee.position.y = -0.17; leg.add(knee);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.15, 8), mat('#3A3630'));
    shin.position.y = -0.075; knee.add(shin);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.2), mat('#4A3421'));
    boot.position.set(0, -0.16, 0.04); boot.castShadow = true; knee.add(boot);
    limbs[side] = { arm, elbow, leg, knee };
  }

  return { root, body, head, scarfSegs, limbs, phase: 0, squash: 0, sit: 0 };
}

const clamp01 = t => t < 0 ? 0 : t > 1 ? 1 : t;

// Pose from mover state. dt seconds, t total time.
export function poseCharacter(c, m, dt, t) {
  c.root.position.set(m.x, m.y, m.z);
  c.root.rotation.y = m.heading;

  const speedFrac = clamp01(m.speed / 4.2);
  c.phase += dt * (4 + m.speed * 1.9);
  const swing = Math.sin(c.phase) * 0.75 * speedFrac;
  const air = m.grounded ? 0 : 1;

  // Sit down after standing still a while, stand back up to walk.
  const sitTarget = (m.idleTime > 9 && m.grounded) ? 1 : 0;
  c.sit += (sitTarget - c.sit) * (1 - Math.exp(-3.5 * dt));

  // Landing squash, springing back.
  if (m.landed) c.squash = m.landed;
  c.squash *= Math.exp(-9 * dt);
  const sq = 1 - c.squash * 0.28;
  c.body.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));

  const bob = Math.abs(Math.sin(c.phase)) * 0.05 * speedFrac;
  const breathe = Math.sin(t * 1.7) * 0.008 * (1 - speedFrac);
  c.body.position.y = bob + breathe - c.sit * 0.3;
  c.body.rotation.x = speedFrac * 0.09 + c.sit * 0.06 + air * -0.08;

  c.limbs.L.arm.rotation.x = swing + air * -2.4 + c.sit * 0.5;
  c.limbs.R.arm.rotation.x = -swing + air * -2.4 + c.sit * 0.5;
  c.limbs.L.arm.rotation.z = 0.12 + air * 0.5;
  c.limbs.R.arm.rotation.z = -0.12 - air * 0.5;
  c.limbs.L.leg.rotation.x = -swing * 0.9 + air * 0.5 - c.sit * 1.35;
  c.limbs.R.leg.rotation.x = swing * 0.9 + air * -0.35 - c.sit * 1.35;
  // Elbows and knees bend with the stride, fold when sitting.
  const bendL = Math.max(0, Math.sin(c.phase - 0.7)) * speedFrac;
  const bendR = Math.max(0, Math.sin(c.phase + Math.PI - 0.7)) * speedFrac;
  c.limbs.L.elbow.rotation.x = -0.25 - bendR * 0.7 - air * 0.4 - c.sit * 0.3;
  c.limbs.R.elbow.rotation.x = -0.25 - bendL * 0.7 - air * 0.4 - c.sit * 0.3;
  c.limbs.L.knee.rotation.x = bendL * 0.9 + air * 0.6 + c.sit * 1.3;
  c.limbs.R.knee.rotation.x = bendR * 0.9 + air * 0.25 + c.sit * 1.3;

  // Head: look where you walk, wander when idle.
  const wander = Math.sin(t * 0.45) * 0.55 + Math.sin(t * 0.13 + 2) * 0.3;
  const headYaw = wander * (1 - speedFrac) * (1 - c.sit * 0.4);
  c.head.rotation.y += (headYaw - c.head.rotation.y) * (1 - Math.exp(-4 * dt));
  c.head.rotation.x = speedFrac * 0.05 + c.sit * 0.12;

  // Scarf trails with speed and a travelling wave.
  for (let i = 0; i < c.scarfSegs.length; i++) {
    const seg = c.scarfSegs[i];
    seg.rotation.x = -0.25 - speedFrac * 0.55 + Math.sin(t * 6 - i * 1.1) * (0.08 + speedFrac * 0.16);
    seg.rotation.y = Math.sin(t * 3.4 - i * 0.9) * 0.18;
  }
}
