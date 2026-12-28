// planet.js: terrain maths and mesh, ocean, foam, clouds, sky.
// Height is a pure function of direction; everything else asks here.
// Does not own the character, boat, tools or settlement objects.
import * as THREE from 'three';
import { R, SEA, SUN_DIR } from './config.js';
import { S } from './state.js';
import { mulberry32 } from './noise.js';
import { skyState, terrainColour, CLOUD_COUNT, FOG_DENSITY } from './atmosphere.js';
import { boat } from './boat.js';
import { char } from './character.js';
import { stepCameraSpring, isFiniteVec, CAM_DIST_MIN, CAM_DIST_MAX,
  CAM_FROM_MIN, CAM_FROM_MAX, CAM_PITCH_MIN, CAM_PITCH_MAX }
  from './movement.js';

// Terrain height is a pure function of direction. The mesh, the
// character and every tree all call this, so they cannot disagree.
// Player-raised hills are extra gaussian S.bumps added on top.
export function heightAt(dir) {
  const n = S.noise.fbm(dir.x * 1.7 + 11, dir.y * 1.7 + 7, dir.z * 1.7 + 3, 4);
  const detail = S.noise.fbm(dir.x * 5 + 31, dir.y * 5, dir.z * 5, 3);
  let h = n * 1.7 + detail * 0.3 - 0.02;
  for (const b of S.bumps) {
    const d = Math.acos(THREE.MathUtils.clamp(dir.dot(b.dir), -1, 1));
    h += b.amp * Math.exp(-(d * d) / (2 * b.radius * b.radius));
  }
  return h;
}

export function groundPoint(dir, lift = 0) {
  return dir.clone().multiplyScalar(R + heightAt(dir) + lift);
}

// Slope from two nearby samples. Used for colour and for deciding
// where trees and S.houses are allowed to sit.
export function slopeAt(dir) {
  const t1 = Math.abs(dir.y) < 0.9
    ? new THREE.Vector3(0, 1, 0).cross(dir).normalize()
    : new THREE.Vector3(1, 0, 0).cross(dir).normalize();
  const t2 = dir.clone().cross(t1).normalize();
  const e = 0.03;
  const d1 = dir.clone().addScaledVector(t1, e).normalize();
  const d2 = dir.clone().addScaledVector(t2, e).normalize();
  const h = heightAt(dir);
  return Math.max(Math.abs(heightAt(d1) - h), Math.abs(heightAt(d2) - h)) / (e * R);
}

export function colourFor(h, slope, jitter) {
  const c = terrainColour(h, slope, jitter);
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
}

export const UP_Y = new THREE.Vector3(0, 1, 0);
export function alignToNormal(obj, dir) {
  obj.quaternion.setFromUnitVectors(UP_Y, dir.clone().normalize());
}
export function randomDir() {
  // Uniform point on a sphere: z uniform, angle uniform.
  const z = S.rand() * 2 - 1;
  const a = S.rand() * Math.PI * 2;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(r * Math.cos(a), z, r * Math.sin(a));
}

export function findLand(minH, maxH, maxSlope, tries = 400) {
  for (let i = 0; i < tries; i++) {
    const dir = randomDir();
    const h = heightAt(dir);
    if (h >= minH && h <= maxH && slopeAt(dir) <= maxSlope) return dir;
  }
  return new THREE.Vector3(0, 1, 0);
}

export function buildTerrain() {
  // Icosahedron, not a lat/long sphere: even triangles everywhere,
  // no pole pinch. Non-indexed so each face gets one flat colour.
  const geo = new THREE.IcosahedronGeometry(1, 24).toNonIndexed();
  const pos = geo.attributes.position;
  S.terrainBase = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).normalize();
    S.terrainBase.set([v.x, v.y, v.z], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 });
  S.terrain = new THREE.Mesh(geo, mat);
  S.terrain.receiveShadow = true;
  S.terrain.castShadow = true;
  updateTerrain();
  return S.terrain;
}

// Recompute every vertex from heightAt. Called on build and while
// Raise is held. 11k faces is cheap enough to redo per frame.
export function updateTerrain() {
  const pos = S.terrain.geometry.attributes.position;
  const col = S.terrain.geometry.attributes.color;
  const v = new THREE.Vector3();
  for (let f = 0; f < pos.count; f += 3) {
    let hSum = 0;
    const dirs = [];
    for (let k = 0; k < 3; k++) {
      const i = f + k;
      v.set(S.terrainBase[i * 3], S.terrainBase[i * 3 + 1], S.terrainBase[i * 3 + 2]);
      dirs.push(v.clone());
      const h = heightAt(v);
      hSum += h;
      const p = v.clone().multiplyScalar(R + h);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    const centre = dirs[0].clone().add(dirs[1]).add(dirs[2]).normalize();
    const c = colourFor(hSum / 3, slopeAt(centre), randFaceJitter(f));
    for (let k = 0; k < 3; k++) col.setXYZ(f + k, c.r, c.g, c.b);
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  S.terrain.geometry.computeVertexNormals();
}

// Stable per-face jitter so colours do not shimmer when Raise
// recomputes the mesh. Hash the face index, not Math.random.
export function randFaceJitter(f) {
  const x = Math.sin(f * 127.1 + S.seed * 0.01) * 43758.5453;
  return x - Math.floor(x);
}

export function slerpDir(a, b, t) {
  const angle = a.angleTo(b);
  if (angle < 0.0001) return a.clone();
  const s = Math.sin(angle);
  return a.clone().multiplyScalar(Math.sin((1 - t) * angle) / s)
    .addScaledVector(b, Math.sin(t * angle) / s).normalize();
}

export function randomTangent(dir) {
  const v = randomDir();
  return v.addScaledVector(dir, -v.dot(dir)).normalize();
}

export function buildOceanAndFoam() {
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
// Ocean: custom shader. Waves move the surface and tilt a fake
// normal, fresnel mixes in sky reflection at grazing angles, and
// a tight specular term gives the sun glint. Fog is applied by
// hand to match the scene FogExp2, because ShaderMaterial does
// not get fog chunks for free.
S.oceanMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color('#25606F') },
    uLight: { value: new THREE.Color('#4E97A6') },
    uSky: { value: new THREE.Color('#A8CCDC') },
    uSunColour: { value: new THREE.Color('#FFF1D6') },
    uFogColour: { value: new THREE.Color('#DCE8DC') },
    uFogDensity: { value: FOG_DENSITY },
    uSun: { value: SUN_DIR },
    uDay: { value: 1 },
    uDusk: { value: 0 }
  },
  vertexShader: `
    uniform float uTime;
    varying vec3 vDir; varying float vWave; varying vec3 vWorld;
    void main() {
      vDir = normalize(position);
      float w = sin(position.x * 2.1 + uTime * 1.4)
              + sin(position.y * 2.7 - uTime * 1.1)
              + sin(position.z * 1.8 + uTime * 0.9);
      vWave = w / 3.0;
      vec3 p = position + vDir * w * 0.022;
      vec4 world = modelMatrix * vec4(p, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: `
    uniform vec3 uDeep; uniform vec3 uLight; uniform vec3 uSky;
    uniform vec3 uSunColour; uniform vec3 uFogColour;
    uniform vec3 uSun;
    uniform float uDay; uniform float uDusk; uniform float uFogDensity;
    uniform float uTime;
    varying vec3 vDir; varying float vWave; varying vec3 vWorld;
    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorld);
      // Fake normal: surface direction nudged by two moving sines.
      vec3 tangent = normalize(cross(vDir, vec3(0.0, 1.0, 0.0)) +
        vec3(0.001));
      vec3 bitangent = cross(vDir, tangent);
      float n1 = sin(vWorld.x * 3.1 + uTime * 1.6) +
                 sin(vWorld.z * 2.6 - uTime * 1.2);
      float n2 = sin(vWorld.y * 3.4 - uTime * 1.4) +
                 sin(vWorld.x * 2.2 + uTime);
      vec3 normal = normalize(vDir + tangent * n1 * 0.045 +
        bitangent * n2 * 0.045);
      float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
      float band = smoothstep(0.25, 0.75, vWave * 0.5 + 0.5);
      vec3 c = mix(uDeep, uLight, band * 0.5);
      c = mix(c, uSky, 0.18 + fresnel * 0.55);
      float day = clamp(dot(vDir, uSun) * 0.5 + 0.72, 0.40, 1.0);
      c *= day * (0.60 + 0.40 * uDay);
      vec3 halfVec = normalize(viewDir + uSun);
      float glint = pow(max(dot(normal, halfVec), 0.0), 140.0);
      c += uSunColour * glint * (0.35 + uDay * 0.9 + uDusk * 0.8);
      float depth = length(cameraPosition - vWorld);
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity *
        depth * depth);
      c = mix(c, uFogColour, fogFactor);
      gl_FragColor = vec4(c, 0.94);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
const ocean = new THREE.Mesh(
  new THREE.SphereGeometry(R + SEA + 0.02, 96, 64), S.oceanMat);
ocean.receiveShadow = true;
S.world.add(ocean);

// Foam: small soft discs sampled where terrain height is near sea
// level, plus the sand blend in terrainColour, so the shoreline
// reads as a soft edge instead of a hard line.
const foamGeo = new THREE.CircleGeometry(0.13, 10);
foamGeo.rotateX(-Math.PI / 2);
const foamMat = new THREE.MeshBasicMaterial({
  color: '#F7F1E2', transparent: true, opacity: 0.42, depthWrite: false });
S.foam = new THREE.InstancedMesh(foamGeo, foamMat, 420);
let foamCount = 0, foamGuard = 0;
while (foamCount < 420 && foamGuard++ < 26000) {
  const dir = randomDir();
  if (Math.abs(heightAt(dir) - SEA) > 0.045) continue;
  _q.setFromUnitVectors(UP_Y, dir);
  _s.setScalar(0.7 + S.rand() * 1.2);
  _m.compose(dir.clone().multiplyScalar(R + SEA + 0.045), _q, _s);
  S.foam.setMatrixAt(foamCount++, _m);
}
S.foam.count = foamCount;
S.world.add(S.foam);

}

export function buildClouds() {
// Clouds: puffy clusters of squashed spheres with a shaded
// underside layer, drifting above the surface. Kept smaller and
// higher than the old blocks, and kept off the sun-facing spawn
// sky, so one cannot fill the frame edge when you arrive.
const cloudMat = new THREE.MeshStandardMaterial({
  color: '#FBF7EE', flatShading: true, roughness: 1,
  transparent: true, opacity: 0.94 });
const cloudLowMat = new THREE.MeshStandardMaterial({
  color: '#B9C6CF', flatShading: true, roughness: 1,
  transparent: true, opacity: 0.9 });
S.cloudMats = { top: cloudMat, low: cloudLowMat };
for (let i = 0; i < CLOUD_COUNT; i++) {
  const g = new THREE.Group();
  const n = 5 + Math.floor(S.rand() * 4);
  let spread = 0;
  for (let k = 0; k < n; k++) {
    const r = 0.34 + S.rand() * 0.34;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), cloudMat);
    const px = (k - (n - 1) / 2) * 0.42 + (S.rand() - 0.5) * 0.2;
    puff.position.set(px, S.rand() * 0.22, (S.rand() - 0.5) * 0.55);
    puff.scale.y = 0.62;
    spread = Math.max(spread, Math.abs(px) + r);
    g.add(puff);
    const under = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.92, 1), cloudLowMat);
    under.position.set(px, puff.position.y - r * 0.34, puff.position.z);
    under.scale.y = 0.42;
    g.add(under);
  }
  let dir = randomDir();
  for (let tries = 0; tries < 40 && dir.dot(SUN_DIR) > 0.90; tries++) {
    dir = randomDir();
  }
  g.position.copy(dir).multiplyScalar(R + 3.1 + S.rand() * 0.9);
  alignToNormal(g, dir);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({
      color: '#1A1714', transparent: true, opacity: 0.10, depthWrite: false }));
  blob.geometry.rotateX(-Math.PI / 2);
  blob.scale.setScalar(spread * 1.15);
  S.world.add(blob);
  g.userData.blob = blob;
  g.userData.axis = randomDir();
  g.userData.speed = 0.006 + S.rand() * 0.010;
  S.clouds.push(g);
  S.world.add(g);
}

}

/* ---------- stars and fireflies ---------- */

export function makePoints(count, radiusFn, colour, size) {
  const positions = new Float32Array(count * 3);
  const r = mulberry32(12345);
  for (let i = 0; i < count; i++) {
    const z = r() * 2 - 1, a = r() * Math.PI * 2;
    const s = Math.sqrt(1 - z * z), rad = radiusFn(r);
    positions.set([s * Math.cos(a) * rad, z * rad, s * Math.sin(a) * rad], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: colour, size, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const points = new THREE.Points(geo, mat);
  S.scene.add(points);
  return points;
}
export let stars = null;
export let fireflies = null;

// Sun and moon discs with soft halos, fixed opposite each other.
export function makeDisc(dir, colour, radius, haloOpacity) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 32),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, fog: false }));
  const halo = new THREE.Mesh(new THREE.CircleGeometry(radius * 2.1, 32),
    new THREE.MeshBasicMaterial({
      color: colour, transparent: true, opacity: haloOpacity,
      depthWrite: false, fog: false }));
  halo.position.z = -0.1;
  g.add(halo, disc);
  g.position.copy(dir).multiplyScalar(85);
  g.lookAt(0, 0, 0);
  S.scene.add(g);
  return g;
}
export let sunDisc = null;
export let moonDisc = null;

// Sky objects need the scene, so main.js calls this once at boot.
function srgb(c) {
  return new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
}

// Sky dome: one big inside-out sphere with a gradient shader.
// The gradient runs from the character local horizon to the
// zenith overhead, with a warm glow toward the sun at dusk, so
// the sky is never flat white and the horizon sits where the
// character stands, not where the world Y axis points.
export function buildSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color('#7FB2D9') },
      uHorizon: { value: new THREE.Color('#F2E3C2') },
      uBelow: { value: new THREE.Color('#C9D8CE') },
      uSunColour: { value: new THREE.Color('#FFB066') },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uSun: { value: SUN_DIR },
      uDuskGlow: { value: 0 }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uBelow;
      uniform vec3 uSunColour; uniform vec3 uUp; uniform vec3 uSun;
      uniform float uDuskGlow;
      varying vec3 vDir;
      void main() {
        float h = dot(vDir, uUp);
        vec3 c = mix(uHorizon, uZenith, smoothstep(0.0, 0.55, h));
        c = mix(uBelow, c, smoothstep(-0.35, 0.02, h));
        float towardSun = pow(max(dot(vDir, uSun), 0.0), 6.0);
        c += uSunColour * towardSun * uDuskGlow * 0.55 *
          (1.0 - smoothstep(0.0, 0.6, abs(h)));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(140, 32, 20), mat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  S.scene.add(dome);
  S.skyDome = dome;
  return dome;
}

// Contact blob shadows under the character and boat. Real shadow
// maps ground trees and houses, but the ocean cannot receive
// shadows and a soft blob reads better at this scale anyway.
export function buildContactShadows() {
  const make = radius => {
    const mesh = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 20),
      new THREE.MeshBasicMaterial({
        color: '#14201C', transparent: true, opacity: 0.22,
        depthWrite: false }));
    mesh.geometry.rotateX(-Math.PI / 2);
    mesh.renderOrder = 2;
    S.scene.add(mesh);
    return mesh;
  };
  S.contactShadows = { character: make(0.34), boat: make(0.72) };
}

export function updateContactShadows(day) {
  if (!S.contactShadows) return;
  const cs = S.contactShadows;
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  cs.character.position.copy(char.dir).multiplyScalar(groundR + 0.04);
  alignToNormal(cs.character, char.dir);
  const liftFade = Math.max(0, 1 - char.jumpH * 0.55);
  cs.character.material.opacity = 0.24 * (0.35 + 0.65 * day) * liftFade;
  cs.character.visible = !S.sailing;
  cs.boat.position.copy(boat.dir).multiplyScalar(R + SEA + 0.05);
  alignToNormal(cs.boat, boat.dir);
  cs.boat.material.opacity = 0.20 * (0.35 + 0.65 * day);
  cs.boat.visible = !!(boat.group && boat.group.visible);
}

export function initSky() {
  buildSkyDome();
  buildContactShadows();
  stars = makePoints(900, () => 110, '#F3EFE6', 0.55);
  fireflies = makePoints(140, r => R + 0.4 + r() * 0.9, '#FFD98A', 0.09);
  sunDisc = makeDisc(SUN_DIR, '#FFDF9E', 3.2, 0.22);
  moonDisc = makeDisc(SUN_DIR.clone().negate(), '#E8E4D8', 2.2, 0.12);
}

/* ---------- S.camera and sky ---------- */


const camUp = new THREE.Vector3(0, 1, 0);
const camPos = new THREE.Vector3();
const camVel = new THREE.Vector3();
let camReady = false;

function cameraTarget() {
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  return char.dir.clone().multiplyScalar(groundR + 0.62);
}
function cameraDesired() {
  const up = char.dir;
  S.camPitch = THREE.MathUtils.clamp(S.camPitch,
    CAM_PITCH_MIN, CAM_PITCH_MAX);
  S.camDist = THREE.MathUtils.clamp(S.camDist,
    CAM_DIST_MIN, CAM_DIST_MAX);
  const back = char.heading.clone().negate()
    .applyAxisAngle(up, S.camYaw);
  const offset = back.multiplyScalar(Math.cos(S.camPitch))
    .addScaledVector(up, Math.sin(S.camPitch));
  const desired = cameraTarget().addScaledVector(offset, S.camDist);
  // Never let the camera sink into the planet.
  if (desired.length() < R + 1.6) desired.setLength(R + 1.6);
  return desired;
}
// Frame the character at spawn with zero spring velocity, so
// the first seconds do not swing in from somewhere else.
export function snapCamera() {
  camPos.copy(cameraDesired());
  camVel.set(0, 0, 0);
  camUp.copy(char.dir);
  camReady = true;
  if (S.camera) {
    S.camera.position.copy(camPos);
    S.camera.up.copy(camUp);
    S.camera.lookAt(cameraTarget());
  }
}
export function updateCamera(dt, time) {
  const target = cameraTarget();
  const desired = cameraDesired();
  if (!camReady || !isFiniteVec(camPos) || !isFiniteVec(camVel) ||
      !isFiniteVec(desired) || !Number.isFinite(dt)) {
    snapCamera();
    return;
  }
  stepCameraSpring(camPos, camVel, desired, dt);
  // Hard bounds whatever the spring does: distance from the
  // target and height above the planet centre.
  const fromTarget = camPos.clone().sub(target);
  const dist = fromTarget.length();
  if (!Number.isFinite(dist) || dist < 0.0001) { snapCamera(); return; }
  if (dist > CAM_FROM_MAX) {
    camPos.copy(target).addScaledVector(fromTarget, CAM_FROM_MAX / dist);
  } else if (dist < CAM_FROM_MIN) {
    camPos.copy(target).addScaledVector(fromTarget, CAM_FROM_MIN / dist);
  }
  if (camPos.length() < R + 1.6) camPos.setLength(R + 1.6);
  if (!isFiniteVec(camPos)) { snapCamera(); return; }
  S.camera.position.copy(camPos);
  camUp.lerp(char.dir, 1 - Math.exp(-dt * 5)).normalize();
  if (!isFiniteVec(camUp) || camUp.lengthSq() < 0.5) camUp.copy(char.dir);
  S.camera.up.copy(camUp);
  S.camera.lookAt(target);
}

// Day and night from one number: how much the character direction
// faces the S.sun. Positive is day, negative is night, near zero is
// dusk. Sky, lights, stars, windows and UI all read the same value.
export function updateSky() {
  const sunFace = char.dir.dot(SUN_DIR);
  // One smooth state from atmosphere.js. Sky dome, fog, lights,
  // clouds, ocean, stars, windows and UI all read the same
  // values, so there is no switch anywhere: walking through
  // dusk takes as long as walking through it.
  const sky = skyState(sunFace);
  const { day, night } = sky;
  if (S.skyDome) {
    const u = S.skyDome.material.uniforms;
    u.uZenith.value.copy(srgb(sky.zenith));
    u.uHorizon.value.copy(srgb(sky.horizon));
    u.uBelow.value.copy(srgb(sky.below));
    u.uSunColour.value.copy(srgb(sky.sunColour));
    u.uUp.value.copy(char.dir);
    u.uDuskGlow.value = sky.duskGlow;
    S.skyDome.position.copy(S.camera.position);
  }
  // The sun cycles (main.js rotates SUN_DIR in place), so the
  // lights and discs follow it round every frame. Shader
  // uniforms already hold the SUN_DIR reference.
  if (S.sun) S.sun.position.copy(SUN_DIR).multiplyScalar(40);
  if (S.moon) S.moon.position.copy(SUN_DIR).multiplyScalar(-40);
  if (S.fill) {
    S.fill.position.copy(SUN_DIR).multiplyScalar(-30);
    S.fill.position.y += 18;
  }
  if (sunDisc) {
    sunDisc.position.copy(SUN_DIR).multiplyScalar(85);
    sunDisc.lookAt(0, 0, 0);
  }
  if (moonDisc) {
    moonDisc.position.copy(SUN_DIR).multiplyScalar(-85);
    moonDisc.lookAt(0, 0, 0);
  }
  if (S.scene.fog) S.scene.fog.color.copy(srgb(sky.fog));
  if (S.scene.background) S.scene.background.copy(srgb(sky.horizon));
  S.sun.intensity = sky.sunIntensity;
  S.sun.color.copy(srgb(sky.sunColour));
  if (S.moon) S.moon.intensity = sky.moonIntensity;
  if (S.fill) S.fill.intensity = sky.fillIntensity;
  S.hemi.intensity = sky.hemiIntensity;
  S.hemi.color.copy(srgb(sky.hemiSky));
  S.hemi.groundColor.copy(srgb(sky.hemiGround));
  if (S.cloudMats) {
    S.cloudMats.top.color.copy(srgb(sky.cloud));
    S.cloudMats.low.color.copy(srgb(sky.cloudLow));
  }
  stars.material.opacity = sky.starOpacity;
  fireflies.material.opacity = night * (0.55 + 0.35 * Math.sin(performance.now() * 0.003));
  if (sunDisc) {
    sunDisc.children.forEach(c => { c.material.opacity =
      (c === sunDisc.children[1] ? 1 : 0.22) * (0.15 + 0.85 * day); });
    moonDisc.children.forEach(c => { c.material.opacity =
      (c === moonDisc.children[1] ? 1 : 0.12) * (0.1 + 0.9 * night); });
  }
  const glow = (dir) =>
    1 - THREE.MathUtils.smoothstep(dir.dot(SUN_DIR), -0.32, 0.10);
  for (const house of S.houses) {
    house.windowMat.emissiveIntensity = glow(house.dir) * 1.5;
  }
  for (const lamp of S.lamps) {
    const lampGlow = glow(lamp.dir);
    lamp.bulbMat.emissiveIntensity = lampGlow * 1.6;
    if (lamp.haloMat) lamp.haloMat.opacity = lampGlow * 0.30;
  }
  if (boat.group) {
    const boatNight = glow(boat.dir);
    boat.group.userData.lanternMat.emissiveIntensity = boatNight * 1.5;
    if (boat.group.userData.lanternLight) {
      boat.group.userData.lanternLight.intensity = boatNight * 2.2;
    }
    if (boat.group.userData.lanternHaloMat) {
      boat.group.userData.lanternHaloMat.opacity = boatNight * 0.32;
    }
  }
  if (S.oceanMat) {
    const u = S.oceanMat.uniforms;
    u.uDay.value = sky.oceanDay;
    u.uDusk.value = sky.duskGlow;
    u.uSky.value.copy(srgb(sky.oceanSky));
    u.uSunColour.value.copy(srgb(sky.sunColour));
    u.uFogColour.value.copy(srgb(sky.fog));
  }
  S.foamDay = sky.foamDay;
  for (const cloud of S.clouds) {
    if (cloud.userData.blob) {
      cloud.userData.blob.material.opacity = 0.03 + 0.08 * day;
    }
  }
  updateContactShadows(day);
  document.body.classList.toggle('night', night > 0.55);
  return night;
}
