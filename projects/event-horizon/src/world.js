// world.js: everything three.js. The hole, disc, stars, planets, trails,
// the character on his rock, flashes. Reads the sim, never changes it.

import * as THREE from 'three';
import { COL, TYPES, DISC_INNER, DISC_OUTER, CHARACTER_POS, CHARACTER_SCALE } from './config.js';
import { FOV_DEG } from './framing.js';
import { stretchAt } from './physics.js';
import { horizonOf } from './sim.js';

const DISC_VERT = `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DISC_FRAG = `
precision highp float;
varying vec2 vPos;
uniform float uTime;
uniform float uFlare;
uniform float uInner;
uniform float uOuter;

// Flat bands, picked by step, not blended. The first version mixed
// cream into ochre into brick with fine grain on top and read as
// blurry orange soup with moire banding on a phone. Discrete bands
// in muted colours read as a drawn disc instead.
vec3 bandColour(float t) {
  vec3 c = vec3(0.361, 0.204, 0.157);        // dark brick, outer edge
  c = mix(c, vec3(0.549, 0.267, 0.200), step(t, 0.78));
  c = mix(c, vec3(0.690, 0.478, 0.180), step(t, 0.58));  // muted ochre
  c = mix(c, vec3(0.788, 0.659, 0.416), step(t, 0.38));  // sand
  c = mix(c, vec3(0.910, 0.859, 0.761), step(t, 0.18));  // cream, inner
  return c;
}

void main() {
  float r = length(vPos);
  float ang = atan(vPos.y, vPos.x);
  float t = (r - uInner) / (uOuter - uInner);
  if (t < 0.0 || t > 1.0) discard;
  // Eight radial bands. Material winds in, faster near the middle,
  // so the streak phase shears with radius. Streaks are coarse
  // segments with a flat brightness each, wide enough that a phone
  // screen does not turn them into moire.
  float band = floor(t * 8.0) / 8.0;
  float streakPhase = ang * 3.0 + uTime * (1.5 / max(r, 0.6)) + band * 9.0;
  float seg = floor(streakPhase * 4.0);
  float hash = fract(sin(seg * 12.9898 + band * 78.233) * 43758.5453);
  float streak = 0.9 + hash * 0.16;
  vec3 col = bandColour(band + 0.0625) * streak;
  // The side turning toward us is a little brighter. Kept subtle:
  // the strong version was half the soup.
  float doppler = 0.9 + 0.18 * (0.5 + 0.5 * cos(ang));
  col *= doppler * (1.0 + uFlare * 0.55);
  float alpha = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.9, 1.0, t));
  gl_FragColor = vec4(col, alpha * 0.97);
}`;

const STAR_VERT = `
attribute float aSize;
uniform float uPixelRatio;
attribute vec3 aColour;
varying vec3 vColour;
void main() {
  vColour = aColour;
  vec3 pos = position;
  // Cheap lensing: stars whose light passes near the hole (the origin)
  // get pushed away from it on screen, so the field bends round the rim.
  vec3 toStar = normalize(pos - cameraPosition);
  vec3 toHole = normalize(-cameraPosition);
  float cosAng = dot(toStar, toHole);
  float bend = smoothstep(0.995, 0.9995, cosAng) * 6.0;
  vec3 perp = toStar - toHole * cosAng;
  float pl = length(perp);
  if (pl > 0.0001) pos += (perp / pl) * bend;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_PointSize = aSize * uPixelRatio;
  gl_Position = projectionMatrix * mv;
}`;

const STAR_FRAG = `
precision highp float;
varying vec3 vColour;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  gl_FragColor = vec4(vColour, 1.0);
}`;

function makeStars() {
  const count = 1700;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const palette = [new THREE.Color(COL.paper), new THREE.Color(COL.sand),
    new THREE.Color(COL.ochre), new THREE.Color('#9FB6C4')];
  // Seeded, so the sky is the same every visit.
  let seed = 481516;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u), r = 150;
    pos.set([r * s * Math.cos(a), r * u, r * s * Math.sin(a)], i * 3);
    const c = palette[Math.floor(rand() * palette.length)].clone();
    c.multiplyScalar(0.7 + rand() * 0.5);
    col.set([c.r, c.g, c.b], i * 3);
    size[i] = rand() < 0.08 ? 3.2 : (rand() < 0.4 ? 2.2 : 1.5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColour', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT, fragmentShader: STAR_FRAG,
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
    depthWrite: false, transparent: false
  });
  return new THREE.Points(geo, mat);
}

function discMaterial(inner, outer) {
  return new THREE.ShaderMaterial({
    vertexShader: DISC_VERT, fragmentShader: DISC_FRAG,
    uniforms: {
      uTime: { value: 0 }, uFlare: { value: 0 },
      uInner: { value: inner }, uOuter: { value: outer }
    },
    transparent: true, side: THREE.DoubleSide, depthWrite: false
  });
}

function buildPlanetMesh(typeKey) {
  const type = TYPES[typeKey];
  const group = new THREE.Group();
  const spin = new THREE.Group();
  group.add(spin);
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.MeshStandardMaterial({ color: type.colour, roughness: 0.95, flatShading: true })
  );
  spin.add(body);
  const accent = new THREE.MeshStandardMaterial({ color: type.accent, roughness: 1, flatShading: true });
  if (typeKey === 'ringed') {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 2.15, 40),
      new THREE.MeshBasicMaterial({ color: COL.sand, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    ring.rotation.x = Math.PI / 2.6;
    spin.add(ring);
    const stripe = new THREE.Mesh(
      new THREE.RingGeometry(1.78, 1.9, 40),
      new THREE.MeshBasicMaterial({ color: COL.brick, side: THREE.DoubleSide })
    );
    stripe.rotation.x = Math.PI / 2.6;
    spin.add(stripe);
  } else {
    // Patches and craters: small flattened spheres stuck on the surface.
    const patches = typeKey === 'ocean' ? 5 : 4;
    for (let i = 0; i < patches; i++) {
      const a = i * 2.4 + 0.7, b = Math.sin(i * 3.1) * 0.9;
      const patch = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), accent);
      patch.position.set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
      patch.position.multiplyScalar(0.92);
      patch.scale.set(1, 1, 0.45);
      patch.lookAt(patch.position.clone().multiplyScalar(2));
      spin.add(patch);
    }
  }
  group.userData.spin = spin;
  return group;
}

// The character on a rock at the edge, holding on, scarf streaming
// toward the hole. Same little figure as Small Planet and Endless Hills.
function buildCharacter() {
  const g = new THREE.Group();
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, flatShading: true });

  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), mat('#5A5148'));
  rock.scale.set(1.25, 0.75, 1);
  rock.position.y = -0.7;
  g.add(rock);
  const rock2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), mat('#6B6156'));
  rock2.position.set(1.3, -1.1, 0.4);
  g.add(rock2);

  const figure = new THREE.Group();
  figure.position.y = 0.35;
  g.add(figure);

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.26, 0.55, 8), mat('#3A3F4A'));
  legs.position.y = 0.28;
  figure.add(legs);
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.75, 10), mat(COL.teal));
  coat.position.y = 0.9;
  figure.add(coat);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.3), mat(COL.ochre));
  pack.position.set(0, 0.95, -0.42);
  figure.add(pack);
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.52, 8), mat(COL.paper));
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.32, -0.42);
  figure.add(bedroll);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), mat('#D9A066'));
  head.position.y = 1.58;
  figure.add(head);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.07, 14), mat(COL.brick));
  brim.position.y = 1.78;
  figure.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.33, 0.34, 12), mat(COL.brick));
  crown.position.y = 1.96;
  figure.add(crown);

  // One arm waves, the other holds the rock.
  const waveArm = new THREE.Group();
  waveArm.position.set(0.36, 1.18, 0);
  const waveMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.62, 7), mat(COL.teal));
  waveMesh.position.y = 0.3;
  waveArm.add(waveMesh);
  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), mat('#D9A066'));
  hand.position.y = 0.64;
  waveArm.add(hand);
  waveArm.rotation.z = -2.4;
  figure.add(waveArm);
  const holdArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.66, 7), mat(COL.teal));
  holdArm.position.set(-0.42, 0.85, 0.1);
  holdArm.rotation.z = 0.7;
  figure.add(holdArm);

  // Scarf: three segments streaming toward the hole (+z in local space,
  // the group is rotated to point that way).
  const scarf = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.42), mat(COL.brick));
    seg.position.set(0, 1.42, 0.35 + i * 0.4);
    figure.add(seg);
    scarf.push(seg);
  }
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.11, 8, 14), mat(COL.brick));
  wrap.rotation.x = Math.PI / 2;
  wrap.position.y = 1.4;
  figure.add(wrap);

  g.userData = { waveArm, scarf, figure };
  return g;
}

export function createWorld(canvas, onResize = () => {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(COL.sky);
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.1, 500);

  scene.add(new THREE.AmbientLight(0x8FA3BF, 0.85));
  const sun = new THREE.DirectionalLight(0xF3EFE6, 1.6);
  sun.position.set(30, 18, 24);
  scene.add(sun);
  const discLight = new THREE.PointLight(0xC98A1B, 260, 90, 1.9);
  scene.add(discLight);

  scene.add(makeStars());

  // The hole itself: a black sphere with a faint warm rim.
  const hole = new THREE.Mesh(
    new THREE.SphereGeometry(1, 40, 28),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main(){ vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `precision highp float; varying vec3 vN; varying vec3 vV;
        void main(){ float rim = pow(1.0 - abs(dot(vN, vV)), 3.0);
          gl_FragColor = vec4(vec3(0.45,0.26,0.08) * rim, 1.0); }`
    })
  );
  scene.add(hole);

  // Billboard group: photon ring and the lensed disc arcs always face
  // the camera, the way the real images look from any side.
  const billboard = new THREE.Group();
  scene.add(billboard);
  const photonRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.013, 8, 90),
    new THREE.MeshBasicMaterial({ color: COL.paper })
  );
  billboard.add(photonRing);
  const arcMat = discMaterial(0, 1);
  arcMat.uniforms.uInner.value = 1.12;
  arcMat.uniforms.uOuter.value = 1.42;
  const arcTop = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.42, 48, 1, 0.25, Math.PI - 0.5), arcMat);
  const arcBottom = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.42, 48, 1, Math.PI + 0.25, Math.PI - 0.5), arcMat);
  billboard.add(arcTop, arcBottom);

  // The disc proper, tilted like a plate seen from slightly above.
  const discMat = discMaterial(DISC_INNER, DISC_OUTER);
  const disc = new THREE.Mesh(new THREE.RingGeometry(DISC_INNER, DISC_OUTER, 96, 1), discMat);
  disc.rotation.x = -Math.PI / 2 + 0.32;
  scene.add(disc);

  const character = buildCharacter();
  character.scale.setScalar(CHARACTER_SCALE);
  character.position.set(CHARACTER_POS.x, CHARACTER_POS.y, CHARACTER_POS.z);
  character.lookAt(0, -2, 0);
  character.rotateY(-0.65); // three-quarter view, scarf still streams holeward
  scene.add(character);

  // Aim line and ghost planet.
  const aimLine = new THREE.Line(
    new THREE.BufferGeometry(),
    new THREE.LineDashedMaterial({ color: COL.paper, dashSize: 0.7, gapSize: 0.5, transparent: true, opacity: 0.85 })
  );
  aimLine.visible = false;
  aimLine.frustumCulled = false;
  scene.add(aimLine);
  const ghost = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({ color: COL.paper, transparent: true, opacity: 0.35, wireframe: true })
  );
  ghost.visible = false;
  scene.add(ghost);

  const planetViews = new Map();
  const flashes = [];

  function ensureView(planet) {
    let view = planetViews.get(planet.id);
    if (view) return view;
    const mesh = buildPlanetMesh(planet.type);
    scene.add(mesh);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(220 * 3), 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(220 * 3), 3));
    const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.9
    }));
    trail.frustumCulled = false;
    scene.add(trail);
    view = { mesh, trail, points: [], trailTimer: 0 };
    planetViews.set(planet.id, view);
    return view;
  }

  function syncPlanets(sim, dt) {
    const alive = new Set();
    const horizon = horizonOf(sim);
    for (const p of sim.planets) {
      alive.add(p.id);
      const view = ensureView(p);
      const r = Math.hypot(p.pos.x, p.pos.y, p.pos.z);
      view.mesh.position.set(p.pos.x, p.pos.y, p.pos.z);
      view.mesh.lookAt(0, 0, 0);
      const stretch = stretchAt(r, horizon);
      const thin = 1 / Math.sqrt(stretch);
      view.mesh.scale.set(p.radius * thin, p.radius * thin, p.radius * stretch);
      view.mesh.userData.spin.rotation.y = p.spin;

      view.trailTimer -= dt;
      if (view.trailTimer <= 0) {
        view.trailTimer = 0.06;
        view.points.push([p.pos.x, p.pos.y, p.pos.z]);
        if (view.points.length > 220) view.points.shift();
        const posAttr = view.trail.geometry.getAttribute('position');
        const colAttr = view.trail.geometry.getAttribute('color');
        const base = new THREE.Color(TYPES[p.type].colour);
        const bg = new THREE.Color(COL.sky);
        view.points.forEach((pt, i) => {
          posAttr.setXYZ(i, pt[0], pt[1], pt[2]);
          const f = view.points.length > 1 ? i / (view.points.length - 1) : 1;
          const c = bg.clone().lerp(base, f * f);
          colAttr.setXYZ(i, c.r, c.g, c.b);
        });
        view.trail.geometry.setDrawRange(0, view.points.length);
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }
    }
    for (const [id, view] of planetViews) {
      if (!alive.has(id)) {
        scene.remove(view.mesh, view.trail);
        planetViews.delete(id);
      }
    }
  }

  function flash(at, colour = COL.ochre) {
    const count = 46;
    const pos = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      pos.set([at.x, at.y, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1);
      const s = 2.5 + Math.random() * 5;
      vel.push([s * Math.sin(b) * Math.cos(a), s * Math.cos(b), s * Math.sin(b) * Math.sin(a)]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: colour, size: 0.32, transparent: true, opacity: 1, depthWrite: false
    }));
    points.frustumCulled = false;
    scene.add(points);
    flashes.push({ points, vel, life: 0 });
  }

  let elapsed = 0;
  function update(sim, dt) {
    elapsed += dt;
    const horizon = horizonOf(sim);
    hole.scale.setScalar(horizon);
    billboard.scale.setScalar(horizon);
    billboard.quaternion.copy(camera.quaternion);
    disc.scale.setScalar(0.85 + 0.3 * Math.sqrt(sim.massFactor));
    discMat.uniforms.uTime.value = elapsed;
    discMat.uniforms.uFlare.value = sim.flare;
    arcMat.uniforms.uTime.value = elapsed * 0.7;
    arcMat.uniforms.uFlare.value = sim.flare;
    discLight.intensity = 260 + sim.flare * 900;

    const { waveArm, scarf, figure } = character.userData;
    waveArm.rotation.z = -2.4 + Math.sin(elapsed * 5.2) * 0.38;
    figure.position.y = 0.35 + Math.sin(elapsed * 1.7) * 0.04;
    scarf.forEach((seg, i) => {
      seg.position.y = 1.42 + Math.sin(elapsed * 6 - i * 1.2) * 0.07 * (i + 1);
      seg.rotation.x = Math.sin(elapsed * 6 - i * 1.2) * 0.16;
    });
    character.position.y = CHARACTER_POS.y + Math.sin(elapsed * 0.55) * 0.3;

    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.life += dt;
      const attr = f.points.geometry.getAttribute('position');
      for (let j = 0; j < f.vel.length; j++) {
        attr.setXYZ(j,
          attr.getX(j) + f.vel[j][0] * dt,
          attr.getY(j) + f.vel[j][1] * dt,
          attr.getZ(j) + f.vel[j][2] * dt);
      }
      attr.needsUpdate = true;
      f.points.material.opacity = Math.max(0, 1 - f.life / 1.1);
      if (f.life > 1.1) { scene.remove(f.points); flashes.splice(i, 1); }
    }
  }

  function setAim(points, pos, typeKey) {
    aimLine.geometry.dispose();
    aimLine.geometry = new THREE.BufferGeometry().setFromPoints(
      points.map((p) => new THREE.Vector3(p.x, p.y, p.z)));
    aimLine.computeLineDistances();
    aimLine.visible = true;
    ghost.position.set(pos.x, pos.y, pos.z);
    ghost.scale.setScalar(TYPES[typeKey].radius);
    ghost.visible = true;
  }
  function clearAim() { aimLine.visible = false; ghost.visible = false; }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    onResize(w / h);
  }
  window.addEventListener('resize', resize);
  resize();

  return { renderer, scene, camera, update, syncPlanets, setAim, clearAim, flash, resize };
}
