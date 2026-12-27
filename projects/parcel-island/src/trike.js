// trike.js: the delivery trike and rider. Front parcel tray,
// pedalling legs, jointed arms with hands on the grips, brick
// hat, backpack and a scarf that streams with speed and stays
// attached. Built facing -z; main.js sets rotation.y to
// -heading to match driving.js.
import * as THREE from 'three';
import { COL } from './config.js';
import { S } from './state.js';
import { RIDER, pedalAt, solveLeg, springStep } from './movement.js';

export const trikeDyn = {
  group: null, body: null, wheels: [], frontWheel: null,
  pedalL: null, pedalR: null, legL: null, legR: null,
  kneeL: null, kneeR: null, torso: null, head: null, hat: null,
  scarfSegs: [], parcel: null, trayParcels: [],
  armL: null, armR: null, elbowL: null, elbowR: null
};

const MAT = {};
function mat(name, colour, opts = {}) {
  if (!MAT[name]) {
    MAT[name] = new THREE.MeshStandardMaterial(
      { color: colour, roughness: 0.9, ...opts });
  }
  return MAT[name];
}
function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function box(w, h, d, material, x, y, z) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}
function tube(x1, y1, z1, x2, y2, z2, r, material) {
  const a = new THREE.Vector3(x1, y1, z1);
  const b = new THREE.Vector3(x2, y2, z2);
  const len = a.distanceTo(b);
  const m = mesh(new THREE.CylinderGeometry(r, r, len, 8), material);
  m.position.copy(a).lerp(b, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0),
    b.sub(a).normalize());
  return m;
}

function wheel(r) {
  const g = new THREE.Group();
  const tyre = mesh(new THREE.TorusGeometry(r, 0.075, 10, 24),
    mat('tyre', '#26221E'));
  g.add(tyre);
  for (let i = 0; i < 3; i++) {
    const spoke = box(0.045, r * 1.85, 0.045, mat('spoke', '#B8B0A0'));
    spoke.rotation.z = i * Math.PI / 3;
    g.add(spoke);
  }
  g.add(mesh(new THREE.SphereGeometry(0.09, 10, 8),
    mat('ochre', COL.ochre)));
  g.rotation.y = Math.PI / 2;
  const spin = new THREE.Group();
  spin.add(g);
  return spin;
}

export function buildTrike() {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  trikeDyn.group = group;
  trikeDyn.body = body;
  const frame = mat('frame', COL.brick);
  const wood = mat('wood', COL.wood);

  // Wheels: one front under the tray, two rear.
  const front = wheel(0.42);
  front.position.set(0, 0.42, -1.35);
  body.add(front);
  trikeDyn.frontWheel = front;
  trikeDyn.wheels.push(front);
  for (const sx of [-1, 1]) {
    const rear = wheel(0.5);
    rear.position.set(sx * 0.78, 0.5, 0.85);
    body.add(rear);
    trikeDyn.wheels.push(rear);
    // Mudguard arc over each rear wheel.
    const guard = mesh(new THREE.TorusGeometry(0.58, 0.06, 8, 14, Math.PI),
      frame, sx * 0.78, 0.52, 0.85);
    guard.rotation.y = Math.PI / 2;
    body.add(guard);
  }
  // Frame tubes.
  body.add(tube(0, 0.45, -1.3, 0, 0.95, -0.55, 0.055, frame));
  body.add(tube(0, 0.95, -0.55, 0, 0.62, 0.35, 0.055, frame));
  body.add(tube(0, 0.62, 0.35, 0, 1.12, 0.72, 0.055, frame));
  body.add(tube(-0.78, 0.5, 0.85, 0.78, 0.5, 0.85, 0.05, frame));
  body.add(tube(0, 0.62, 0.35, -0.78, 0.5, 0.85, 0.045, frame));
  body.add(tube(0, 0.62, 0.35, 0.78, 0.5, 0.85, 0.045, frame));
  // Steering column and handlebar with grips.
  body.add(tube(0, 0.95, -0.55, 0, 1.42, -0.42, 0.05, frame));
  const bar = tube(-0.52, 1.46, -0.4, 0.52, 1.46, -0.4, 0.04,
    mat('spoke', '#B8B0A0'));
  body.add(bar);
  for (const sx of [-1, 1]) {
    body.add(tube(sx * 0.4, 1.46, -0.4, sx * 0.56, 1.46, -0.34, 0.055,
      mat('grip', '#4A3421')));
  }
  // Bell on the bar.
  body.add(mesh(new THREE.SphereGeometry(0.09, 10, 8),
    mat('bellMetal', '#C9A84C', { metalness: 0.5, roughness: 0.4 }),
    0.24, 1.54, -0.4));
  // Front parcel tray with rails.
  const tray = new THREE.Group();
  tray.position.set(0, 0.78, -1.42);
  tray.add(box(1.5, 0.1, 1.15, wood, 0, 0, 0));
  for (const sx of [-1, 1]) {
    tray.add(box(0.08, 0.42, 1.15, wood, sx * 0.72, 0.24, 0));
  }
  tray.add(box(1.5, 0.42, 0.08, wood, 0, 0.24, -0.55));
  tray.add(box(1.5, 0.3, 0.08, wood, 0, 0.18, 0.55));
  body.add(tray);
  // The carried parcel, shown while carrying. Bounces in main.
  const parcel = new THREE.Group();
  parcel.add(box(0.85, 0.62, 0.85, mat('parcel', '#C9A876'), 0, 0.31, 0));
  parcel.add(box(0.88, 0.09, 0.18, mat('tape', COL.brick), 0, 0.64, 0));
  parcel.position.set(0, 0.84, -1.42);
  parcel.visible = false;
  body.add(parcel);
  trikeDyn.parcel = parcel;
  // Saddle and pedals.
  body.add(box(0.52, 0.13, 0.55, mat('saddle', '#4A3421'), 0, 1.10, 0.68));
  for (const sx of [-1, 1]) {
    const pedal = new THREE.Group();
    pedal.position.set(sx * 0.3, RIDER.crankY, RIDER.crankZ);
    pedal.add(box(0.3, 0.06, 0.34, mat('ink', COL.ink), sx * 0.08, 0, 0));
    body.add(pedal);
    if (sx < 0) trikeDyn.pedalL = pedal; else trikeDyn.pedalR = pedal;
  }
  // Rear crate.
  body.add(box(0.95, 0.55, 0.7, mat('crate', '#A87E52'), 0, 0.95, 1.28));

  buildRider(body);
  S.scene.add(group);
  return group;
}

function buildRider(body) {
  const skin = mat('skin', '#E8C39A');
  const coat = mat('coat', COL.coat);
  const torso = new THREE.Group();
  torso.position.set(0, 1.18, 0.68);
  torso.rotation.x = 0.30; // lean to the bars
  body.add(torso);
  trikeDyn.torso = torso;
  const profile = [
    [0.02, -0.1], [0.25, -0.09], [0.27, 0.0], [0.22, 0.14],
    [0.21, 0.3], [0.23, 0.42], [0.19, 0.52], [0.12, 0.58]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const coatMesh = mesh(new THREE.LatheGeometry(profile, 18), coat);
  coatMesh.scale.z = 0.88;
  torso.add(coatMesh);
  torso.add(box(0.045, 0.4, 0.02, mat('coatDark', '#33586A'), 0, 0.3, -0.2));
  // Backpack with bedroll and straps.
  const pack = new THREE.Group();
  pack.position.set(0, 0.32, 0.3);
  pack.add(box(0.46, 0.58, 0.3, mat('pack', '#C98A1B'), 0, 0, 0));
  pack.add(box(0.48, 0.2, 0.32, mat('packFlap', '#A63A2A'), 0, 0.24, 0));
  const roll = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.52, 10),
    mat('cream', COL.cream), 0, 0.42, 0);
  roll.rotation.z = Math.PI / 2;
  pack.add(roll);
  torso.add(pack);
  for (const sx of [-1, 1]) {
    const strap = box(0.09, 0.5, 0.03, mat('strap', '#6B4A2E'),
      sx * 0.14, 0.34, -0.2);
    strap.rotation.x = 0.1;
    torso.add(strap);
  }
  // Head: face, hair, tilted brimmed brick hat.
  const head = new THREE.Group();
  head.position.set(0, 0.78, -0.04);
  torso.add(head);
  trikeDyn.head = head;
  head.add(mesh(new THREE.SphereGeometry(0.27, 18, 14), skin));
  for (const sx of [-1, 1]) {
    head.add(mesh(new THREE.SphereGeometry(0.035, 8, 8),
      mat('ink', COL.ink), sx * 0.1, 0.03, -0.25));
    const cheek = mesh(new THREE.SphereGeometry(0.055, 8, 8),
      mat('cheek', '#E0A080'), sx * 0.16, -0.07, -0.21);
    cheek.scale.z = 0.5;
    head.add(cheek);
    head.add(mesh(new THREE.SphereGeometry(0.07, 8, 8),
      mat('hair', '#5E4630'), sx * 0.24, 0.1, 0.02));
  }
  const smile = mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 12, Math.PI),
    mat('ink', COL.ink), 0, -0.08, -0.25);
  smile.rotation.z = Math.PI;
  head.add(smile);
  const hat = new THREE.Group();
  hat.position.set(0, 0.2, 0);
  hat.rotation.z = 0.1;
  hat.add(mesh(new THREE.CylinderGeometry(0.4, 0.42, 0.06, 18),
    mat('hat', COL.brick)));
  hat.add(mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.3, 18),
    mat('hat', COL.brick), 0, 0.16, 0));
  hat.add(mesh(new THREE.CylinderGeometry(0.29, 0.3, 0.09, 18),
    mat('ochre', COL.ochre), 0, 0.05, 0));
  head.add(hat);
  trikeDyn.hat = hat;
  // Scarf: wrap plus trailing segments, updated in main.
  const wrap = mesh(new THREE.TorusGeometry(0.19, 0.085, 8, 16),
    mat('scarf', '#C96F4A'), 0, 0.56, -0.02);
  wrap.rotation.x = Math.PI / 2 - 0.3;
  torso.add(wrap);
  let parent = torso, py = 0.56, pz = 0.16;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.set(0.1, py, pz);
    const cloth = box(0.2 - i * 0.02, 0.05, 0.34,
      mat('scarf', '#C96F4A'), 0, 0, 0.17);
    seg.add(cloth);
    parent.add(seg);
    trikeDyn.scarfSegs.push(seg);
    parent = seg; py = 0; pz = 0.34;
  }
  // Arms: shoulder, elbow, cuff, mitten hand on the grip.
  // Grip world spot is about (+-0.48, 1.46, -0.37) in body
  // space; torso sits at (0, 1.24, 0.72) leaning forward, so
  // arms reach down-forward from the shoulders.
  for (const sx of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.26, 0.48, -0.02);
    shoulder.rotation.x = -0.95;
    shoulder.rotation.z = sx * 0.38;
    shoulder.add(mesh(new THREE.CapsuleGeometry(0.085, 0.3, 3, 10),
      coat, 0, -0.2, 0));
    const elbow = new THREE.Group();
    elbow.position.y = -0.42;
    elbow.rotation.x = -0.35;
    elbow.add(mesh(new THREE.CapsuleGeometry(0.07, 0.28, 3, 10),
      coat, 0, -0.18, 0));
    elbow.add(mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.12, 10),
      mat('cream', COL.cream), 0, -0.36, 0));
    const hand = mesh(new THREE.SphereGeometry(0.1, 10, 8), skin,
      0, -0.46, 0);
    hand.scale.set(1, 0.8, 1.15);
    elbow.add(hand);
    shoulder.add(elbow);
    torso.add(shoulder);
    if (sx < 0) { trikeDyn.armL = shoulder; trikeDyn.elbowL = elbow; }
    else { trikeDyn.armR = shoulder; trikeDyn.elbowR = elbow; }
  }
  // Legs: hip, knee, boot. Pedalling rotates hips in main.
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.16, RIDER.hipY, RIDER.hipZ);
    hip.add(mesh(new THREE.CapsuleGeometry(0.09, 0.3, 3, 10),
      mat('trousers', '#4A4238'), 0, -0.22, 0));
    const knee = new THREE.Group();
    knee.position.y = -0.46;
    knee.add(mesh(new THREE.CapsuleGeometry(0.075, 0.28, 3, 10),
      mat('trousers', '#4A4238'), 0, -0.2, 0));
    const boot = box(0.15, 0.11, 0.34, mat('boot', '#4A3421'),
      0, -0.44, -0.06);
    knee.add(boot);
    hip.add(knee);
    body.add(hip);
    if (sx < 0) { trikeDyn.legL = hip; trikeDyn.kneeL = knee; }
    else { trikeDyn.legR = hip; trikeDyn.kneeR = knee; }
  }
}

// Animate wheels, pedals, legs, scarf and parcel bounce from
// the driving state. Legs are solved with two-bone IK so the
// boots stay planted on the pedals. Cadence follows speed:
// phase advances with distance travelled, and eases to a stop
// with the trike instead of snapping to a pose.
let pedalPhase = 0;
const scarfState = [0, 1, 2, 3].map(() => ({ x: -0.25, v: 0 }));
const leanState = { x: 0, v: 0 };
const pitchState = { x: 0, v: 0 };
export function updateTrike(dt, t, trike, carrying) {
  const speed = trike.speed;
  pedalPhase += speed * dt * 0.55;
  for (const w of trikeDyn.wheels) {
    w.rotation.x -= speed * dt / 0.46;
  }
  trikeDyn.frontWheel.rotation.y = trike.steer * 0.42;
  const pedal = Math.min(1, Math.abs(speed) / 6);
  // Feet on pedals, knees solved. At rest the legs settle on
  // wherever the cranks stopped, still planted.
  for (const side of [-1, 1]) {
    const spot = pedalAt(pedalPhase, side);
    const leg = solveLeg(spot);
    const hip = side < 0 ? trikeDyn.legL : trikeDyn.legR;
    const knee = side < 0 ? trikeDyn.kneeL : trikeDyn.kneeR;
    const pedalMesh = side < 0 ? trikeDyn.pedalL : trikeDyn.pedalR;
    hip.rotation.x = leg.hipRot;
    knee.rotation.x = leg.kneeRot;
    pedalMesh.position.y = spot.y;
    pedalMesh.position.z = spot.z;
  }
  // Torso: lean into turns, pitch with acceleration and
  // braking, bob with the pedals. All spring-eased.
  const leanWant = -trike.steer * 0.22 *
    Math.min(1, Math.abs(speed) / 10);
  springStep(leanState, leanWant, 7, dt);
  const pitchWant = Math.max(-0.16, Math.min(0.16,
    (trike.accel || 0) * 0.014));
  springStep(pitchState, pitchWant, 6, dt);
  trikeDyn.torso.rotation.x = 0.30 + pitchState.x +
    Math.min(0.1, Math.abs(speed) * 0.004) +
    Math.sin(pedalPhase * 2) * 0.02 * pedal;
  trikeDyn.torso.rotation.z = leanState.x;
  trikeDyn.hat.rotation.x = -Math.min(0.3, Math.abs(speed) * 0.012) +
    Math.sin(t * 7) * 0.02 * pedal;
  // Head looks into the turn.
  trikeDyn.head.rotation.y = trike.steer * 0.38;
  trikeDyn.head.rotation.z = leanState.x * 0.4;
  // Arms follow the bars as they turn: the outside arm
  // straightens a touch, the inside arm bends.
  for (const side of [-1, 1]) {
    const arm = side < 0 ? trikeDyn.armL : trikeDyn.armR;
    const elbow = side < 0 ? trikeDyn.elbowL : trikeDyn.elbowR;
    arm.rotation.z = side * 0.38 - trike.steer * 0.12;
    arm.rotation.x = -0.95 + trike.steer * side * 0.1;
    elbow.rotation.x = -0.35 - trike.steer * side * 0.14;
  }
  // Scarf: a spring chain streaming in the apparent wind.
  // Each segment chases its target angle through a spring, so
  // it lags, overshoots a little and never detaches.
  const stream = Math.min(1, Math.abs(speed) / 16);
  trikeDyn.scarfSegs.forEach((seg, i) => {
    const want = -0.25 - stream * 0.85 +
      Math.sin(t * 9 - i * 1.3) * (0.08 + stream * 0.22);
    springStep(scarfState[i], want, 9 - i * 1.2, dt);
    seg.rotation.x = scarfState[i].x;
    seg.rotation.y = Math.sin(t * 6.2 - i * 1.1) * 0.18 * stream -
      trike.steer * 0.2 * stream;
  });
  trikeDyn.parcel.visible = carrying;
  if (carrying) {
    trikeDyn.parcel.position.y = 0.84 +
      Math.abs(Math.sin(t * 11)) * 0.05 * pedal;
    trikeDyn.parcel.rotation.z = Math.sin(t * 9) * 0.05 * pedal;
  }
}
