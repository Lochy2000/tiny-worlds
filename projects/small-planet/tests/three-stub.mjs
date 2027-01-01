// three-stub.mjs: just enough of three.js for the harness to run
// the real game modules in Node. Vectors, quaternions and colours
// are real maths. Scene objects are inert bags with the fields the
// modules touch. Nothing renders.

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  setScalar(s) { this.x = s; this.y = s; this.z = s; return this; }
  copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
  sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
  negate() { return this.multiplyScalar(-1); }
  multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
  addScaledVector(v, s) {
    this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this;
  }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) {
    const { x, y, z } = this;
    this.x = y * v.z - z * v.y;
    this.y = z * v.x - x * v.z;
    this.z = x * v.y - y * v.x;
    return this;
  }
  crossVectors(a, b) {
    this.x = a.y * b.z - a.z * b.y;
    this.y = a.z * b.x - a.x * b.z;
    this.z = a.x * b.y - a.y * b.x;
    return this;
  }
  length() { return Math.hypot(this.x, this.y, this.z); }
  lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; }
  normalize() {
    const l = this.length() || 1;
    return this.multiplyScalar(1 / l);
  }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  angleTo(v) {
    const d = this.dot(v) / (this.length() * v.length() || 1);
    return Math.acos(Math.min(1, Math.max(-1, d)));
  }
  distanceTo(v) {
    return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z);
  }
  lerp(v, t) {
    this.x += (v.x - this.x) * t;
    this.y += (v.y - this.y) * t;
    this.z += (v.z - this.z) * t;
    return this;
  }
  applyQuaternion(q) {
    const { x, y, z } = this;
    const ix = q.w * x + q.y * z - q.z * y;
    const iy = q.w * y + q.z * x - q.x * z;
    const iz = q.w * z + q.x * y - q.y * x;
    const iw = -q.x * x - q.y * y - q.z * z;
    this.x = ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y;
    this.y = iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z;
    this.z = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x;
    return this;
  }
  applyAxisAngle(axis, angle) {
    return this.applyQuaternion(
      new Quaternion().setFromAxisAngle(axis, angle));
  }
}

export class Vector2 {
  constructor(x = 0, y = 0) { this.x = x; this.y = y; }
  set(x, y) { this.x = x; this.y = y; return this; }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x; this.y = y; this.z = z; this.w = w;
  }
  setFromAxisAngle(axis, angle) {
    const s = Math.sin(angle / 2);
    this.x = axis.x * s; this.y = axis.y * s; this.z = axis.z * s;
    this.w = Math.cos(angle / 2);
    return this;
  }
  setFromUnitVectors(a, b) {
    const r = a.dot(b) + 1;
    if (r < 1e-8) {
      this.x = Math.abs(a.x) > Math.abs(a.z) ? -a.y : 0;
      this.y = Math.abs(a.x) > Math.abs(a.z) ? a.x : -a.z;
      this.z = Math.abs(a.x) > Math.abs(a.z) ? 0 : a.y;
      this.w = 0;
    } else {
      this.x = a.y * b.z - a.z * b.y;
      this.y = a.z * b.x - a.x * b.z;
      this.z = a.x * b.y - a.y * b.x;
      this.w = r;
    }
    const l = Math.hypot(this.x, this.y, this.z, this.w) || 1;
    this.x /= l; this.y /= l; this.z /= l; this.w /= l;
    return this;
  }
  multiply(q) {
    const { x, y, z, w } = this;
    this.x = w * q.x + x * q.w + y * q.z - z * q.y;
    this.y = w * q.y - x * q.z + y * q.w + z * q.x;
    this.z = w * q.z + x * q.y - y * q.x + z * q.w;
    this.w = w * q.w - x * q.x - y * q.y - z * q.z;
    return this;
  }
  copy(q) { this.x = q.x; this.y = q.y; this.z = q.z; this.w = q.w; return this; }
  setFromRotationMatrix() { return this; }
}

export class Color {
  constructor(hex) {
    this.r = 1; this.g = 1; this.b = 1;
    if (typeof hex === 'string') {
      const n = parseInt(hex.slice(1), 16);
      this.r = ((n >> 16) & 255) / 255;
      this.g = ((n >> 8) & 255) / 255;
      this.b = (n & 255) / 255;
    }
  }
  setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { const c = new Color(); return c.copy(this); }
  lerp(c, t) {
    this.r += (c.r - this.r) * t;
    this.g += (c.g - this.g) * t;
    this.b += (c.b - this.b) * t;
    return this;
  }
}

export const MathUtils = {
  clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  smoothstep: (x, lo, hi) => {
    const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    return t * t * (3 - 2 * t);
  }
};

export class Matrix4 {
  constructor() { this.elements = new Array(16).fill(0); }
  makeBasis() { return this; }
  compose(position, quaternion, scale) {
    this.elements[0] = scale.x;
    this.elements[5] = scale.y;
    this.elements[10] = scale.z;
    return this;
  }
  setFromMatrix4() { return this; }
}

// Inert scene objects: fields the modules read or write, no more.
class Obj {
  constructor() {
    this.children = [];
    this.position = new Vector3();
    this.scale = new Vector3(1, 1, 1);
    this.scale.setScalar = s => { this.scale.set(s, s, s); };
    this.rotation = { x: 0, y: 0, z: 0,
      set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    this.quaternion = new Quaternion();
    this.userData = {};
    this.visible = true;
    this.material = { opacity: 1, emissiveIntensity: 0, dispose() {} };
    this.geometry = {
      attributes: {
        position: {
          count: 0, needsUpdate: false,
          getY: () => 0, setY() {}, setXYZ() {}
        },
        color: { setXYZ() {}, needsUpdate: false }
      },
      rotateX() {}, rotateY() {}, scale() {}, translate() {},
      computeVertexNormals() {}, dispose() {},
      setAttribute() {}, setIndex() {}
    };
  }
  clone() {
    const c = new this.constructor(this.geometry, this.material);
    c.position.copy(this.position);
    c.scale.copy(this.scale);
    c.name = this.name;
    return c;
  }
  add(...objs) {
    for (const o of objs) { o.parent = this; this.children.push(o); }
    return this;
  }
  remove() {}
  traverse(fn) { fn(this); this.children.forEach(c => c.traverse && c.traverse(fn)); }
  rotateX() {} rotateY() {} rotateZ() {} rotateZ() {}
  lookAt() {}
  updateMatrixWorld() {}
  getWorldPosition(v) {
    // Position-only world transform. Rotation is identity in the
    // stub, which is enough for distance and sag checks.
    v.copy(this.position);
    let p = this.parent;
    while (p) { v.add(p.position); p = p.parent; }
    return v;
  }
  translateY() {}
  setMatrixAt() {}
  setColorAt() {}
}
export class Group extends Obj {}
export class Mesh extends Obj {
  constructor(geometry, material) {
    super();
    if (geometry) this.geometry = geometry;
    if (material) this.material = material;
  }
}
export class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material);
    this.count = count;
    this.instanceMatrix = { needsUpdate: false };
    this.instanceColor = null;
  }
  setColorAt() { this.instanceColor = { needsUpdate: false }; }
}
export class Points extends Mesh {}
export class Line extends Obj {
  constructor(geometry, material) {
    super();
    if (geometry) this.geometry = geometry;
    if (material) this.material = material;
  }
}
export class Scene extends Obj {}
export class PerspectiveCamera extends Obj {}
export class DirectionalLight extends Obj {
  constructor(colour, intensity) {
    super();
    this.color = new Color(colour);
    this.intensity = intensity;
    this.shadow = {
      mapSize: { set() {} },
      camera: {}
    };
  }
}
export class HemisphereLight extends Obj {
  constructor(sky, ground, intensity) {
    super();
    this.color = new Color(sky);
    this.groundColor = new Color(ground);
    this.intensity = intensity;
  }
}
export class PointLight extends Obj {
  constructor(colour, intensity) {
    super();
    this.color = new Color(colour);
    this.intensity = intensity;
  }
}
class Geo {
  constructor() {
    this.attributes = {
      position: {
        count: 0, needsUpdate: false,
        getY: () => 0, setY() {}, setXYZ() {}
      },
      color: { setXYZ() {}, needsUpdate: false }
    };
  }
  rotateX() { return this; } rotateY() { return this; }
  rotateZ() { return this; }
  scale() { return this; } translate() { return this; }
  computeVertexNormals() {} dispose() {}
  setAttribute(name, attr) { this.attributes[name] = attr; }
  setDrawRange() {}
  setIndex() {}
  toNonIndexed() { return this; }
}
export class IcosahedronGeometry extends Geo {}
export class SphereGeometry extends Geo {}
export class CircleGeometry extends Geo {}
export class CylinderGeometry extends Geo {}
export class BoxGeometry extends Geo {}
export class ConeGeometry extends Geo {}
export class CapsuleGeometry extends Geo {}
export class LatheGeometry extends Geo {}
export class TorusGeometry extends Geo {}
export class DodecahedronGeometry extends Geo {}
export class OctahedronGeometry extends Geo {}
export class ShapeGeometry extends Geo {}
export class PlaneGeometry extends Geo {}
export class RingGeometry extends Geo {}
export class BufferGeometry extends Geo {}
export class BufferAttribute {
  constructor(array, itemSize) {
    this.array = array; this.itemSize = itemSize;
    this.count = array.length / itemSize;
    this.needsUpdate = false;
  }
  setXYZ(i, x, y, z) {
    this.array[i * 3] = x; this.array[i * 3 + 1] = y;
    this.array[i * 3 + 2] = z;
  }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  setY(i, y) { this.array[i * this.itemSize + 1] = y; }
}
export class Shape {
  moveTo() {} lineTo() {} closePath() {}
}
class Mat {
  constructor(opts = {}) { Object.assign(this, opts); }
  clone() {
    const c = new this.constructor();
    Object.assign(c, this);
    return c;
  }
  dispose() {}
}
export class MeshStandardMaterial extends Mat {}
export class MeshBasicMaterial extends Mat {}
export class PointsMaterial extends Mat {}
export class ShaderMaterial extends Mat {}
export class LineBasicMaterial extends Mat {}
export const SRGBColorSpace = 'srgb';
export const BackSide = 1;
export const DoubleSide = 2;
export const AdditiveBlending = 2;
export const PCFSoftShadowMap = 2;
export const ACESFilmicToneMapping = 4;
export class FogExp2 {
  constructor(colour, density) {
    this.color = new Color(colour);
    this.density = density;
  }
}
export class Clock { getDelta() { return 0.016; } }
export class WebGLRenderer {
  constructor() { this.shadowMap = {}; }
  setPixelRatio() {} setSize() {} render() {}
}
