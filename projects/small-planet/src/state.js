// state.js: the one mutable state object shared by modules.
// Per-planet lists live here so buildPlanet can reset them in one place.
// Modules import S and read/write fields; they do not keep private copies.

export const S = {
  // three.js objects, set by main.js at boot
  renderer: null, scene: null, camera: null, sun: null, moon: null, hemi: null, fill: null, foamDay: 1,
  skyDome: null, cloudMats: null, contactShadows: null,
  // per-planet state, reset by world.js buildPlanet
  // ?seed=408907 reproduces a reported frame exactly.
  seed: (() => {
    try {
      const q = new URLSearchParams(location.search).get('seed');
      const n = q ? parseInt(q, 10) : NaN;
      if (Number.isFinite(n) && n > 0) return n;
    } catch (e) { /* Node harness has no location */ }
    return Math.floor(Math.random() * 900000) + 100000;
  })(),
  noise: null, rand: null,
  world: null, terrain: null, terrainBase: null,
  instanced: [], placed: [], stones: [], houses: [], clouds: [],
  landmarks: [], landmarkAnims: [], landmarkReport: null,
  discoveries: [], discoverySave: null,
  treeItems: [],
  colliders: [], fenceSegs: [], fenceGroups: [], lamps: [],
  // Camera occluders, registered by settlement.js, scatter.js
  // and collision.js (planted trees) as they build. One entry
  // per thing that can sit between camera and traveller:
  // { dir, lift, radius, group, kind, item? }
  // dir is the surface direction, lift the sphere centre height
  // above ground there, radius the sphere radius, group the
  // scene group to fade or null for instanced scatter, kind one
  // of house, lamp, fence, tree, bare, planted, rock, bush,
  // stone, islet. item, when present, is the scatter item and
  // item.cleared means it is not drawn and must be skipped.
  // Reset by scatterNature at the start of each planet build,
  // before settlement appends; world.js may also reset it with
  // the other per-planet lists.
  cameraOccluders: [],
  foam: null, bottle: null, dockDir: null, dockCleat: null,
  mooringLine: null, oceanMat: null,
  popAnims: [], stonesFound: 0, flag: null, foundCount: 0,
  // play state
  sailing: false, interacted: false,
  sunTime: 0, suppressBoard: false,
  wakeTimer: 0,
  // camera state, written by input.js, read by planet.js.
  // camHeading is the camera heading (tangent vector, null
  // until snapCamera): character.js parallel transports it
  // as he walks, planet.js eases it behind his heading in
  // the tangent frame, and a drag sets camOverrideT so the
  // follow waits before easing back. inputHeading is the
  // wish anchor: the view forward when the current input
  // direction was chosen, transported with him, so a held
  // input walks straight while the camera swings behind.
  camYaw: 0, camPitch: 0.58, camDist: 7.4, camZoom: 1,
  camHeading: null, camOverrideT: 0,
  inputHeading: null, inputAnchorAngle: 0,
  inputWasActive: false
};
