// trike.js: the delivery trike and rider. Front parcel tray,
// pedalling legs, jointed arms with hands on the grips. The
// rider is the shared traveller from shared/traveller3d.js,
// the same canonical Small Planet build as every other piece:
// brick brimmed hat with ochre band, brick scarf clear of the
// ochre backpack, cream bedroll, blinking face. This file
// only adapts that model to the saddle: seated lean, arms to
// the grips, legs solved onto the pedals, scarf spring in
// the apparent wind. Built facing -z; main.js sets
// rotation.y to -heading to match driving.js.
import * as THREE from 'three';
import { COL } from './config.js';
import { S } from './state.js';
import { RIDER, pedalAt, solveLeg, springStep } from './movement.js';
import { buildTraveller, blinkScale }
  from '../../../shared/traveller3d.js';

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

// Rider scale: the canonical traveller scaled whole to the
// trike. At 1.2 the head, hat brim, coat and backpack match
// the size the trike was tuned around. The one thing that
// cannot stay canonical is limb length: the shared figure is
// a small traveller with short legs, and the pedals and grips
// sit where the old rider's longer limbs reached. So the
// adapter below stretches only the limb segments (thigh and
// shin to the exact RIDER lengths the IK solver assumes,
// upper arm and forearm to reach the grips) and leaves every
// identity part - hat, band, scarf, face, coat details, pack,
// bedroll, canteen, boots - at the shared builder's values.
const RIDER_SCALE = 1.2;
// Seated pose, traveller-local angles (local +z is forward,
// so a negative rotation.x reaches a limb forward). The torso
// leans to the bars; the bars are high and a long way ahead
// of the saddle, so the arms reach forward near level with a
// slight elbow bend, hands on the grips.
const LEAN_BASE = 0.42;
const ARM_X = -1.82, ELBOW_X = -0.16, ARM_FLARE = 0.24;
const HEAD_PITCH = -0.38;

function buildRider(body) {
  const trav = buildTraveller(THREE, { scale: RIDER_SCALE });
  // The traveller faces local +z; the trike faces -z.
  trav.group.rotation.y = Math.PI;
  // Hips land exactly where solveLeg expects them: hip height
  // RIDER.hipY over the saddle, hip z RIDER.hipZ. Canonical
  // hips sit 0.46 above the group origin.
  trav.group.position.set(0,
    RIDER.hipY - 0.46 * RIDER_SCALE, RIDER.hipZ);
  body.add(trav.group);
  trikeDyn.traveller = trav;
  trikeDyn.torso = trav.torso;
  trikeDyn.head = trav.head;
  trikeDyn.hat = trav.hat;
  trikeDyn.scarfSegs = trav.scarfSegs;
  // The y-flip swaps sides: traveller left is trike right.
  trikeDyn.armL = trav.armR; trikeDyn.elbowL = trav.elbowR;
  trikeDyn.armR = trav.armL; trikeDyn.elbowR = trav.elbowL;
  trikeDyn.legL = trav.legR; trikeDyn.kneeL = trav.kneeR;
  trikeDyn.legR = trav.legL; trikeDyn.kneeR = trav.kneeL;

  // Legs: hips out to the pedal line, segment lengths set to
  // the RIDER thigh and shin so the IK boots stay planted.
  // Child order is the builder's: hip [thigh, knee], knee
  // [shin, boot]. Only the trouser capsules stretch.
  for (const [hip, knee] of [[trav.legL, trav.kneeL],
      [trav.legR, trav.kneeR]]) {
    hip.position.x = Math.sign(hip.position.x) * 0.16 / RIDER_SCALE;
    const thigh = hip.children[0];
    thigh.scale.y = 1.5;
    thigh.position.y = -0.19;
    knee.position.y = -RIDER.thigh / RIDER_SCALE;
    const shin = knee.children[0];
    shin.scale.y = 1.55;
    shin.position.y = -0.18;
    const boot = knee.children[1];
    boot.position.y = -RIDER.shin / RIDER_SCALE;
  }
  // Arms: longer segments so the mitten hands land on the
  // grips. Shoulder children [upper, elbow], elbow children
  // [forearm, cuff, hand, thumb]. Sleeves stretch; cuff,
  // hand and thumb keep their canonical size and move out.
  for (const [shoulder, elbow] of [[trav.armL, trav.elbowL],
      [trav.armR, trav.elbowR]]) {
    const upper = shoulder.children[0];
    upper.scale.y = 1.55;
    upper.position.y = -0.185;
    elbow.position.y = -0.37;
    const [forearm, cuff, hand, thumb] = elbow.children;
    forearm.scale.y = 1.75;
    forearm.position.y = -0.185;
    cuff.position.y = -0.315;
    hand.position.y = -0.36;
    thumb.position.y = -0.34;
  }
  // Rest pose, so the first frame is already seated. The
  // frame loop re-poses from the driving state every frame.
  poseRiderArms(trav, 0);
  trav.torso.rotation.x = LEAN_BASE;
  trav.head.rotation.x = HEAD_PITCH;
}

function poseRiderArms(trav, steer) {
  // sx is the traveller-local side; the trike side is -sx.
  // Steering straightens the outside arm a touch and bends
  // the inside one, as the bars would.
  for (const [shoulder, elbow, sx] of
      [[trav.armL, trav.elbowL, -1], [trav.armR, trav.elbowR, 1]]) {
    shoulder.rotation.x = ARM_X + steer * -sx * 0.1;
    shoulder.rotation.z = sx * ARM_FLARE + steer * 0.12;
    elbow.rotation.x = ELBOW_X - steer * -sx * 0.14;
  }
}

// Animate wheels, pedals, legs, scarf and parcel bounce from
// the driving state. Legs are solved with two-bone IK so the
// boots stay planted on the pedals. Cadence follows speed:
// phase advances with distance travelled, and eases to a stop
// with the trike instead of snapping to a pose.
let pedalPhase = 0;
const scarfState = [0, 1, 2, 3].map(() => ({ x: -0.1, v: 0 }));
const leanState = { x: 0, v: 0 };
const pitchState = { x: 0, v: 0 };
const hatState = { x: 0, v: 0 };
export function updateTrike(dt, t, trike, carrying) {
  const speed = trike.speed;
  const trav = trikeDyn.traveller;
  pedalPhase += speed * dt * 0.55;
  for (const w of trikeDyn.wheels) {
    w.rotation.x -= speed * dt / 0.46;
  }
  trikeDyn.frontWheel.rotation.y = trike.steer * 0.42;
  const pedal = Math.min(1, Math.abs(speed) / 6);
  // Feet on pedals, knees solved. At rest the legs settle on
  // wherever the cranks stopped, still planted. solveLeg
  // speaks trike space (positive rotation.x tips a downward
  // limb to the front, -z); the traveller faces local +z
  // inside a y-flipped group, so the joint angles negate.
  for (const side of [-1, 1]) {
    const spot = pedalAt(pedalPhase, side);
    const leg = solveLeg(spot);
    const hip = side < 0 ? trikeDyn.legL : trikeDyn.legR;
    const knee = side < 0 ? trikeDyn.kneeL : trikeDyn.kneeR;
    const pedalMesh = side < 0 ? trikeDyn.pedalL : trikeDyn.pedalR;
    hip.rotation.x = -leg.hipRot;
    knee.rotation.x = -leg.kneeRot;
    pedalMesh.position.y = spot.y;
    pedalMesh.position.z = spot.z;
  }
  // Torso: lean to the bars, lean into turns, pitch with
  // acceleration and braking, bob with the pedals, breathe.
  // All spring-eased. Local rotation.x leans the torso
  // forward, so acceleration (pitchState positive) takes
  // lean off and braking adds it; local rotation.z is the
  // mirror of the trike-space turn lean.
  const leanWant = -trike.steer * 0.22 *
    Math.min(1, Math.abs(speed) / 10);
  springStep(leanState, leanWant, 7, dt);
  const pitchWant = Math.max(-0.16, Math.min(0.16,
    (trike.accel || 0) * 0.014));
  springStep(pitchState, pitchWant, 6, dt);
  trav.torso.rotation.x = LEAN_BASE - pitchState.x +
    Math.min(0.1, Math.abs(speed) * 0.004) +
    Math.sin(pedalPhase * 2) * 0.02 * pedal;
  trav.torso.rotation.z = -leanState.x;
  const breathe = Math.sin(t * 1.7) * 0.5 + 0.5;
  trav.torso.position.y = 0.45 + breathe * 0.012 * (1 - pedal * 0.5);
  // Hat lags in the wind, spring-eased, on top of its
  // canonical tilt. Blink on the canonical clock.
  springStep(hatState, Math.min(0.3, Math.abs(speed) * 0.012), 9, dt);
  trav.hat.rotation.x = -0.06 - hatState.x +
    Math.sin(t * 7) * 0.02 * pedal;
  const blink = blinkScale(t);
  for (const eye of trav.eyes) eye.scale.y = 1.25 * blink;
  // Head looks into the turn, pitched up against the lean
  // so the face reads from the front.
  trav.head.rotation.x = HEAD_PITCH;
  trav.head.rotation.y = trike.steer * 0.38;
  trav.head.rotation.z = -leanState.x * 0.4;
  poseRiderArms(trav, trike.steer);
  // Scarf: a spring chain streaming in the apparent wind.
  // Each segment chases its target angle through a spring, so
  // it lags, overshoots a little and never detaches. The tail
  // is offset to the side in the builder, so it streams clear
  // of the backpack. The first segment also cancels the
  // torso lean, so at rest the tail hangs behind the pack
  // and at speed it lifts and streams.
  const stream = Math.min(1, Math.abs(speed) / 16);
  trav.scarfSegs.forEach((seg, i) => {
    const want = (i === 0 ? -LEAN_BASE - 0.1 : -0.1) +
      stream * (i === 0 ? 0.5 : 0.16) +
      Math.sin(t * 9 - i * 1.3) * (0.04 + stream * 0.1);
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
