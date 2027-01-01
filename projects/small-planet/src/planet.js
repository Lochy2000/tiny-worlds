// planet.js: terrain maths and mesh, ocean, foam, clouds, sky.
// Height is a pure function of direction; everything else asks here.
// Does not own the character, boat, tools or settlement objects.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, WORLD_SCALE, scaledCount,
  PARTICLE_CAP, PARTICLE_VISIBLE } from './config.js';
import { S } from './state.js';
import { mulberry32 } from './noise.js';
import { skyState, terrainColour, biomeWeights,
  CLOUD_COUNT, FOG_DENSITY } from './atmosphere.js';
import { boat } from './boat.js';
import { char } from './character.js';
import { stepCameraSpring, isFiniteVec, CAM_DIST_MIN, CAM_DIST_MAX,
  CAM_FROM_MIN, CAM_FROM_MAX, CAM_PITCH_MIN, CAM_PITCH_MAX,
  CAM_DIST_DEFAULT, CAM_PITCH_DEFAULT, cameraFraming,
  occlusionDistance, cameraClearPosition, pushOutOfBlockers,
  pointBlockerClearance, segmentBlockers, segmentBlockerHit,
  CAMERA_MARGIN, CAMERA_MIN_FRAMING,
  fadeOpacityForBlocker, aheadConeBlockers, moveTuning,
  cameraFollowGate, turnTowardTangent, CAMERA_SMOOTH_RATE,
  followCameraFrame, cameraFollowActive,
  CAM_FOLLOW_RATE, CAM_FOLLOW_CAP,
  CAM_FOLLOW_IDLE_RATE, CAM_FOLLOW_IDLE_CAP,
  slerpUnit, ROUND_MOVEMENT, tangentFrame,
  cameraOffsetInFrame }
  from './movement.js';

// Terrain height is a pure function of direction. The mesh, the
// character and every tree all call this, so they cannot disagree.
// Biome fields, 1 Jan 2027. Two slow noise fields over the
// sphere: warmth and wetness. Their mix names the region
// and tints ground and scatter. Frequencies are low, so a
// biome is a place you walk into over half a minute, not a
// patch. Weights blend, borders are gradual.
export function biomeAt(dir) {
  const warm = S.noise.fbm(dir.x * 0.85 + 41, dir.y * 0.85 + 3,
    dir.z * 0.85 + 17, 3);
  const wet = S.noise.fbm(dir.x * 0.95 + 7, dir.y * 0.95 + 29,
    dir.z * 0.95 + 53, 3);
  // Edge wobble, biomes pass: a faster field nudges the
  // borders so transitions cross over about 1.5 to 3 units
  // with fingers and inlets, not a smooth contour line.
  // Amplitude is small next to the region fields, so biome
  // cores stay put and only the edges move.
  const edge = S.noise.fbm(dir.x * 3.1 + 91, dir.y * 3.1 + 47,
    dir.z * 3.1 + 23, 2);
  const clamp01 = v => Math.max(0, Math.min(1, v));
  // fbm values cluster near zero, so the difference needs
  // gain before it names a region. Without it the whole
  // planet reads meadow and cold country never appears.
  const balance = warm - wet + edge * 0.055;
  const cold = clamp01((-warm - edge * 0.03 - 0.10) * 3.6);
  // Cold wins over wet and dry: a cold wet hillside is
  // pine country, not lush broadleaf, and cold dry ground
  // is tundra, not ochre. Lush and dry are warm biomes.
  const dry = clamp01((balance - 0.03) * 3.4) *
    (1 - cold * 0.65);
  const lush = clamp01((-balance - 0.01) * 3.4) *
    (1 - cold * 0.78);
  const meadow = clamp01(1 - Math.max(dry, lush, cold));
  // Name is the strongest weight, so a wet cold hillside
  // where lush outweighs cold reads lush, and species,
  // tints and particles agree with the ground.
  const name = cold >= dry && cold >= lush && cold > meadow
    ? 'cold' : dry >= lush && dry > meadow ? 'dry'
    : lush > meadow ? 'lush' : 'meadow';
  return { warm, wet, dry, lush, cold, meadow, name };
}

export function heightAt(dir) {
  // Noise frequency scales with radius so hills keep about
  // the same physical size on the bigger planet. Amplitude
  // grows a little, not in proportion, or every slope would
  // steepen and houses would stop siting.
  const f = WORLD_SCALE;
  const n = S.noise.fbm(dir.x * 1.7 * f + 11, dir.y * 1.7 * f + 7,
    dir.z * 1.7 * f + 3, 4);
  const detail = S.noise.fbm(dir.x * 5 * f + 31, dir.y * 5 * f,
    dir.z * 5 * f, 3);
  // A slow swell under the hills makes real high country
  // and real basins at radius 16, so the mountain and the
  // cove have somewhere to be.
  const swell = S.noise.fbm(dir.x * 0.62 + 71, dir.y * 0.62 + 13,
    dir.z * 0.62 + 37, 3);
  let h = n * 1.55 + detail * 0.3 + swell * 0.55 - 0.10;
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
  const e = 0.3 / R; // 0.3 units, any radius
  const d1 = dir.clone().addScaledVector(t1, e).normalize();
  const d2 = dir.clone().addScaledVector(t2, e).normalize();
  const h = heightAt(dir);
  return Math.max(Math.abs(heightAt(d1) - h), Math.abs(heightAt(d2) - h)) / (e * R);
}

// Terrain surface normal at a direction, from height samples
// either side along two tangents. Used for partial body
// alignment in character.js; colour and placement keep using
// the radial up, so nothing else tilts.
export function terrainNormal(dir) {
  const t1 = Math.abs(dir.y) < 0.9
    ? new THREE.Vector3(0, 1, 0).cross(dir).normalize()
    : new THREE.Vector3(1, 0, 0).cross(dir).normalize();
  const t2 = dir.clone().cross(t1).normalize();
  const a = 0.2 / R; // sample arc about 0.2 units, any radius
  const sample = t => heightAt(dir.clone()
    .multiplyScalar(Math.cos(a))
    .addScaledVector(t, Math.sin(a)).normalize());
  const dh1 = (sample(t1) - sample(t1.clone().negate())) /
    (2 * a * R);
  const dh2 = (sample(t2) - sample(t2.clone().negate())) /
    (2 * a * R);
  return dir.clone().addScaledVector(t1, -dh1)
    .addScaledVector(t2, -dh2).normalize();
}

export function colourFor(h, slope, jitter, dir) {
  const c = terrainColour(h, slope, jitter,
    dir ? biomeAt(dir) : null);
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
  const geo = new THREE.IcosahedronGeometry(1,
    Math.round(24 * WORLD_SCALE)).toNonIndexed();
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

// Recompute every vertex from heightAt. Called on build.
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
    const c = colourFor(hSum / 3, slopeAt(centre),
      randFaceJitter(f), centre);
    for (let k = 0; k < 3; k++) col.setXYZ(f + k, c.r, c.g, c.b);
  }
  pos.needsUpdate = true;
  col.needsUpdate = true;
  S.terrain.geometry.computeVertexNormals();
}

// Stable per-face jitter so colours do not shimmer when the
// mesh recomputes. Hash the face index, not Math.random.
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
  new THREE.SphereGeometry(R + SEA + 0.02,
    Math.round(96 * WORLD_SCALE), Math.round(64 * WORLD_SCALE)),
    S.oceanMat);
ocean.receiveShadow = true;
S.world.add(ocean);

// Foam: small soft discs sampled where terrain height is near sea
// level, plus the sand blend in terrainColour, so the shoreline
// reads as a soft edge instead of a hard line.
const foamGeo = new THREE.CircleGeometry(0.13, 10);
foamGeo.rotateX(-Math.PI / 2);
const foamMat = new THREE.MeshBasicMaterial({
  color: '#F7F1E2', transparent: true, opacity: 0.42, depthWrite: false });
const foamTotal = scaledCount(420, 1100);
S.foam = new THREE.InstancedMesh(foamGeo, foamMat, foamTotal);
let foamCount = 0, foamGuard = 0;
while (foamCount < foamTotal && foamGuard++ < foamTotal * 62) {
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
  // Clone per cloud so one cloud in the view can ghost
  // without fading every cloud. updateSky recolours clones.
  const topMat = cloudMat.clone();
  const lowMat = cloudLowMat.clone();
  g.userData.mats = { top: topMat, low: lowMat };
  const n = 5 + Math.floor(S.rand() * 4);
  let spread = 0;
  for (let k = 0; k < n; k++) {
    const r = 0.34 + S.rand() * 0.34;
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), topMat);
    const px = (k - (n - 1) / 2) * 0.42 + (S.rand() - 0.5) * 0.2;
    puff.position.set(px, S.rand() * 0.22, (S.rand() - 0.5) * 0.55);
    puff.scale.y = 0.62;
    spread = Math.max(spread, Math.abs(px) + r);
    g.add(puff);
    const under = new THREE.Mesh(new THREE.IcosahedronGeometry(r * 0.92, 1), lowMat);
    under.position.set(px, puff.position.y - r * 0.34, puff.position.z);
    under.scale.y = 0.42;
    g.add(under);
  }
  let dir = randomDir();
  for (let tries = 0; tries < 40 && dir.dot(SUN_DIR) > 0.90; tries++) {
    dir = randomDir();
  }
  g.position.copy(dir).multiplyScalar(R + 3.6 + S.rand() * 1.1);
  alignToNormal(g, dir);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(1, 20),
    new THREE.MeshBasicMaterial({
      color: '#1A1714', transparent: true, opacity: 0.10, depthWrite: false }));
  blob.geometry.rotateX(-Math.PI / 2);
  blob.scale.setScalar(spread * 1.15);
  blob.material.userData = { noFade: true };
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
  const dir = renderDirNow();
  const groundR = char.visualGroundR !== null &&
    char.visualGroundR !== undefined
    ? char.visualGroundR
    : R + Math.max(heightAt(dir), SEA);
  cs.character.position.copy(dir).multiplyScalar(groundR + 0.04);
  alignToNormal(cs.character, dir);
  const liftFade = Math.max(0, 1 - char.jumpH * 0.55);
  cs.character.material.opacity = 0.24 * (0.35 + 0.65 * day) * liftFade;
  cs.character.visible = !S.sailing;
  cs.boat.position.copy(boat.dir).multiplyScalar(R + SEA + 0.05);
  alignToNormal(cs.boat, boat.dir);
  cs.boat.material.opacity = 0.20 * (0.35 + 0.65 * day);
  cs.boat.visible = !!(boat.group && boat.group.visible);
}

/* ---------- local biome particles ---------- */

// One Points system round the traveller, capped at
// PARTICLE_CAP. What it shows depends on the biome under
// his boots: pollen in meadow, dust in dry country, leaf
// motes by day and fireflies by night in lush, falling
// snow and sparkle in cold. Positions are preallocated
// and reseeded only when he walks out of the patch, so
// the per-frame update is arithmetic on typed arrays,
// no allocations. Visible count follows the biome mix.
export let biomeParticles = null;
const particleBase = new Float32Array(PARTICLE_CAP * 3);
const particleDir = new Float32Array(PARTICLE_CAP * 3);
const particlePhase = new Float32Array(PARTICLE_CAP);
const particleSpeed = new Float32Array(PARTICLE_CAP);
const particleAnchor = new THREE.Vector3(0, 0, 0);
let particleAnchorBiome = '';
const _pT1 = new THREE.Vector3(), _pT2 = new THREE.Vector3();
const _pDir = new THREE.Vector3();
const PARTICLE_COLOUR = {
  meadow: new THREE.Color('#F2E3A0'),
  dry: new THREE.Color('#D9B36C'),
  lush: new THREE.Color('#9AC86B'),
  lushNight: new THREE.Color('#FFD98A'),
  cold: new THREE.Color('#FFFFFF')
};
const _fogCold = new THREE.Color('#DDE8EC');
const _fogDry = new THREE.Color('#E8D2A0');
const _fogLush = new THREE.Color('#BFD8C2');
export function particleVisibleFor(biome) {
  const w = biomeWeights(biome);
  return Math.min(PARTICLE_CAP, Math.round(
    w.meadow * PARTICLE_VISIBLE.meadow +
    w.dry * PARTICLE_VISIBLE.dry +
    w.lush * PARTICLE_VISIBLE.lush +
    w.cold * PARTICLE_VISIBLE.cold));
}
function seedParticles() {
  particleAnchor.copy(char.dir);
  _pT1.set(0, 1, 0);
  if (Math.abs(char.dir.y) > 0.9) _pT1.set(1, 0, 0);
  _pT1.addScaledVector(char.dir, -_pT1.dot(char.dir)).normalize();
  _pT2.crossVectors(char.dir, _pT1).normalize();
  for (let i = 0; i < PARTICLE_CAP; i++) {
    const a = Math.random() * Math.PI * 2;
    const dist = 0.8 + Math.random() * 6.2;
    _pDir.copy(char.dir)
      .addScaledVector(_pT1, Math.cos(a) * dist / R)
      .addScaledVector(_pT2, Math.sin(a) * dist / R)
      .normalize();
    const lift = 0.25 + Math.random() * 1.9;
    const radius = R + Math.max(heightAt(_pDir), SEA) + lift;
    particleDir.set([_pDir.x, _pDir.y, _pDir.z], i * 3);
    particleBase.set([_pDir.x * radius, _pDir.y * radius,
      _pDir.z * radius], i * 3);
    particlePhase[i] = Math.random() * Math.PI * 2;
    particleSpeed[i] = 0.4 + Math.random() * 0.9;
  }
}
export function buildBiomeParticles() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',
    new THREE.BufferAttribute(new Float32Array(PARTICLE_CAP * 3), 3));
  const mat = new THREE.PointsMaterial({
    color: '#F2E3A0', size: 0.075, transparent: true,
    opacity: 0.5, depthWrite: false });
  biomeParticles = new THREE.Points(geo, mat);
  biomeParticles.frustumCulled = false;
  S.scene.add(biomeParticles);
  return biomeParticles;
}
export function updateBiomeParticles(night, timeMs) {
  if (!biomeParticles || !S.noise) return;
  const biome = biomeAt(char.dir);
  const moved = particleAnchor.lengthSq() === 0 ||
    char.dir.angleTo(particleAnchor) * R > 3.5;
  if (moved || biome.name !== particleAnchorBiome) {
    particleAnchorBiome = biome.name;
    seedParticles();
  }
  const t = timeMs * 0.001;
  const pos = biomeParticles.geometry.attributes.position;
  const fall = biome.name === 'cold' ? 0.55 : 0.08;
  for (let i = 0; i < PARTICLE_CAP; i++) {
    const bob = Math.sin(t * particleSpeed[i] +
      particlePhase[i]) * 0.22 -
      ((t * fall * particleSpeed[i] + particlePhase[i]) % 1.6);
    pos.array[i * 3] = particleBase[i * 3] +
      particleDir[i * 3] * bob;
    pos.array[i * 3 + 1] = particleBase[i * 3 + 1] +
      particleDir[i * 3 + 1] * bob;
    pos.array[i * 3 + 2] = particleBase[i * 3 + 2] +
      particleDir[i * 3 + 2] * bob;
  }
  pos.needsUpdate = true;
  const visible = particleVisibleFor(biome);
  if (biomeParticles.geometry.setDrawRange) {
    biomeParticles.geometry.setDrawRange(0, visible);
  }
  const mat = biomeParticles.material;
  const target = biome.name === 'lush' && night > 0.45
    ? PARTICLE_COLOUR.lushNight
    : PARTICLE_COLOUR[biome.name];
  mat.color.lerp(target, 0.05);
  const want = biome.name === 'cold' ? 0.85
    : biome.name === 'lush' ? 0.42 + night * 0.5
    : biome.name === 'dry' ? 0.5
    : 0.55 * (1 - night) + 0.18 * night;
  mat.opacity += (want - mat.opacity) * 0.05;
  mat.size = biome.name === 'cold' ? 0.06 : 0.08;
}


export function initSky() {
  buildSkyDome();
  buildContactShadows();
  stars = makePoints(900, () => 110, '#F3EFE6', 0.55);
  fireflies = makePoints(scaledCount(140, 320),
    r => R + 0.4 + r() * 0.9, '#FFD98A', 0.09);
  buildBiomeParticles();
  sunDisc = makeDisc(SUN_DIR, '#FFDF9E', 3.2, 0.22);
  moonDisc = makeDisc(SUN_DIR.clone().negate(), '#E8E4D8', 2.2, 0.12);
}

/* ---------- S.camera and sky ---------- */


const camUp = new THREE.Vector3(0, 1, 0);
const camPos = new THREE.Vector3();
const camVel = new THREE.Vector3();
let camReady = false;
let camFrame = null;     // smoothed context framing
let camBlockers = [];    // occluder spheres for this frame
let camTargetPos = null; // view target for this frame
let camDesiredDir = null; // last clear offset dir, hysteresis
let camFadeTargets = new Map(); // group/item -> opacity

function framingNow() {
  const aspect = S.camera ? S.camera.aspect : 1;
  return cameraFraming({ sailing: S.sailing, aspect });
}
// Render-interpolated direction when it is current, else the
// physics direction (spawn, harness, teleport frames).
function renderDirNow() {
  return char.renderDir &&
    char.renderDir.angleTo(char.dir) < 0.05
    ? char.renderDir : char.dir;
}
function cameraTarget(frame) {
  const dir = renderDirNow();
  // Smoothed visual ground radius, same clock as the feet, so
  // terrain bumps do not bob the whole frame.
  const groundR = char.visualGroundR !== null &&
    char.visualGroundR !== undefined &&
    dir === char.renderDir
    ? char.visualGroundR
    : R + Math.max(heightAt(dir), SEA);
  return dir.clone().multiplyScalar(groundR + frame.targetH);
}

// Camera occluders. Everything grown that can sit between the
// camera and the traveller, as spheres { centre, radius,
// kind, group?, house?, fade? } for movement.js. The old set
// was one fat sphere per house and big trees only, so lamps,
// fences, stones, bare and planted trees, rocks, bushes, the
// boat, the dock and the terrain itself could all swallow the
// camera and fill the frame black. Broad phase is by angle
// from the traveller, so heightAt only runs for nearby props.
//
// Source of truth is the S.cameraOccluders registry that
// scatter.js, settlement.js and collision.js populate as they
// build (contract in state.js): { dir, lift, radius, group,
// kind, item? }, item.cleared meaning not drawn. Entries for
// kinds this file can shape better than one sphere are
// refined here: a house entry becomes the oriented footprint
// and roof grid, a tree entry becomes trunk, canopy and
// crown at their real offsets, lamps, stones, islet, bare
// and planted trees likewise. Rock, bush, fence and unknown
// kinds are used as registered. Extra entry forms accepted:
// { dir, seaLift, radius, ... } for water props and
// { centre, radius, ... } with the centre read every frame,
// so a moving prop can mutate its centre vector in place.
// fade: false opts a group out of fading.
//
// The boat, dock, clouds and rain cloud are not registered
// anywhere, so they are added here. Placed groups the
// registry does not know yet (a just-planted tree before
// collision.js registers it, flowers, future props) are
// covered generically. If the registry is empty the built-in
// set below stands in for it, so an older world build still
// gets full coverage. S.cameraOccludersOnly = true uses the
// registry exactly as registered, no refinement or extras
// beyond clouds and terrain.
export function cameraBlockers(dist) {
  const out = [];
  const reach = Math.atan2(dist + 2.2, R) + 0.2;
  const cosReach = Math.cos(reach);
  const near = dir => !!dir && char.dir.dot(dir) > cosReach;
  const add = (centre, radius, kind, extra = {}) => {
    if (isFiniteVec(centre) && radius > 0) {
      out.push({ centre, radius, kind, ...extra });
    }
  };
  const registry = S.cameraOccluders || [];
  const registryGroups = new Set();
  for (const entry of registry) {
    if (entry && entry.group) registryGroups.add(entry.group);
  }

  // Houses: oriented footprint and roof as a sphere grid in
  // the house frame (same spin basis as collision.js), not
  // one r2.55 ball. Walls 4.13 by 3.35 to eaves 2.20, roof
  // tiers shrinking to ridge 3.10, chimney pot to 3.71.
  const addHouse = h => {
    const spin = (h.group && h.group.userData.spin) || 0;
    const q = new THREE.Quaternion().setFromUnitVectors(
      UP_Y, h.dir.clone().normalize());
    const bx = new THREE.Vector3(Math.cos(spin), 0, -Math.sin(spin))
      .applyQuaternion(q);
    const bz = new THREE.Vector3(Math.sin(spin), 0, Math.cos(spin))
      .applyQuaternion(q);
    const base = groundPoint(h.dir, -0.03);
    const local = (x, y, z, r, part) => add(base.clone()
      .addScaledVector(bx, x).addScaledVector(h.dir, y)
      .addScaledVector(bz, z), r, 'house',
      { house: h, group: h.group, part });
    for (const x of [-1.62, -0.54, 0.54, 1.62]) {
      for (const z of [-1.18, 0, 1.18]) {
        local(x, 0.75, z, 0.85, 'wall');
        local(x, 1.65, z, 0.85, 'wall');
      }
    }
    for (const x of [-1.2, 0, 1.2]) {
      for (const z of [-0.8, 0, 0.8]) local(x, 2.55, z, 0.72, 'roof');
    }
    for (const x of [-0.7, 0, 0.7]) local(x, 3.0, 0, 0.5, 'roof');
    local(1.25, 3.15, -0.55, 0.58, 'roof'); // chimney and pot
  };
  // Tree model spheres: trunk, canopy, offset second crown.
  const addTree = (dir, s, rot, group, kind, item = null) => {
    const base = groundPoint(dir, 0);
    add(base.clone().addScaledVector(dir, 0.28 * s), 0.17 * s,
      kind, { group, item, part: 'trunk' });
    add(base.clone().addScaledVector(dir, 0.85 * s), 0.47 * s,
      kind, { group, item, part: 'canopy' });
    const q = new THREE.Quaternion().setFromUnitVectors(UP_Y, dir);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(UP_Y, rot || 0));
    add(new THREE.Vector3(0.20, 1.14, 0.10).multiplyScalar(s)
      .applyQuaternion(q).add(base), 0.33 * s, kind,
      { group, item, part: 'canopy' });
  };
  const addLamp = (dir, group) => {
    const base = groundPoint(dir, 0);
    add(base.clone().addScaledVector(dir, 0.45), 0.2, 'lamp',
      { group });
    add(base.clone().addScaledVector(dir, 1.05), 0.22, 'lamp',
      { group });
    add(base.clone().addScaledVector(dir, 1.48), 0.29, 'lamp',
      { group });
  };
  const addStone = (dir, group) => {
    const lift = (group && group.userData.lift) || 0;
    const base = groundPoint(dir, lift);
    add(base.clone().addScaledVector(dir, 0.35), 0.58, 'stone',
      { group });
    add(base.clone().addScaledVector(dir, 0.98), 0.46, 'stone',
      { group });
  };
  const addIslet = (dir, group) => {
    const lift = (group && group.userData.lift) || 0;
    const base = groundPoint(dir, lift);
    add(base.clone().addScaledVector(dir, -0.3), 0.92, 'islet',
      { group });
    add(base.clone().addScaledVector(dir, 0.16), 0.64, 'islet',
      { group });
    add(base.clone().addScaledVector(dir, 0.52), 0.44, 'islet',
      { group });
  };
  const addBare = (dir, group, s) => {
    const base = groundPoint(dir, 0);
    add(base.clone().addScaledVector(dir, 0.45 * s), 0.16 * s,
      'bare', { group, part: 'trunk' });
    add(base.clone().addScaledVector(dir, 1.0 * s), 0.42 * s,
      'bare', { group, part: 'canopy' });
  };

  if (registry.length) {
    for (const entry of registry) {
      if (!entry || !(entry.radius > 0)) continue;
      if (entry.item && entry.item.cleared) continue;
      const centre = entry.centre || entry.center;
      if (isFiniteVec(centre)) {
        add(centre.clone(), entry.radius, entry.kind || 'registered',
          { group: entry.group, house: entry.house, fade: entry.fade,
            item: entry.item });
        continue;
      }
      if (!near(entry.dir)) continue;
      if (S.cameraOccludersOnly) {
        add(Number.isFinite(entry.seaLift)
          ? entry.dir.clone().multiplyScalar(R + SEA + entry.seaLift)
          : groundPoint(entry.dir, entry.lift || 0),
          entry.radius, entry.kind || 'registered',
          { group: entry.group, house: entry.house, fade: entry.fade,
            item: entry.item });
        continue;
      }
      switch (entry.kind) {
        case 'house': {
          const h = entry.house ||
            S.houses.find(x => x.group === entry.group) ||
            S.houses.find(x => x.dir.angleTo(entry.dir) < 0.001);
          if (h) addHouse(h);
          else add(groundPoint(entry.dir, entry.lift || 0),
            entry.radius, 'house', { group: entry.group });
          break;
        }
        case 'tree': {
          const item = entry.item || {};
          addTree(entry.dir, item.scale || entry.radius / 0.54,
            item.rot, entry.group, 'tree', item);
          break;
        }
        case 'pine':
        case 'lush':
        case 'drytree': {
          // Species canopy spheres at their real heights,
          // part canopy so only the crown ghosts.
          const item = entry.item || {};
          const sc = item.scale || 1.6;
          const base = groundPoint(entry.dir, 0);
          add(base.clone().addScaledVector(entry.dir, 0.35 * sc),
            0.16 * sc, entry.kind, { group: entry.group, item,
              part: 'trunk' });
          add(base.clone().addScaledVector(entry.dir,
            (entry.kind === 'pine' ? 1.25 : 0.95) * sc),
            entry.radius,
            entry.kind, { group: entry.group, item,
              part: 'canopy' });
          break;
        }
        case 'planted': {
          const s = entry.radius / 0.54;
          addTree(entry.dir, s,
            (entry.group && entry.group.userData.spin) || 0,
            entry.group, 'planted');
          break;
        }
        case 'bare': {
          const s = (entry.group && entry.group.scale.x) || 2.4;
          addBare(entry.dir, entry.group, s);
          break;
        }
        case 'lamp':
          addLamp(entry.dir, entry.group);
          break;
        case 'stone': {
          const stone = S.stones.find(x => x.group === entry.group);
          if (!stone || !stone.taken) addStone(entry.dir, entry.group);
          break;
        }
        case 'islet':
          addIslet(entry.dir, entry.group);
          break;
        case 'fence':
          // Registered chunks are r0.50 every 0.9 units; the
          // rails are 0.58 tall, so a slimmer sphere keeps the
          // camera off the posts without walling off the path.
          add(groundPoint(entry.dir, entry.lift || 0.32),
            Math.min(entry.radius, 0.36), 'fence',
            { group: entry.group, fade: entry.fade, item: entry.item });
          break;
        default:
          add(Number.isFinite(entry.seaLift)
            ? entry.dir.clone().multiplyScalar(R + SEA + entry.seaLift)
            : groundPoint(entry.dir, entry.lift || 0),
            entry.radius, entry.kind || 'registered',
            { group: entry.group, house: entry.house,
              fade: entry.fade, item: entry.item });
      }
    }
  } else if (!S.cameraOccludersOnly) {
    // No registry: built-in coverage from state lists.
    for (const h of S.houses) if (near(h.dir)) addHouse(h);
    for (const item of S.treeItems || []) {
      if (item.cleared || !near(item.dir)) continue;
      addTree(item.dir, item.scale || 1, item.rot, null, 'tree', item);
    }
    // Other instanced scatter (rocks, bushes, mossy rocks):
    // size from the geometry bounding sphere. Tufts and
    // flowers fall under the radius floor and are skipped;
    // they cannot fill a frame. Entries sharing the tree
    // placement list are already covered above.
    for (const entry of S.instanced || []) {
      if (!entry || entry.items === S.treeItems) continue;
      const geo = entry.mesh && entry.mesh.geometry;
      if (!geo) continue;
      if (!geo.boundingSphere && geo.computeBoundingSphere) {
        geo.computeBoundingSphere();
      }
      const bs = geo.boundingSphere;
      if (!bs || !isFiniteVec(bs.center)) continue;
      for (const item of entry.items || []) {
        if (item.cleared || !near(item.dir)) continue;
        const s = item.scale || 1;
        const radius = bs.radius * s;
        if (radius < 0.24) continue;
        add(groundPoint(item.dir, (item.lift || 0) * s +
          bs.center.y * s), radius, 'scatter', { item });
      }
    }
    for (const lamp of S.lamps || []) {
      if (!near(lamp.dir)) continue;
      const group = (S.placed || [])
        .find(o => o.userData && o.userData.dir === lamp.dir);
      addLamp(lamp.dir, group);
    }
    // Fences: sampled spheres along each run, post height.
    for (const seg of S.fenceSegs || []) {
      if (!seg.a || !seg.b) continue;
      if (!near(seg.a) && !near(seg.b) &&
          !near(slerpDir(seg.a, seg.b, 0.5))) continue;
      const steps = Math.max(1,
        Math.ceil(seg.a.angleTo(seg.b) * R / 0.38));
      for (let i = 0; i <= steps; i++) {
        const dir = slerpDir(seg.a, seg.b, i / steps);
        if (near(dir)) {
          add(groundPoint(dir, 0.34), 0.31, 'fence');
        }
      }
    }
    for (const stone of S.stones || []) {
      if (!stone.taken && near(stone.dir)) {
        addStone(stone.dir, stone.group);
      }
    }
    const islet = (S.colliders || []).find(c => c.kind === 'islet');
    if (islet && near(islet.dir)) {
      const group = (S.placed || []).find(o => o.userData &&
        o.userData.dir && o.userData.dir.angleTo(islet.dir) < 0.001 &&
        o.scale && o.scale.x > 1.1 && o.scale.x < 1.3);
      addIslet(islet.dir, group);
    }
  }

  if (!S.cameraOccludersOnly) {
    // Placed groups the registry does not know: just-planted
    // trees before registration, flower patches, future
    // props. Known shapes get tight spheres; unknown shapes
    // get a cached bounding sphere, capped so one odd prop
    // cannot wall off the village.
    const known = new Set(registryGroups);
    for (const h of S.houses) if (h.group) known.add(h.group);
    for (const stone of S.stones || []) {
      if (stone.group) known.add(stone.group);
    }
    for (const lamp of S.lamps || []) {
      const g = (S.placed || [])
        .find(o => o.userData && o.userData.dir === lamp.dir);
      if (g) known.add(g);
    }
    const isletC = (S.colliders || []).find(c => c.kind === 'islet');
    if (isletC) {
      const g = (S.placed || []).find(o => o.userData &&
        o.userData.dir &&
        o.userData.dir.angleTo(isletC.dir) < 0.001 &&
        o.scale && o.scale.x > 1.1 && o.scale.x < 1.3);
      if (g) known.add(g);
    }
    for (const obj of S.placed || []) {
      if (!obj || known.has(obj) || !obj.userData) continue;
      const dir = obj.userData.dir;
      if (!near(dir)) continue;
      const lift = obj.userData.lift || 0;
      const s = Math.max(0.01, obj.scale ? obj.scale.x : 1);
      const kids = obj.children ? obj.children.length : 0;
      if (kids === 3 && s > 1.2) {
        addTree(dir, s, obj.userData.spin, obj, 'planted');
      } else if (kids >= 5 && s > 1.2) {
        addBare(dir, obj, s);
      } else if (kids === 2) {
        add(groundPoint(dir, lift + 0.3 * s), 0.2 * s, 'flower',
          { group: obj });
      } else {
        const sphere = placedSphere(obj);
        if (sphere) {
          add(groundPoint(dir, lift + sphere.lift), sphere.radius,
            'placed', { group: obj });
        }
      }
    }

    // Boat and dock. Hull spheres along the heading, one for
    // mast and sails. While sailing the boat never fades (he
    // is in it) and the containing-target exemption covers
    // the hull; moored, it fades like any other group. The
    // dock group is not exposed in state, so one sphere
    // stands in until the registry provides the real thing.
    if (boat.group && boat.group.visible && near(boat.dir)) {
      const base = boat.dir.clone().multiplyScalar(R + SEA);
      const side = new THREE.Vector3()
        .crossVectors(boat.dir, boat.heading).normalize();
      const fade = false;
      for (const along of [-0.9, 0, 0.9]) {
        add(base.clone().addScaledVector(boat.heading, along)
          .addScaledVector(boat.dir, 0.35), 0.62, 'boat',
          { group: boat.group, fade, part: 'hull' });
      }
      add(base.clone().addScaledVector(boat.heading, 0.25)
        .addScaledVector(side, 0.2)
        .addScaledVector(boat.dir, 1.3), 0.85, 'boat-sail',
        { group: boat.group, fade, part: 'sail' });
    }
    if (S.dockDir && near(S.dockDir)) {
      add(S.dockDir.clone().multiplyScalar(R + SEA + 0.35),
        0.95, 'dock');
    }
  }

  return out;
}

// Cached bounding sphere for an unknown placed group, as lift
// above its seat plus radius. Recomputed when the scale has
// moved (planting pop-in). Null where Box3 is unavailable.
const placedSphereCache = new WeakMap();
function placedSphere(obj) {
  if (typeof THREE.Box3 !== 'function') return null;
  const s = obj.scale ? obj.scale.x : 1;
  const hit = placedSphereCache.get(obj);
  if (hit && Math.abs(hit.scale - s) < 0.05) return hit;
  try {
    const box = new THREE.Box3().setFromObject(obj);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    if (!isFiniteVec(sphere.center) || !(sphere.radius > 0)) {
      return null;
    }
    const base = obj.position || new THREE.Vector3();
    const entry = { scale: s,
      lift: Math.max(0, sphere.center.distanceTo(base) * 0.7),
      radius: Math.min(2.2, sphere.radius) };
    placedSphereCache.set(obj, entry);
    return entry;
  } catch (e) {
    return null;
  }
}

// Terrain as an occluder: the camera point and the whole view
// segment stay above ground and sea. The chord between target
// and a low camera dips toward the planet centre, so a hill
// between them is a real blocker, not just the end point.
function cameraFloorRadius(dir) {
  return Math.max(R + 1.35, R + Math.max(heightAt(dir), SEA) + 0.55);
}
function cameraPointClear(pos) {
  if (!isFiniteVec(pos) || pos.lengthSq() < 1e-6) return false;
  return pos.length() >= cameraFloorRadius(pos.clone().normalize());
}
function cameraSegmentClear(target, pos) {
  const dist = target.distanceTo(pos);
  const steps = Math.max(4, Math.min(16, Math.ceil(dist / 0.7)));
  const p = new THREE.Vector3();
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (t < 0.12) continue; // right at the traveller
    p.copy(target).lerp(pos, t);
    if (p.length() < cameraFloorRadius(p.clone().normalize()) - 0.18) {
      return false;
    }
  }
  return true;
}
function liftCameraPoint(pos) {
  if (pos.lengthSq() < 1e-6) return pos;
  const floor = cameraFloorRadius(pos.clone().normalize());
  if (pos.length() < floor) pos.setLength(floor);
  return pos;
}

// Fading any occluder group between camera and traveller,
// not houses only. Materials shared with another group (lamp
// poles share the fence material) are cloned per mesh before
// fading, or the whole fence run would go ghost with one
// lamp. Materials already part-transparent (smoke, halos)
// keep their own opacity rules and are left alone.
const fadeState = new WeakMap(); // group -> current fade 0..1
const fadedGroups = new Set();   // groups not at full opacity
let sharedMats = null;
let sharedMatsPlacedCount = -1;
function refreshSharedMats() {
  if (sharedMats && sharedMatsPlacedCount ===
      (S.placed || []).length + (S.fenceGroups || []).length +
      (S.clouds || []).length) {
    return;
  }
  sharedMats = new Set();
  // A material used by several meshes of the same group is
  // fine to fade as one. Only cross-group sharing is a
  // problem, and mesh count is the cheap proxy: house roof
  // tiers share one material inside one house. So mark a
  // material shared only when another top-level group also
  // uses it.
  const owner = new Map();
  const scanOwner = group => {
    if (!group || !group.traverse) return;
    group.traverse(o => {
      if (!o.material) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (owner.has(m) && owner.get(m) !== group) {
          sharedMats.add(m);
        } else {
          owner.set(m, group);
        }
      }
    });
  };
  for (const obj of S.placed || []) scanOwner(obj);
  for (const obj of S.fenceGroups || []) scanOwner(obj);
  for (const obj of S.clouds || []) scanOwner(obj);
  if (boat.group) scanOwner(boat.group);
  sharedMatsPlacedCount = (S.placed || []).length +
    (S.fenceGroups || []).length + (S.clouds || []).length;
}
function applyGroupFade(group, fade, part = null) {
  if (!group || !group.traverse) return;
  refreshSharedMats();
  group.traverse(o => {
    if (!o.material) return;
    // Canopy only. Every other mesh stays solid.
    if (part !== 'canopy' || o.userData.fadePart !== 'canopy') return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map(m => {
      if (sharedMats.has(m) && m.clone) {
        const clone = m.clone();
        clone.userData = { ...(m.userData || {}) };
        return clone;
      }
      return m;
    });
    if (next.some((m, i) => m !== mats[i])) {
      o.material = Array.isArray(o.material) ? next : next[0];
    }
    for (const m of next) {
      if (!m.userData) m.userData = {};
      if (m.userData.noFade) continue; // smoke, halos, cloud shadow
      if (m.userData.baseOpacity === undefined) {
        m.userData.baseOpacity = Number.isFinite(m.opacity)
          ? m.opacity : 1;
        m.userData.baseTransparent = m.transparent;
        m.userData.baseSide = m.side;
      }
      m.transparent = fade < 0.99 || m.userData.baseTransparent;
      m.opacity = m.userData.baseOpacity * fade;
      m.depthWrite = fade >= 0.99;
      // Ghost shell from inside too: no black hollow wall or
      // canopy when the fixed camera sits in the geometry.
      m.side = fade < 0.99 ? THREE.DoubleSide : m.userData.baseSide;
    }
  });
}
function applyItemFade(item, fade, part = null) {
  if (!item || !item.fadeMeshes) return;
  if (part !== 'canopy') return;
  const meshes = item.canopyFadeMeshes || [];
  for (const mesh of meshes) {
    const attr = mesh && mesh.userData && mesh.userData.fadeAttr;
    if (!attr || !attr.array || item.index >= attr.array.length) continue;
    attr.array[item.index] = fade;
    attr.needsUpdate = true;
  }
}
// A fade target is a group/item, or a part of one in the
// canopy variant: { source, part } wrappers, cached so the
// same wrapper is the Map key every frame.
const fadePartWrappers = new WeakMap();
function fadePartKey(source, part) {
  if (!source || !part) return source;
  let byPart = fadePartWrappers.get(source);
  if (!byPart) { byPart = {}; fadePartWrappers.set(source, byPart); }
  if (!byPart[part]) byPart[part] = { source, part };
  return byPart[part];
}
function setGroupFade(group, fade) {
  if (!group) return;
  const current = fadeState.get(group);
  if (current !== undefined && Math.abs(current - fade) < 0.01) return;
  fadeState.set(group, fade);
  if (fade < 0.99) fadedGroups.add(group);
  else fadedGroups.delete(group);
  const source = group.source || group;
  if (source.fadeMeshes) applyItemFade(source, fade, group.part);
  else applyGroupFade(source, fade, group.part);
}
// Kept name: house fade is the group fade with house bookkeeping.
function setHouseFade(house, fade) {
  if (!house || !house.group) return;
  house.fade = fade;
  setGroupFade(house.group, fade);
}
// Ease every faded group or instanced item toward its target.
// Targets are a Map of group/item to opacity. Anything faded
// last frame and absent now eases back to full. dt 0 snaps,
// for spawn framing. Rate 7/s is quick enough to clear the
// view before he walks into the prop, slow enough not to pop.
function updateOccluderFades(targets, dt) {
  const all = new Map(targets);
  for (const group of fadedGroups) {
    if (!all.has(group)) all.set(group, 1);
  }
  const k = dt > 0 ? 1 - Math.exp(-dt * 7) : 1;
  for (const [group, want] of all) {
    const current = fadeState.get(group) ?? 1;
    const next = current + (want - current) * k;
    const settled = Math.abs(next - want) < 0.015 ? want : next;
    const house = S.houses.find(h => h.group ===
      (group.source || group));
    if (house) setHouseFade(house, settled);
    else setGroupFade(group, settled);
  }
}
function fadeKey(b) {
  if (!b || b.part !== 'canopy') return null;
  const source = (b.item && b.item.fadeMeshes) ? b.item : b.group;
  return source ? fadePartKey(source, 'canopy') : null;
}
// Between-camera ghosts plus weaker ahead-cone ghosts. Pull
// comparison keeps its old between-only 0.22 behaviour.
function fadeTargetsFor(target, pos, blockers, axis) {
  const targets = new Map();
  const put = (b, opacity) => {
    if (!b || b.fade === false || opacity >= 1) return;
    const key = fadeKey(b);
    if (!key) return;
    targets.set(key, Math.min(targets.get(key) ?? 1, opacity));
  };
  // Directly covering: sphere centre close to the view line
  // itself, not just crossing its edge in the foreground.
  const directCover = b => {
    if (!b.centre) return false;
    const ray = pos.clone().sub(target);
    const full = ray.length();
    if (!(full > 0.001)) return false;
    const rel = b.centre.clone().sub(target);
    const along = rel.dot(ray) / full;
    const perp = Math.sqrt(Math.max(0,
      rel.lengthSq() - along * along));
    return along > -0.5 && along < full &&
      perp < Math.max(0.42, b.radius * 0.45);
  };
  // Inflated spheres for fade detection: canopy geometry is
  // wider than its blocker sphere, and a camera inside the
  // leaves may miss the exact segment while the frame fills.
  const inflated = blockers.map(b =>
    ({ ...b, radius: b.radius * 1.35 + 0.28 }));
  for (const b of segmentBlockers(target, pos, inflated)) {
    put(b, fadeOpacityForBlocker(b, 'between'));
  }
  for (const b of blockers) {
    if (b.centre && pos.distanceTo(b.centre) < b.radius + 0.85) {
      put(b, fadeOpacityForBlocker(b, 'between'));
    }
  }
  if (axis) {
    for (const b of aheadConeBlockers(target, axis, renderDirNow(), blockers)) {
      put(b, fadeOpacityForBlocker(b, 'ahead'));
    }
  }
  return targets;
}

function cameraDesired(dt = 0) {
  const want = framingNow();
  if (!camFrame || !(dt > 0)) camFrame = { ...want };
  else {
    const k = 1 - Math.exp(-dt * 2.2);
    for (const key of ['dist', 'pitch', 'targetH', 'yawOffset']) {
      camFrame[key] += (want[key] - camFrame[key]) * k;
    }
  }
  const frame = camFrame;
  S.camPitch = THREE.MathUtils.clamp(S.camPitch,
    CAM_PITCH_MIN, CAM_PITCH_MAX);
  S.camZoom = THREE.MathUtils.clamp(
    Number.isFinite(S.camZoom) ? S.camZoom : 1, 0.42, 1.75);
  // Drag pitch is an offset from the context pitch, so village
  // and boat lift without fighting the player's chosen angle.
  const pitch = THREE.MathUtils.clamp(
    frame.pitch + (S.camPitch - CAM_PITCH_DEFAULT),
    CAM_PITCH_MIN, CAM_PITCH_MAX);
  const dist = THREE.MathUtils.clamp(frame.dist * S.camZoom,
    CAM_DIST_MIN, CAM_DIST_MAX + 3);
  const up = renderDirNow();
  // Camera heading, 31 Dec 2026. Parallel transported as he
  // walks (character.js), dragged by the player (camYaw),
  // and auto-followed behind his heading in the tangent
  // frame so the screen moves the way he is looking. The
  // round frame alone left the camera independent, which
  // read as the screen going a different way from his face
  // after any strafe, S turn or drag. Follow turns only the
  // bearing about radial up, so pitch, distance and horizon
  // roll stay exact, and the wish anchor in input.js keeps
  // a held input straight while the view swings. Dragging
  // overrides for a grace period, then it eases back.
  // Sailing keeps its own framing.
  if (!S.camHeading || S.camHeading.lengthSq() < 1e-8) {
    S.camHeading = char.heading.clone();
  }
  S.camHeading.addScaledVector(up, -S.camHeading.dot(up));
  if (S.camHeading.lengthSq() < 1e-8) {
    S.camHeading.copy(char.heading);
  } else S.camHeading.normalize();
  if (dt > 0) {
    S.camOverrideT = Math.max(0, (S.camOverrideT || 0) - dt);
    if (ROUND_MOVEMENT && cameraFollowActive({
        overrideT: S.camOverrideT, sailing: S.sailing })) {
      const moving = (char.speedFrac || 0) > 0.12;
      const followed = followCameraFrame(S.camHeading,
        S.camYaw, char.heading, up, dt, moving
          ? { rate: CAM_FOLLOW_RATE, cap: CAM_FOLLOW_CAP }
          : { rate: CAM_FOLLOW_IDLE_RATE,
              cap: CAM_FOLLOW_IDLE_CAP });
      S.camYaw = followed.camYaw;
    } else if (!ROUND_MOVEMENT) {
      // Current compare only: the old gated align, kept so
      // ?movement=current still shows the previous faults.
      const follow = moveTuning().camFollow;
      const gate = cameraFollowGate({
        inputForward: char.inputForward || 0,
        camYaw: S.camYaw || 0,
        headingDotCam: char.heading.dot(S.camHeading),
        speedFrac: char.speedFrac || 0
      });
      if (gate > 0.001) {
        turnTowardTangent(S.camHeading, char.heading, up, dt,
          follow * gate, follow * gate);
      }
    }
  }
  const back = S.camHeading.clone().negate()
    .applyAxisAngle(up, S.camYaw + frame.yawOffset);
  const offset = ROUND_MOVEMENT
    ? cameraOffsetInFrame(tangentFrame(up, S.camHeading),
        S.camYaw + frame.yawOffset, pitch, 1)
    : back.multiplyScalar(Math.cos(pitch))
        .addScaledVector(up, Math.sin(pitch)).normalize();
  const target = cameraTarget(frame);
  camTargetPos = target;
  const desired = target.clone().addScaledVector(offset, dist);
  camBlockers = cameraBlockers(dist);
  // Ahead axis: where he faces blended with where the camera
  // looks, so dragging the view ghosts that way too.
  const viewForward = back.clone().negate();
  const axis = (char.renderHeading || char.heading).clone()
    .add(viewForward);
  if (axis.lengthSq() < 1e-6) axis.copy(viewForward);
  axis.normalize();

  // No occlusion pull-in or swing correction. Desired is the
  // fixed wide distance and pitch from the interpolated
  // traveller; updateCamera eases the actual camera toward it
  // on the same clock. Tree canopy in the way ghosts instead
  // of moving the view. Terrain is the one exception: lift
  // radially if a dragged-low camera would sit under a hill,
  // never pull in.
  liftCameraPoint(desired);
  camDesiredDir = desired.clone().sub(target).normalize();
  camFadeTargets = fadeTargetsFor(target, desired, camBlockers, axis);
  if (!(dt > 0)) updateOccluderFades(camFadeTargets, 0);
  return desired;
}
// Frame the character at spawn with zero spring velocity, so
// the first seconds do not swing in from somewhere else. Spawn
// and new planet also reset yaw, pitch and zoom, or a dragged
// camera from the last planet opens the next one backwards.
export function snapCamera() {
  S.camYaw = 0;
  S.camPitch = CAM_PITCH_DEFAULT;
  S.camDist = CAM_DIST_DEFAULT;
  S.camZoom = 1;
  camFrame = null;
  camDesiredDir = null;
  S.camHeading = null;
  S.camOverrideT = 0;
  S.inputHeading = null;
  S.inputWasActive = false;
  for (const group of [...fadedGroups]) setGroupFade(group, 1);
  fadedGroups.clear();
  sharedMats = null;
  sharedMatsPlacedCount = -1;
  camPos.copy(cameraDesired(0));
  camVel.set(0, 0, 0);
  camUp.copy(renderDirNow());
  camReady = true;
  if (S.camera) {
    S.camera.position.copy(camPos);
    S.camera.up.copy(camUp);
    S.camera.lookAt(cameraTarget(framingNow()));
  }
}
export function updateCamera(dt, time, alpha = 1) {
  const frame = framingNow();
  const target = cameraTarget(frame);
  const desired = cameraDesired(dt);
  if (!camReady || !isFiniteVec(camPos) || !isFiniteVec(camVel) ||
      !isFiniteVec(desired) || !Number.isFinite(dt)) {
    snapCamera();
    return;
  }
  // Smoothed follow on the interpolation clock: desired comes
  // from the render-interpolated traveller (alpha, applied in
  // placeCharacter), and the camera eases toward it instead
  // of copying it rigidly, so physics quantisation and
  // terrain bumps do not transmit. Distance and pitch still
  // cannot jitter from blockers: nothing recalculates them.
  // A teleport-sized gap snaps instead of swooping.
  if (!(dt > 0) || camPos.distanceTo(desired) > 2.5 ||
      ROUND_MOVEMENT) {
    // Exact offset in the tangent frame. Desired already
    // comes from the render-interpolated traveller, so it is
    // smooth; lerping toward it in world space cut the chord
    // as the frame rotated round the ball, shrinking and
    // lagging the framing by an amount that varied with
    // direction of travel.
    camPos.copy(desired);
  } else {
    camPos.lerp(desired, 1 - Math.exp(-dt * CAMERA_SMOOTH_RATE));
  }
  camVel.set(0, 0, 0);
  updateOccluderFades(camFadeTargets, dt);
  S.camera.position.copy(camPos);
  if (ROUND_MOVEMENT) camUp.copy(renderDirNow());
  else slerpUnit(camUp, renderDirNow(),
    1 - Math.exp(-dt * 8), camUp);
  if (!isFiniteVec(camUp) || camUp.lengthSq() < 0.5) {
    camUp.copy(renderDirNow());
  }
  S.camera.up.copy(camUp);
  S.camera.lookAt(target);
}

// Day and night from one number: how much the character direction
// faces the S.sun. Positive is day, negative is night, near zero is
// dusk. Sky, lights, stars, windows and UI all read the same value.

// Landmark animation, registered by explore.js in
// S.landmarkAnims: lighthouse beam turning at night,
// waterfall ribbons scrolling, fireflies, crystal sparkle,
// mist and foam breathing, dock lantern. Emissive and
// additive fakes only, no point lights. Loop only, no
// allocations per frame.
export function updateLandmarkAnims(glow, t) {
  for (const anim of S.landmarkAnims || []) {
    const nightHere = anim.dir ? glow(anim.dir) : 0;
    switch (anim.type) {
      case 'beam':
        if (anim.group) {
          anim.group.rotation.y = t * 0.45 + (anim.phase || 0);
          anim.group.visible = nightHere > 0.04;
        }
        if (anim.mat) anim.mat.opacity = nightHere * 0.30;
        break;
      case 'lamp':
        if (anim.mat) {
          anim.mat.emissiveIntensity = 0.25 + nightHere * 1.7;
        }
        if (anim.halo) anim.halo.opacity = nightHere * 0.34;
        break;
      case 'fireflies':
        if (anim.mat) {
          anim.mat.opacity = nightHere *
            (0.55 + 0.35 * Math.sin(t * 2.1 + (anim.phase || 0)));
        }
        if (anim.group) anim.group.rotation.y = t * 0.07;
        break;
      case 'sparkle':
        if (anim.mat) {
          anim.mat.opacity = 0.35 + 0.45 *
            Math.abs(Math.sin(t * 1.7 + (anim.phase || 0)));
        }
        break;
      case 'fall':
        if (anim.mat && anim.mat.uniforms) {
          anim.mat.uniforms.uTime.value = t;
        }
        break;
      case 'mist':
        if (anim.mat) {
          anim.mat.opacity = (anim.base || 0.3) *
            (0.75 + 0.25 * Math.sin(t * 0.9 + (anim.phase || 0)));
        }
        if (anim.mesh) {
          const sc = 1 + 0.08 * Math.sin(t * 0.7 +
            (anim.phase || 0));
          anim.mesh.scale.set(sc, 1, sc);
        }
        break;
      case 'flag':
        if (anim.mesh) {
          anim.mesh.rotation.y = Math.sin(t * 2.4) * 0.28;
        }
        break;
    }
  }
}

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
  // Local biome air: lush mist thickens the fog, cold
  // pales it, dry warms and thins it. Weights are smooth
  // as he walks, so the air changes over a border crossing,
  // never in a step. Ocean fog follows the same density.
  const localBiome = S.noise ? biomeAt(char.dir) : null;
  const bw = biomeWeights(localBiome);
  if (S.scene.fog) {
    S.scene.fog.color.copy(srgb(sky.fog));
    S.scene.fog.color.lerp(_fogCold, bw.cold * 0.35 * day);
    S.scene.fog.color.lerp(_fogDry, bw.dry * 0.30 * day);
    S.scene.fog.color.lerp(_fogLush, bw.lush * 0.28 * day);
    S.scene.fog.density = FOG_DENSITY *
      (1 + bw.lush * 0.55 + bw.cold * 0.28 - bw.dry * 0.16);
  }
  if (S.scene.background) S.scene.background.copy(srgb(sky.horizon));
  S.sun.intensity = sky.sunIntensity;
  S.sun.color.copy(srgb(sky.sunColour));
  if (S.moon) S.moon.intensity = sky.moonIntensity;
  if (S.fill) S.fill.intensity = sky.fillIntensity;
  S.hemi.intensity = sky.hemiIntensity;
  S.hemi.color.copy(srgb(sky.hemiSky));
  S.hemi.groundColor.copy(srgb(sky.hemiGround));
  S.hemi.groundColor.lerp(_fogDry, bw.dry * 0.22 * day);
  S.hemi.groundColor.lerp(_fogCold, bw.cold * 0.22 * day);
  if (S.cloudMats) {
    S.cloudMats.top.color.copy(srgb(sky.cloud));
    S.cloudMats.low.color.copy(srgb(sky.cloudLow));
    for (const cloud of S.clouds || []) {
      if (!cloud.userData.mats) continue;
      cloud.userData.mats.top.color.copy(srgb(sky.cloud));
      cloud.userData.mats.low.color.copy(srgb(sky.cloudLow));
    }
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
    u.uFogColour.value.copy(S.scene.fog
      ? S.scene.fog.color : srgb(sky.fog));
    if (S.scene.fog) u.uFogDensity.value = S.scene.fog.density;
  }
  updateBiomeParticles(night, performance.now());
  updateLandmarkAnims(glow, performance.now() * 0.001);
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
