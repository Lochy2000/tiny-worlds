// world.js: everything three.js. The hole, disc, stars, planets, trails,
// the character on his rock, flashes. Reads the sim, never changes it.

import * as THREE from 'three';
import { COL, TYPES, DISC_INNER, DISC_OUTER, CHARACTER_POS, CHARACTER_SCALE } from './config.js';
import { FOV_DEG } from './framing.js';
import { stretchAt } from './physics.js';
import { horizonOf } from './sim.js';

// The hole, disc and lensed arcs are one camera-facing billboard
// shader, not separate meshes. The mesh version read as two rings
// with a dark gap where they should merge: a flat disc, two arc
// segments and particles never connect at the sides. In one field
// they do. The far side of the disc bends over the top of the shadow
// and under the bottom, fading into the disc plane at both sides,
// the way the reference images look. Streaks flow tangentially,
// inner disc faster than outer, like brushed metal. The disc
// ellipse thins edge-on and rounds out as the camera orbits up,
// driven by uTilt, the cosine between disc axis and view direction.
const HOLE_VERT = `
varying vec2 vPos;
void main() {
  vPos = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const HOLE_FRAG = `
precision highp float;
varying vec2 vPos;
uniform float uTime;
uniform float uFlare;
uniform float uHorizon;   // shadow radius in billboard units
uniform float uInner;
uniform float uOuter;
uniform float uTilt;      // 0 edge-on, 1 looking down the axis
uniform float uFront;     // -1 camera above disc, +1 below
uniform float uGlowOnly;  // 1 for the depth-free glow pass

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
// Value noise, periodic in x so streaks wrap round the disc with
// no seam where the angle jumps.
float noiseP(vec2 p, float period) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash2(vec2(mod(i.x, period), i.y));
  float b = hash2(vec2(mod(i.x + 1.0, period), i.y));
  float c = hash2(vec2(mod(i.x, period), i.y + 1.0));
  float d = hash2(vec2(mod(i.x + 1.0, period), i.y + 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Tangential streaks: cells stretched round the disc, sheared by
// radius because the inner material laps the outer.
float streaks(float ang, float r, float speed) {
  float u = ang / 6.28318 * 28.0 - uTime * speed * 28.0 / 6.28318;
  float v = r * 2.6;
  float n = 0.55 * noiseP(vec2(u, v), 28.0)
          + 0.30 * noiseP(vec2(u * 2.0, v * 2.3), 56.0)
          + 0.15 * noiseP(vec2(u * 4.0, v * 4.6), 112.0);
  return n;
}
vec3 ramp(float t) {
  vec3 c = vec3(0.953, 0.918, 0.851);                    // cream
  c = mix(c, vec3(0.851, 0.765, 0.639), smoothstep(0.05, 0.35, t));  // sand
  c = mix(c, vec3(0.788, 0.541, 0.106), smoothstep(0.32, 0.62, t));  // ochre
  c = mix(c, vec3(0.651, 0.227, 0.165), smoothstep(0.60, 0.88, t));  // brick
  c = mix(c, vec3(0.290, 0.165, 0.125), smoothstep(0.85, 1.0, t));
  return c;
}

void main() {
  vec2 p = vPos;
  float rho = length(p);
  float phi = atan(p.y, p.x);

  // Warm glow round the shadow. Separate pass with no depth write,
  // so faint glow never hides a planet or trail behind it.
  float glow = exp(-rho / (uHorizon * 2.4)) * 0.38 * (1.0 + uFlare * 0.8);
  if (uGlowOnly > 0.5) {
    gl_FragColor = vec4(vec3(0.85, 0.58, 0.24) * glow, glow);
    return;
  }

  // Disc in ellipse coordinates. Dividing y by the tilt un-squashes
  // the ellipse back to a circle, so radius and angle are disc-local.
  float tilt = clamp(uTilt, 0.07, 1.0);
  vec2 q = vec2(p.x, p.y / tilt);
  float r = length(q);
  float ang = atan(q.y, q.x);
  float t = (r - uInner) / (uOuter - uInner);

  float discA = 0.0;
  vec3 discCol = vec3(0.0);
  if (t > -0.05 && t < 1.05) {
    float omega = 1.9 / pow(max(r, 1.2), 1.5);
    float n = streaks(ang, r, omega);
    float bright = pow(1.0 - clamp(t, 0.0, 1.0), 1.35) * 1.25 + 0.12;
    // Side turning toward us is brighter.
    float doppler = 0.78 + 0.5 * clamp(-q.x / max(r, 0.001) * 0.5 + 0.5, 0.0, 1.0);
    discCol = ramp(clamp(t, 0.0, 1.0)) * bright * (0.62 + 0.62 * n) * doppler;
    discCol *= 0.96 + 0.04 * sin(r * 26.0);   // fine brushed bands
    discA = smoothstep(uInner - 0.12, uInner + 0.3, r)
          * (1.0 - smoothstep(uOuter * 0.66, uOuter, r));
    // Wispy outer edge: alpha follows the streaks as it fades.
    discA *= clamp(0.3 + 0.9 * n - clamp(t, 0.0, 1.0) * 0.55, 0.0, 1.0);
    discA *= 1.0 + uFlare * 0.35;
  }

  // Lensed far side: a band hugging the shadow, strongest over the
  // top and under the bottom, fading into the disc plane at the
  // sides. That fade is the join. No gap bands.
  //
  // Two details keep it from distorting at mid elevations, which
  // the preview got wrong: its disc collapsed into an eye shape
  // with pointed sides. First, the arc is measured in ellipse
  // coordinates like the disc, circular edge-on and squashing
  // toward the disc ellipse as the camera rises, so its contours
  // stay smooth ellipses. Second, the side weight has a floor.
  // A weight that reaches zero at the sides makes the arc contour
  // pinch into pointed lobes where it meets the disc.
  float arcSquash = mix(1.0, tilt, smoothstep(0.15, 0.85, uTilt));
  float arcR = length(vec2(p.x, p.y / arcSquash));
  float arcProfile = exp(-max(arcR - uHorizon, 0.0) / (uHorizon * 0.40));
  float arcWeight = 0.35 + 0.65 * pow(abs(sin(phi)), 1.2);
  float brightSide = step(0.0, -p.y * uFront);
  float arcSide = mix(0.55, 1.0, brightSide);
  // Arc fades as elevation rises toward top-down, grows edge-on.
  float arcTilt = pow(clamp(1.05 - uTilt, 0.0, 1.0), 1.3);
  float arcN = streaks(phi, arcR * 1.35, 0.55);
  float arcA = arcProfile * arcWeight * arcSide * arcTilt
             * (0.55 + 0.6 * arcN) * (1.0 + uFlare * 0.5);
  arcA *= 1.0 - smoothstep(uHorizon * 1.55, uHorizon * 2.3, arcR);
  vec3 arcCol = ramp(clamp((arcR - uHorizon) / (uHorizon * 1.5), 0.0, 1.0))
              * (0.75 + 0.65 * arcN) * arcSide;

  // Shadow. The near side of the disc crosses in front of its lower
  // part, so that band is allowed over the black.
  float shadow = 1.0 - smoothstep(uHorizon - 0.035, uHorizon + 0.035, rho);
  float frontBand = step(0.0, p.y * uFront)
                  * step(-uHorizon * 0.78, p.y * uFront);
  float discVisible = discA * max(1.0 - shadow, frontBand * shadow);
  float arcVisible = arcA * (1.0 - shadow);

  // Hairline photon ring.
  float ring = exp(-pow((rho - uHorizon * 1.045) / (uHorizon * 0.022), 2.0));

  vec3 col = vec3(0.0);
  float alpha = shadow;
  col = mix(col, arcCol, arcVisible);
  alpha = max(alpha, arcVisible);
  col = mix(col, discCol, clamp(discVisible, 0.0, 1.0));
  alpha = max(alpha, discVisible);
  col += vec3(0.953, 0.918, 0.851) * ring * 0.85;
  alpha = max(alpha, ring * 0.9);

  if (alpha < 0.03) discard;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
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

function holeMaterial(glowOnly) {
  return new THREE.ShaderMaterial({
    vertexShader: HOLE_VERT, fragmentShader: HOLE_FRAG,
    uniforms: {
      uTime: { value: 0 }, uFlare: { value: 0 },
      uHorizon: { value: 2.2 }, uInner: { value: DISC_INNER },
      uOuter: { value: DISC_OUTER }, uTilt: { value: 0.35 },
      uFront: { value: -1 }, uGlowOnly: { value: glowOnly ? 1 : 0 }
    },
    transparent: true,
    // The main pass writes depth so planets and trails behind the
    // hole are hidden by the shadow and disc, and ones in front
    // draw over it. The glow pass writes none.
    depthWrite: !glowOnly
  });
}

// Disc axis, near enough straight up with a slight lean. Orbits and
// throws live in roughly the same plane.
const DISC_AXIS = new THREE.Vector3(0, 1, 0.1).normalize();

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

  // The hole: two billboard planes at the origin, glow behind,
  // disc and shadow in front of it. Both face the camera and roll
  // so the disc major axis lines up with the real disc plane.
  const holeGroup = new THREE.Group();
  scene.add(holeGroup);
  const glowMat = holeMaterial(true);
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(27, 27), glowMat);
  glowPlane.renderOrder = 1;
  const holeMat = holeMaterial(false);
  const holePlane = new THREE.Mesh(new THREE.PlaneGeometry(27, 27), holeMat);
  holePlane.renderOrder = 2;
  holeGroup.add(glowPlane, holePlane);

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
  aimLine.renderOrder = 3;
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
    trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(340 * 3), 3));
    trailGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(340 * 3), 3));
    const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false
    }));
    // After the hole pass, so the shadow depth cuts the trail
    // instead of the trail drawing across the black.
    trail.renderOrder = 3;
    trail.frustumCulled = false;
    scene.add(trail);
    view = { mesh, trail, points: [], lastTrail: null };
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

      // Sample by distance travelled, not time. Time sampling drew
      // long straight chords through fast periapsis passes.
      const lastPt = view.lastTrail;
      const moved = !lastPt || Math.hypot(
        p.pos.x - lastPt[0], p.pos.y - lastPt[1], p.pos.z - lastPt[2]) > 0.22;
      if (moved) {
        view.lastTrail = [p.pos.x, p.pos.y, p.pos.z];
        view.points.push(view.lastTrail);
        if (view.points.length > 340) view.points.shift();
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
    // Disc grows slower than the shadow as the hole feeds.
    const holeScale = 0.7 + 0.3 * Math.sqrt(sim.massFactor);
    holeGroup.scale.setScalar(holeScale);
    // Face the camera, rolled so local x follows the disc major axis.
    const viewDir = camera.position.clone().normalize();
    const axisDot = DISC_AXIS.dot(viewDir);
    const major = new THREE.Vector3().crossVectors(DISC_AXIS, viewDir);
    let roll = 0;
    if (major.lengthSq() > 1e-6) {
      major.normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      roll = Math.atan2(major.dot(up), major.dot(right));
    }
    holeGroup.quaternion.copy(camera.quaternion);
    holeGroup.rotateZ(roll);
    for (const mat of [holeMat, glowMat]) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uFlare.value = sim.flare;
      mat.uniforms.uHorizon.value = horizon / holeScale;
      mat.uniforms.uTilt.value = Math.abs(axisDot);
      mat.uniforms.uFront.value = axisDot >= 0 ? -1 : 1;
    }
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
