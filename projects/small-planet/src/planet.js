// planet.js: terrain maths and mesh, ocean, foam, clouds, sky.
// Height is a pure function of direction; everything else asks here.
// Does not own the character, boat, tools or settlement objects.
import * as THREE from 'three';
import { R, SEA, SUN_DIR, COL } from './config.js';
import { S } from './state.js';
import { mulberry32 } from './noise.js';
import { boat } from './boat.js';
import { char } from './character.js';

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
  let c;
  if (h < SEA + 0.10) c = COL.sand.clone();
  else if (h > 1.05) c = COL.snow.clone();
  else if (slope > 0.55 || h > 0.82) c = COL.rock.clone();
  else c = COL.grassA.clone().lerp(COL.grassB, jitter);
  if (h < SEA - 0.25) c.lerp(COL.ocean, 0.45);   // seabed tint
  return c;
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
// Ocean: custom shader, vertices bob along their normal and the
// fragment mixes two flat teals by a moving band pattern. No
// textures, just sines of position and time.
S.oceanMat = new THREE.ShaderMaterial({
  transparent: true,
  uniforms: {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color('#2E6E7E') },
    uLight: { value: new THREE.Color('#4E97A6') },
    uSun: { value: SUN_DIR },
    uDay: { value: 1 }
  },
  vertexShader: `
    uniform float uTime;
    varying vec3 vDir; varying float vWave;
    void main() {
      vDir = normalize(position);
      float w = sin(position.x * 2.1 + uTime * 1.4)
              + sin(position.y * 2.7 - uTime * 1.1)
              + sin(position.z * 1.8 + uTime * 0.9);
      vWave = w / 3.0;
      vec3 p = position + vDir * w * 0.022;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: `
    uniform vec3 uDeep; uniform vec3 uLight; uniform vec3 uSun;
    uniform float uDay;
    varying vec3 vDir; varying float vWave;
    void main() {
      float band = smoothstep(0.25, 0.75, vWave * 0.5 + 0.5);
      vec3 c = mix(uDeep, uLight, band * 0.55);
      float day = clamp(dot(vDir, uSun) * 0.5 + 0.72, 0.42, 1.0);
      gl_FragColor = vec4(c * day * (0.62 + 0.38 * uDay), 0.94);
    }`
});
const ocean = new THREE.Mesh(
  new THREE.SphereGeometry(R + SEA + 0.02, 96, 64), S.oceanMat);
S.world.add(ocean);

// Foam ring: small white discs sampled where S.terrain height is
// near sea level. One S.instanced mesh, opacity pulses in the loop.
const foamGeo = new THREE.CircleGeometry(0.16, 8);
foamGeo.rotateX(-Math.PI / 2);
const foamMat = new THREE.MeshBasicMaterial({
  color: '#F3EFE6', transparent: true, opacity: 0.55, depthWrite: false });
S.foam = new THREE.InstancedMesh(foamGeo, foamMat, 320);
let foamCount = 0, foamGuard = 0;
while (foamCount < 320 && foamGuard++ < 20000) {
  const dir = randomDir();
  if (Math.abs(heightAt(dir) - SEA) > 0.05) continue;
  _q.setFromUnitVectors(UP_Y, dir);
  _s.setScalar(0.7 + S.rand() * 1.1);
  _m.compose(dir.clone().multiplyScalar(R + SEA + 0.045), _q, _s);
  S.foam.setMatrixAt(foamCount++, _m);
}
S.foam.count = foamCount;
S.world.add(S.foam);

}

export function buildClouds() {
// Clouds: flattened sphere clusters drifting above the surface.
const cloudMat = new THREE.MeshStandardMaterial({
  color: '#FFFFFF', flatShading: true, roughness: 1, transparent: true, opacity: 0.92 });
for (let i = 0; i < 9; i++) {
  const g = new THREE.Group();
  const n = 3 + Math.floor(S.rand() * 3);
  for (let k = 0; k < n; k++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + S.rand() * 0.5, 0), cloudMat);
    puff.position.set(k * 0.7 - n * 0.35, S.rand() * 0.2, S.rand() * 0.4 - 0.2);
    puff.scale.y = 0.55;
    g.add(puff);
  }
  const dir = randomDir();
  g.position.copy(dir).multiplyScalar(R + 2.4 + S.rand() * 0.8);
  alignToNormal(g, dir);
  const blob = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 18),
    new THREE.MeshBasicMaterial({
      color: '#1A1714', transparent: true, opacity: 0.13, depthWrite: false }));
  blob.geometry.rotateX(-Math.PI / 2);
  S.world.add(blob);
  g.userData.blob = blob;
  g.userData.axis = randomDir();
  g.userData.speed = 0.008 + S.rand() * 0.012;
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
    color: colour, size, transparent: true, opacity: 0, depthWrite: false });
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
      color: colour, transparent: true, opacity: haloOpacity, depthWrite: false }));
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
export function initSky() {
  stars = makePoints(900, () => 90, '#F3EFE6', 0.55);
  fireflies = makePoints(140, r => R + 0.4 + r() * 0.9, '#FFD98A', 0.09);
  sunDisc = makeDisc(SUN_DIR, '#FFDF9E', 3.2, 0.22);
  moonDisc = makeDisc(SUN_DIR.clone().negate(), '#E8E4D8', 2.2, 0.12);
}

/* ---------- S.camera and sky ---------- */

const skyDay = new THREE.Color('#E8EFEA');
const skyDusk = new THREE.Color('#EBC9A3');
const skyNight = new THREE.Color('#22304A');
const camUp = new THREE.Vector3(0, 1, 0);
const hemiDaySky = new THREE.Color('#EAF2EE');
const hemiNightSky = new THREE.Color('#8FA3C8');
const hemiDayGround = new THREE.Color('#8A7A5F');
const hemiNightGround = new THREE.Color('#4A5468');

export function updateCamera(dt, time) {
  if (!S.interacted) {
    // Idle: slow orbit showing the whole planet. Stops for good
    // on first input, then the follow S.camera takes over.
    S.idleAngle += dt * 0.07;
    const dist = window.innerWidth < 640 ? 34 : 27;
    S.camera.position.set(
      Math.sin(S.idleAngle) * dist * 0.82,
      9 + Math.sin(time * 0.0002) * 1.5,
      Math.cos(S.idleAngle) * dist * 0.82);
    camUp.lerp(UP_Y, 1 - Math.exp(-dt * 3)).normalize();
    S.camera.up.copy(camUp);
    S.camera.lookAt(0, 0, 0);
    return;
  }
  const up = char.dir;
  const back = char.heading.clone().negate()
    .applyAxisAngle(up, S.camYaw);
  const offset = back.multiplyScalar(Math.cos(S.camPitch))
    .addScaledVector(up, Math.sin(S.camPitch));
  const groundR = R + Math.max(heightAt(char.dir), SEA);
  const target = up.clone().multiplyScalar(groundR + 0.7);
  const desired = target.clone().addScaledVector(offset, S.camDist);
  // Never let the S.camera sink into the planet.
  if (desired.length() < R + 1.6) desired.setLength(R + 1.6);
  S.camera.position.lerp(desired, 1 - Math.exp(-dt * 6));
  camUp.lerp(up, 1 - Math.exp(-dt * 5)).normalize();
  S.camera.up.copy(camUp);
  S.camera.lookAt(target);
}

// Day and night from one number: how much the character direction
// faces the S.sun. Positive is day, negative is night, near zero is
// dusk. Sky, lights, stars, windows and UI all read the same value.
export function updateSky() {
  const sunFace = char.dir.dot(SUN_DIR);
  // One smooth day factor and a dusk band centred on the horizon.
  // Everything lerps from these, so there is no switch anywhere:
  // walking through dusk takes as long as walking through it.
  const day = THREE.MathUtils.smoothstep(sunFace, -0.28, 0.38);
  const night = 1 - day;
  const dusk = Math.exp(-Math.pow(sunFace / 0.20, 2));
  const sky = skyNight.clone().lerp(skyDay, day).lerp(skyDusk, dusk * 0.45);
  S.scene.background.copy(sky);
  S.sun.intensity = 0.35 + day * 2.25;
  if (S.moon) S.moon.intensity = night * 1.05;
  S.hemi.intensity = 0.72 + day * 0.16;
  S.hemi.color.copy(hemiNightSky).lerp(hemiDaySky, day);
  S.hemi.groundColor.copy(hemiNightGround).lerp(hemiDayGround, day);
  stars.material.opacity = Math.pow(night, 1.6) * 0.95;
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
    lamp.bulbMat.emissiveIntensity = glow(lamp.dir) * 1.6;
  }
  if (boat.group) {
    const boatNight = glow(boat.dir);
    boat.group.userData.lanternMat.emissiveIntensity = boatNight * 1.5;
    if (boat.group.userData.lanternLight) {
      boat.group.userData.lanternLight.intensity = boatNight * 2.2;
    }
  }
  if (S.oceanMat) S.oceanMat.uniforms.uDay.value = day;
  S.foamDay = 0.35 + 0.65 * day;
  document.body.classList.toggle('night', night > 0.55);
  return night;
}
