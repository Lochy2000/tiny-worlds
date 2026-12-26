// world.js: everything three.js. The hole, disc, stars, planets, trails,
// the character on his rock, flashes. Reads the sim, never changes it.

import * as THREE from 'three';
import { COL, TYPES, CHARACTER_POS, CHARACTER_SCALE } from './config.js';
import { FOV_DEG } from './framing.js';
import { stretchAt } from './physics.js';
import { horizonOf } from './sim.js';

// The hole, disc and lensed arcs are one camera-facing billboard
// shader, not separate meshes. The mesh version read as two rings
// with a dark gap where they should merge. This is the two-field
// version from the approved preview, ported with its exact
// formulas and constants: a direct disc field in ellipse
// coordinates, and a lensed arc field composited over it. The far
// side of the disc bends over the top of the shadow and under the
// bottom, merging into the disc plane at both sides, and the near
// side crosses in front of the shadow. The arc has no strength
// fade at any elevation: edge-on it is a dome over and under,
// top-down it becomes a bright ring hugging the shadow inside the
// disc. Bent light wraps the hole from every viewpoint, so the
// arcs are always there. An earlier port faded the arc out as the
// camera rose and lost the signature part of the look, and a
// single warped field before that pinched the disc into an eye
// shape at mid elevations. Two fields fix both: the disc outline
// is a pure ellipse at every elevation, and the arc only changes
// shape, never presence.
//
// Coordinates in the shader are shadow radii: shadow r = 1, disc
// outer edge near rho 5.45, billboard extent 6.65.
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
uniform float uTilt;      // b = clamp(|sin(elevation)|, 0.07, 1)
uniform float uSide;      // sign of sin(elevation), -1 from below
uniform float uGlowOnly;  // 1 for the depth-free glow pass

// Standard value noise in 3D. The preview shader calls noise3
// with this signature; the repo had no 3D noise, so this is the
// one piece of plumbing added around the exact formulas.
float hash3(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
        mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
        mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// Palette ramp, cream at the inner edge out to dark brick.
vec3 discRamp(float t) {
  vec3 c = vec3(0.953, 0.918, 0.851);                    // cream
  c = mix(c, vec3(0.851, 0.765, 0.639), smoothstep(0.05, 0.35, t));  // sand
  c = mix(c, vec3(0.788, 0.541, 0.106), smoothstep(0.32, 0.62, t));  // ochre
  c = mix(c, vec3(0.651, 0.227, 0.165), smoothstep(0.60, 0.88, t));  // brick
  c = mix(c, vec3(0.290, 0.165, 0.125), smoothstep(0.85, 1.0, t));
  return c;
}

// Tangential streaks, brushed bands and the brighter approaching
// side. arcMix picks the arc streak weights over the disc ones.
// Returns vec3(streak, bands, doppler).
vec3 streakTerms(float rho, float theta, float arcMix) {
  float omega = 0.55 / pow(max(rho, 1.0), 1.5);
  float th = theta + uTime * omega * uSide;
  vec2 ring = vec2(cos(th), sin(th));
  float n1 = noise3(vec3(ring * 2.6, rho * 2.6));
  float n2 = noise3(vec3(ring * 5.0, rho * 6.5) + 7.3);
  float discStreak = 0.48 + 0.72 * n1 + 0.38 * n2 + 0.65 * pow(n2, 4.0);
  float arcStreak = 0.52 + 0.68 * n1 + 0.36 * n2 + 0.60 * pow(n2, 4.0);
  float streak = mix(discStreak, arcStreak, arcMix);
  float bands = 0.96 + 0.04 * sin(26.0 * rho + 5.0 * n1);
  float doppler = 1.0 - 0.27 * cos(theta) * uSide;
  return vec3(streak, bands, doppler);
}

// Direct disc field. Premultiplied colour and alpha.
vec4 discField(float rho, float theta, float dim) {
  vec3 st = streakTerms(rho, theta, 0.0);
  float bright = (1.25 * exp(-max(rho - 1.08, 0.0) * 0.82) + 0.05)
    * st.x * st.y * st.z * dim * (1.0 + 0.7 * uFlare);
  float alpha = clamp(1.25 * exp(-max(rho - 1.08, 0.0) * 0.60), 0.0, 1.0)
    * smoothstep(0.96, 1.10, rho)
    * (1.0 - smoothstep(4.85, 5.65, rho));
  vec3 colour = discRamp(clamp((rho - 1.08) / 4.37, 0.0, 1.0));
  return vec4(colour * bright * alpha, alpha);
}

// Lensed arc field. d is distance out from the shadow edge in
// units of the arc height. Premultiplied colour and alpha.
vec4 arcField(float d, float theta, float dim) {
  float rho = 1.08 + 3.4 * d;
  vec3 st = streakTerms(rho, theta, 1.0);
  float bright = (1.65 * exp(-2.35 * d) + 0.08)
    * st.x * st.y * st.z * dim * (1.0 + 0.7 * uFlare);
  float alpha = clamp(1.18 * exp(-1.85 * d), 0.0, 1.0)
    * (1.0 - smoothstep(0.62, 0.92, d))
    * smoothstep(-0.015, 0.045, d);
  vec3 colour = discRamp(clamp(0.85 * d, 0.0, 1.0));
  return vec4(colour * bright * alpha, alpha);
}

void main() {
  vec2 p = vPos / uHorizon;
  p.y *= uSide;
  float r = length(p);
  float phi = atan(p.y, p.x);

  // Warm glow round the shadow. Separate pass with no depth write,
  // so faint glow never hides a planet or trail behind it.
  float glow = exp(-r / 2.4) * 0.38 * (1.0 + uFlare * 0.8);
  if (uGlowOnly > 0.5) {
    gl_FragColor = vec4(vec3(0.85, 0.58, 0.24) * glow, glow);
    return;
  }

  float b = clamp(uTilt, 0.07, 1.0);

  // Direct disc: a pure ellipse at every elevation. Dividing y
  // by b un-squashes it back to a circle for radius and angle.
  float q = length(vec2(p.x, p.y / b));
  float thetaD = atan(p.y / b, p.x);
  vec4 disc = discField(q, thetaD, 1.0);

  // Lensed arc. No strength fade at any elevation. Low down the
  // envelope makes domes over and under the shadow; rising toward
  // top-down it opens into a full ring hugging the shadow. The
  // underside arc is shorter and dimmer until the view is high.
  float rise = smoothstep(0.25, 0.95, b);
  float env = mix(pow(abs(sin(phi)), 0.70), 1.0, smoothstep(0.38, 0.92, b));
  float height = mix(1.08, 0.66, rise);
  float dim = mix(1.12, 1.55, rise);
  if (p.y < 0.0) {
    height *= mix(0.82, 1.0, rise);
    dim *= mix(0.55, 1.0, rise);
  }
  float d = max(r - 1.0, 0.0) / height;
  float thetaA = abs(phi);
  vec4 arc = arcField(d, thetaA, dim);
  arc *= env;

  // Composite arc over disc, then mask the shadow black.
  vec4 field = vec4(arc.rgb + disc.rgb * (1.0 - arc.a),
                    arc.a + disc.a * (1.0 - arc.a));
  float shadow = 1.0 - smoothstep(0.99, 1.02, r);
  vec3 rgb = field.rgb * (1.0 - shadow);
  float alpha = mix(field.a, 1.0, shadow);

  // Near side of the disc crossing in front of the lower shadow.
  vec4 front = discField(q, thetaD, 0.95);
  float mask = (1.0 - smoothstep(-0.04, 0.04, p.y)) * shadow
    * clamp(front.a * 1.4, 0.0, 1.0) * smoothstep(1.0, 1.5, q);
  rgb = mix(rgb, front.rgb, mask);

  // Hairline photon ring.
  float ring = exp(-pow((r - 1.045) / 0.022, 2.0));
  rgb += vec3(0.953, 0.918, 0.851) * ring * 0.85;
  alpha = max(alpha, ring * 0.9);

  if (alpha < 0.03) discard;
  gl_FragColor = vec4(rgb, clamp(alpha, 0.0, 1.0));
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
      uHorizon: { value: 2.2 }, uTilt: { value: 0.35 },
      uSide: { value: 1 }, uGlowOnly: { value: glowOnly ? 1 : 0 }
    },
    transparent: true,
    blending: glowOnly ? THREE.NormalBlending : THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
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
  const glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(29.3, 29.3), glowMat);
  glowPlane.renderOrder = 1;
  const holeMat = holeMaterial(false);
  const holePlane = new THREE.Mesh(new THREE.PlaneGeometry(29.3, 29.3), holeMat);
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
    // Elevation from the view direction, not the camera position:
    // elevSin is sin(elevation) of the disc plane to the camera.
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const elevSin = -forward.y;
    for (const mat of [holeMat, glowMat]) {
      mat.uniforms.uTime.value = elapsed;
      mat.uniforms.uFlare.value = sim.flare;
      mat.uniforms.uHorizon.value = horizon / holeScale;
      mat.uniforms.uTilt.value = Math.min(1, Math.max(0.07, Math.abs(elevSin)));
      mat.uniforms.uSide.value = elevSin >= 0 ? 1 : -1;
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
