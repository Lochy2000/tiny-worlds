// traveller3d.js: the one traveller, built the same in every
// 3D piece. Extracted 28 Dec 2026 from the Small Planet stage 2
// redesign (26 Dec 2026), geometry and pose values unchanged.
// Pieces own placement and movement; this file owns the model,
// the blended poses and applying pose angles to the joints.
// Palette and proportions live in character-spec.js.
import { COLOURS } from './character-spec.js';

// Materials are cached per build so two travellers in one scene
// do not share state they should not.
function makeHelpers(THREE, shadows) {
  const cache = {};
  const mat = (name, colour, opts = {}) => {
    if (!cache[name]) {
      cache[name] = new THREE.MeshStandardMaterial(
        { color: colour, roughness: 1, ...opts });
    }
    return cache[name];
  };
  const mesh = (geo, material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = shadows;
    m.receiveShadow = shadows;
    return m;
  };
  return { mat, mesh };
}

export function buildTraveller(THREE, options = {}) {
  const { mat, mesh } = makeHelpers(THREE, options.shadows !== false);
  const g = new THREE.Group();
  const body = new THREE.Group();
  const coatMat = mat('coat', COLOURS.coat);
  const skinMat = mat('skin', COLOURS.skin);
  const darkMat = mat('dark', COLOURS.ink);
  const brownMat = mat('brown', COLOURS.brown);
  const brickMat = mat('brick', COLOURS.brick);
  const ochreMat = mat('ochre', COLOURS.ochre);
  const creamMat = mat('cream', COLOURS.cream);

  /* ----- legs: hip, knee, shin, toed boot ----- */
  function makeLeg(sx) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.11, 0.46, 0);
    const thigh = mesh(new THREE.CapsuleGeometry(0.075, 0.13, 3, 10),
      mat('trousers', COLOURS.trousers), 0, -0.11, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.21;
    const shin = mesh(new THREE.CapsuleGeometry(0.062, 0.12, 3, 10),
      mat('trousers', COLOURS.trousers), 0, -0.1, 0);
    const boot = new THREE.Group();
    boot.position.y = -0.2;
    const bootBody = mesh(new THREE.CapsuleGeometry(0.062, 0.1, 3, 10),
      mat('boot', COLOURS.hairBoots), 0, -0.015, 0.035);
    bootBody.rotation.x = Math.PI / 2;
    bootBody.scale.set(1, 1, 0.78);
    const toe = mesh(new THREE.SphereGeometry(0.062, 10, 8),
      mat('boot', COLOURS.hairBoots), 0, -0.025, 0.13);
    toe.scale.set(1, 0.72, 1);
    const sole = mesh(new THREE.BoxGeometry(0.125, 0.03, 0.24),
      darkMat, 0, -0.055, 0.045);
    boot.add(bootBody, toe, sole);
    knee.add(shin, boot);
    hip.add(thigh, knee);
    body.add(hip);
    return { hip, knee };
  }
  const legL = makeLeg(-1), legR = makeLeg(1);
  const joints = { legL: legL.hip, kneeL: legL.knee,
    legR: legR.hip, kneeR: legR.knee, eyes: [], scarfSegs: [] };

  /* ----- torso: tapered lathed coat ----- */
  const torso = new THREE.Group();
  torso.position.y = 0.45;
  body.add(torso);
  joints.torso = torso;
  // Lathe profile, hem to neck. Radius against height, so the
  // coat flares at the hem, pinches at the waist and rounds
  // over the shoulders instead of reading as a cylinder.
  const profile = [
    [0.02, -0.13], [0.24, -0.12], [0.27, -0.06], [0.235, 0.04],
    [0.205, 0.13], [0.215, 0.24], [0.235, 0.32], [0.2, 0.4],
    [0.13, 0.45], [0.085, 0.47]
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const coat = mesh(new THREE.LatheGeometry(profile, 20), coatMat);
  coat.scale.z = 0.88;
  torso.add(coat);
  // Placket down the front, with buttons.
  const placket = mesh(new THREE.BoxGeometry(0.045, 0.42, 0.02),
    mat('coatDark', COLOURS.coatDark), 0, 0.16, 0.2);
  placket.rotation.x = 0.06;
  torso.add(placket);
  for (let i = 0; i < 3; i++) {
    torso.add(mesh(new THREE.SphereGeometry(0.018, 8, 8),
      ochreMat, 0, 0.3 - i * 0.13, 0.215 - i * 0.008));
  }
  // Belt and buckle.
  const belt = mesh(new THREE.TorusGeometry(0.21, 0.033, 8, 22),
    brownMat, 0, 0.11, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.88, 1);
  torso.add(belt);
  torso.add(mesh(new THREE.BoxGeometry(0.07, 0.05, 0.025),
    ochreMat, 0, 0.11, 0.2));
  // Coat pockets at the hips, angled.
  for (const sx of [-1, 1]) {
    const pocket = mesh(new THREE.CapsuleGeometry(0.055, 0.07, 3, 8),
      mat('coatDark', COLOURS.coatDark), sx * 0.17, -0.02, 0.15);
    pocket.rotation.z = sx * 0.25;
    pocket.scale.z = 0.45;
    torso.add(pocket);
  }

  /* ----- backpack: soft pack, straps, bedroll, canteen ----- */
  const pack = new THREE.Group();
  pack.position.set(0, 0.18, -0.26);
  const packBody = mesh(new THREE.SphereGeometry(0.24, 16, 12), ochreMat);
  packBody.scale.set(0.78, 1.02, 0.5);
  const flap = mesh(new THREE.SphereGeometry(0.2, 14, 10), brickMat,
    0, 0.15, -0.03);
  flap.scale.set(0.85, 0.55, 0.55);
  const packPocket = mesh(new THREE.CapsuleGeometry(0.085, 0.09, 3, 10),
    brickMat, 0, -0.08, -0.12);
  packPocket.scale.z = 0.45;
  pack.add(packBody, flap, packPocket);
  // Buckles where the flap straps meet the pocket.
  for (const sx of [-0.09, 0.09]) {
    pack.add(mesh(new THREE.BoxGeometry(0.045, 0.16, 0.02),
      brownMat, sx, 0.02, -0.135));
    pack.add(mesh(new THREE.BoxGeometry(0.055, 0.04, 0.025),
      creamMat, sx, -0.04, -0.14));
  }
  // Bedroll on top, spiral ends: three shrinking rings a side.
  const bedroll = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.38, 12),
    creamMat, 0, 0.3, 0);
  bedroll.rotation.z = Math.PI / 2;
  pack.add(bedroll);
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const ring = mesh(
        new THREE.TorusGeometry(0.062 - i * 0.02, 0.011, 6, 14),
        mat('bedrollShade', COLOURS.bedrollShade), sx * 0.192, 0.3, 0);
      ring.rotation.y = Math.PI / 2;
      pack.add(ring);
    }
    const tie = mesh(new THREE.TorusGeometry(0.088, 0.014, 6, 14),
      brownMat, sx * 0.12, 0.3, 0);
    tie.rotation.y = Math.PI / 2;
    pack.add(tie);
  }
  // Canteen hanging on the side.
  const canteen = new THREE.Group();
  canteen.position.set(0.21, -0.1, -0.02);
  const flask = mesh(new THREE.CapsuleGeometry(0.055, 0.07, 3, 10),
    mat('canteen', COLOURS.canteen));
  flask.scale.z = 0.65;
  const cap = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 8),
    brownMat, 0, 0.1, 0);
  canteen.add(flask, cap);
  pack.add(canteen);
  torso.add(pack);
  joints.pack = pack;
  // Shoulder straps over the coat front, joined by a chest strap.
  for (const sx of [-1, 1]) {
    const strap = mesh(new THREE.BoxGeometry(0.065, 0.36, 0.025),
      brownMat, sx * 0.13, 0.22, 0.185);
    strap.rotation.x = 0.1;
    strap.rotation.z = -sx * 0.06;
    torso.add(strap);
  }
  const chest = mesh(new THREE.BoxGeometry(0.27, 0.04, 0.025),
    brownMat, 0, 0.27, 0.21);
  torso.add(chest);
  torso.add(mesh(new THREE.BoxGeometry(0.055, 0.05, 0.03),
    ochreMat, 0, 0.27, 0.22));

  /* ----- arms: shoulder, elbow, cuff, mitten hand ----- */
  function makeArm(sx) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sx * 0.245, 0.35, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.066, 0.13, 3, 10),
      coatMat, 0, -0.11, 0);
    const elbow = new THREE.Group();
    elbow.position.y = -0.22;
    const forearm = mesh(new THREE.CapsuleGeometry(0.056, 0.11, 3, 10),
      coatMat, 0, -0.1, 0);
    const cuff = mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.055, 10),
      creamMat, 0, -0.185, 0);
    const hand = mesh(new THREE.SphereGeometry(0.062, 10, 8),
      skinMat, 0, -0.26, 0.01);
    hand.scale.set(0.9, 1.12, 0.95);
    const thumb = mesh(new THREE.CapsuleGeometry(0.02, 0.035, 3, 8),
      skinMat, -sx * 0.05, -0.24, 0.045);
    thumb.rotation.z = sx * 0.7;
    elbow.add(forearm, cuff, hand, thumb);
    shoulder.add(upper, elbow);
    torso.add(shoulder);
    return { shoulder, elbow };
  }
  const armL = makeArm(-1), armR = makeArm(1);
  joints.armL = armL.shoulder; joints.elbowL = armL.elbow;
  joints.armR = armR.shoulder; joints.elbowR = armR.elbow;

  /* ----- head, face, hair, hat ----- */
  const neck = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 10),
    skinMat, 0, 0.44, 0);
  torso.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.58;
  torso.add(head);
  joints.head = head;
  const skull = mesh(new THREE.SphereGeometry(0.22, 20, 16), skinMat);
  skull.scale.set(0.96, 1.02, 0.98);
  head.add(skull);
  const hair = mesh(new THREE.SphereGeometry(0.228, 18, 14),
    mat('hair', COLOURS.hairBoots), 0, 0.045, -0.045);
  hair.scale.set(0.98, 0.9, 0.98);
  head.add(hair);
  // Fringe tuft under the brim.
  const fringe = mesh(new THREE.SphereGeometry(0.1, 10, 8),
    mat('hair', COLOURS.hairBoots), 0.05, 0.13, 0.15);
  fringe.scale.set(1.5, 0.45, 0.7);
  head.add(fringe);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.045, 8, 8),
      skinMat, sx * 0.21, -0.02, 0);
    ear.scale.set(0.5, 1, 0.8);
    head.add(ear);
    const eye = mesh(new THREE.SphereGeometry(0.026, 10, 8),
      darkMat, sx * 0.078, 0.015, 0.2);
    eye.scale.set(0.85, 1.25, 0.55);
    head.add(eye);
    joints.eyes.push(eye);
    const brow = mesh(new THREE.BoxGeometry(0.07, 0.016, 0.016),
      mat('hair', COLOURS.hairBoots), sx * 0.08, 0.085, 0.205);
    brow.rotation.z = -sx * 0.18;
    head.add(brow);
    const cheek = mesh(new THREE.SphereGeometry(0.042, 10, 8),
      mat('cheek', COLOURS.cheek), sx * 0.13, -0.06, 0.165);
    cheek.scale.set(1, 0.8, 0.4);
    head.add(cheek);
  }
  const nose = mesh(new THREE.SphereGeometry(0.028, 8, 8),
    mat('nose', COLOURS.nose), 0, -0.035, 0.215);
  head.add(nose);
  const smile = mesh(new THREE.TorusGeometry(0.058, 0.013, 6, 14, Math.PI),
    darkMat, 0, -0.075, 0.2);
  smile.rotation.z = Math.PI;
  head.add(smile);
  // Brimmed hat, tilted, ochre band. Lags behind jumps.
  const hat = new THREE.Group();
  hat.position.set(0, 0.14, -0.01);
  hat.rotation.z = 0.09;
  hat.rotation.x = -0.06;
  const brim = mesh(new THREE.CylinderGeometry(0.31, 0.325, 0.035, 20),
    brickMat);
  brim.scale.z = 0.92;
  const crown = mesh(new THREE.CylinderGeometry(0.155, 0.2, 0.2, 16),
    brickMat, 0, 0.11, 0);
  const crownTop = mesh(new THREE.SphereGeometry(0.155, 16, 10),
    brickMat, 0, 0.21, 0);
  crownTop.scale.y = 0.45;
  const band = mesh(new THREE.CylinderGeometry(0.205, 0.212, 0.055, 16),
    ochreMat, 0, 0.035, 0);
  hat.add(brim, crown, crownTop, band);
  head.add(hat);
  joints.hat = hat;

  /* ----- scarf: wrap, knot, trailing tail ----- */
  const wrap = mesh(new THREE.TorusGeometry(0.145, 0.055, 10, 18),
    brickMat, 0, 0.42, 0);
  wrap.rotation.x = Math.PI / 2 - 0.12;
  torso.add(wrap);
  const knot = mesh(new THREE.SphereGeometry(0.06, 10, 8),
    brickMat, 0.13, 0.38, 0.11);
  knot.scale.set(1, 0.85, 0.9);
  torso.add(knot);
  // Tail chained behind the neck, offset to the side so it
  // streams clear of the backpack instead of clipping it.
  
  let parent = torso, px = 0.16, py = 0.42, pz = -0.1;
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Group();
    seg.position.set(px, py, pz);
    const cloth = mesh(
      new THREE.CapsuleGeometry(0.045 - i * 0.005, 0.1, 3, 8),
      brickMat, 0, -0.01, -0.075);
    cloth.rotation.x = Math.PI / 2;
    cloth.scale.set(1.25, 1, 0.42);
    seg.add(cloth);
    parent.add(seg);
    joints.scarfSegs.push(seg);
    parent = seg; px = 0.012; py = -0.015; pz = -0.145;
  }

  g.add(body);
  if (options.scale) g.scale.setScalar(options.scale);
  return {
    group: g, root: g, body, ...joints,
    pose: { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 },
    phase: 0, squash: 0, hatLag: 0
  };
}


/* ---------- poses ---------- */

export function poseTargets({ moving, sailing, sitting, grounded }) {
  if (sailing) return { walk: 0, idle: 0, sit: 0, sail: 1, jump: 0 };
  if (!grounded) return { walk: 0, idle: 0, sit: 0, sail: 0, jump: 1 };
  if (sitting) return { walk: 0, idle: 0, sit: 1, sail: 0, jump: 0 };
  if (moving) return { walk: 1, idle: 0, sit: 0, sail: 0, jump: 0 };
  return { walk: 0, idle: 1, sit: 0, sail: 0, jump: 0 };
}

export function blendPose(pose, target, dt) {
  const k = 1 - Math.exp(-dt * 7);
  for (const key of Object.keys(pose)) {
    pose[key] += (target[key] - pose[key]) * k;
  }
  return pose;
}

// Blink: eyes shut for a blink every few seconds.
export function blinkScale(tSeconds) {
  const cycle = tSeconds % 3.4;
  if (cycle > 0.14) return 1;
  return Math.max(0.08, Math.abs(cycle - 0.07) / 0.07);
}

// Joint angles for one pose. Sign convention: local +Z is
// forward, so positive rotation.x swings a limb backward.
// Knees bend positive, elbows bend negative (forearm forward).
const ANGLE_KEYS = [
  'legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR',
  'elbowL', 'elbowR', 'flareL', 'flareR', 'bob', 'drop',
  'lean', 'twist', 'headYaw', 'headPitch', 'breathe'
];
function blankAngles() {
  const a = {};
  for (const key of ANGLE_KEYS) a[key] = 0;
  a.flareL = -0.13; a.flareR = 0.13;
  a.elbowL = -0.28; a.elbowR = -0.28;
  return a;
}

export function poseAngles(name, phase, tSeconds) {
  const a = blankAngles();
  if (name === 'walk') {
    const s = Math.sin(phase), c = Math.cos(phase);
    a.legL = s * 0.72; a.legR = -s * 0.72;
    // Knee bends most while that leg swings through.
    a.kneeL = 0.18 + Math.max(0, -c) * 0.85;
    a.kneeR = 0.18 + Math.max(0, c) * 0.85;
    a.armL = -s * 0.62; a.armR = s * 0.62;
    a.elbowL = -0.45 - Math.max(0, s) * 0.4;
    a.elbowR = -0.45 - Math.max(0, -s) * 0.4;
    a.bob = Math.abs(Math.sin(phase)) * 0.055;
    a.lean = 0.09;
    a.twist = s * 0.09;
    a.headYaw = -s * 0.07;
    a.flareL = -0.18; a.flareR = 0.18;
  } else if (name === 'idle') {
    const sway = Math.sin(tSeconds * 1.25);
    a.armL = sway * 0.055; a.armR = -sway * 0.055;
    a.breathe = Math.sin(tSeconds * 1.7) * 0.5 + 0.5;
    a.headYaw = Math.sin(tSeconds * 0.55) * 0.55;
    a.headPitch = Math.sin(tSeconds * 0.4 + 1) * 0.07;
    a.twist = Math.sin(tSeconds * 0.55) * 0.05;
  } else if (name === 'sit') {
    a.legL = -1.32; a.legR = -1.32;
    a.kneeL = 1.22; a.kneeR = 1.22;
    a.armL = 0.32; a.armR = 0.32;
    a.elbowL = -0.18; a.elbowR = -0.18;
    a.flareL = -0.3; a.flareR = 0.3;
    a.drop = 0.3;
    a.lean = -0.04;
    a.headPitch = 0.1;
    a.breathe = Math.sin(tSeconds * 1.4) * 0.5 + 0.5;
  } else if (name === 'sail') {
    a.legL = -1.22; a.legR = -1.22;
    a.kneeL = 1.05; a.kneeR = 1.05;
    // Left hand forward on the gunwale, right hand back
    // on the tiller.
    a.armL = -0.52; a.elbowL = -0.35; a.flareL = -0.34;
    a.armR = 0.88; a.elbowR = -0.22; a.flareR = 0.3;
    a.drop = 0.34;
    a.lean = 0.06;
    a.headYaw = Math.sin(tSeconds * 0.45) * 0.3;
    a.breathe = Math.sin(tSeconds * 1.5) * 0.5 + 0.5;
  } else if (name === 'jump') {
    a.legL = -0.58; a.legR = 0.46;
    a.kneeL = 0.78; a.kneeR = 0.95;
    a.armL = -0.65; a.armR = -0.45;
    a.elbowL = -0.5; a.elbowR = -0.65;
    a.flareL = -0.88; a.flareR = 0.88;
    a.lean = 0.12;
    a.headPitch = -0.16;
  }
  return a;
}

export function blendedAngles(pose, phase, tSeconds) {
  const out = blankAngles();
  for (const key of ANGLE_KEYS) out[key] = 0;
  for (const name of Object.keys(pose)) {
    if (pose[name] <= 0.0001) continue;
    const a = poseAngles(name, phase, tSeconds);
    for (const key of ANGLE_KEYS) out[key] += a[key] * pose[name];
  }
  return out;
}


// Apply blended angles to the joints. Same maths Small Planet
// used in placeCharacter: squash and stretch, breathing torso,
// blink, hat lag behind vertical motion, scarf wave clear of
// the pack. state: { dt, t, phase, jumpV, turn, speedWave }.
export function applyTravellerPose(trav, a, state) {
  const { dt, t, phase } = state;
  trav.squash = Math.max(0, trav.squash - dt * 5);
  const sq = 1 - trav.squash * 0.22;
  const stretch = 1 + trav.pose.jump * 0.05;
  trav.body.position.y = a.bob - a.drop;
  trav.body.scale.set(
    Math.min(1.12, 1 / Math.sqrt(sq)), sq * stretch, 1 / Math.sqrt(sq));
  trav.body.rotation.x = a.lean;
  trav.body.rotation.y = a.twist;
  trav.body.rotation.z = state.turn || 0;
  trav.torso.position.y = 0.45 + a.breathe * 0.012;
  trav.torso.scale.setScalar(1 + a.breathe * 0.012);
  trav.legL.rotation.x = a.legL;
  trav.legR.rotation.x = a.legR;
  trav.kneeL.rotation.x = a.kneeL;
  trav.kneeR.rotation.x = a.kneeR;
  trav.armL.rotation.x = a.armL;
  trav.armR.rotation.x = a.armR;
  trav.armL.rotation.z = a.flareL;
  trav.armR.rotation.z = a.flareR;
  trav.elbowL.rotation.x = a.elbowL;
  trav.elbowR.rotation.x = a.elbowR;
  trav.head.rotation.y = a.headYaw;
  trav.head.rotation.x = a.headPitch;
  const blink = blinkScale(t);
  for (const eye of trav.eyes) eye.scale.y = 1.25 * blink;
  const lagTarget = Math.max(-0.3, Math.min(0.3, -(state.jumpV || 0) * 0.055))
    + trav.pose.walk * Math.sin(phase * 2) * 0.03;
  trav.hatLag += (lagTarget - trav.hatLag) * (1 - Math.exp(-dt * 9));
  trav.hat.rotation.x = -0.06 + trav.hatLag;
  const speedWave = state.speedWave ?? (trav.pose.walk + trav.pose.sail * 0.8);
  trav.scarfSegs.forEach((seg, i) => {
    seg.rotation.x = -0.1 - speedWave * 0.3
      + Math.sin(t * 5.2 + i * 1.15) * (0.06 + speedWave * 0.07);
    seg.rotation.y = Math.sin(t * 4.1 + i * 0.9) * 0.1;
  });
}
