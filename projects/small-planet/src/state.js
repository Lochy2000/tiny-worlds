// state.js: the one mutable state object shared by modules.
// Per-planet lists live here so buildPlanet can reset them in one place.
// Modules import S and read/write fields; they do not keep private copies.

export const S = {
  // three.js objects, set by main.js at boot
  renderer: null, scene: null, camera: null, sun: null, moon: null, hemi: null, fill: null, foamDay: 1,
  skyDome: null, cloudMats: null, contactShadows: null,
  // per-planet state, reset by world.js buildPlanet
  seed: Math.floor(Math.random() * 900000) + 100000,
  noise: null, rand: null, bumps: [],
  world: null, terrain: null, terrainBase: null,
  instanced: [], placed: [], stones: [], houses: [], clouds: [],
  colliders: [], fenceSegs: [], lamps: [],
  foam: null, bottle: null, dockDir: null, dockCleat: null,
  mooringLine: null, oceanMat: null,
  popAnims: [], stonesFound: 0, flag: null,
  // play state
  sailing: false, tool: 'plant', interacted: false,
  raiseHeld: false, rainUntil: 0, rainCloud: null, rainDrops: null,
  activeBump: null, wakeTimer: 0,
  // camera state, written by input.js, read by planet.js
  camYaw: 0, camPitch: 0.62, camDist: 7.5, idleAngle: 0,
  // close-up inspection camera, written by input.js
  closeUp: false, closeView: 'front'
};
