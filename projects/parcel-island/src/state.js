// state.js: shared mutable state, one object every module
// reads. main.js fills in the three.js pieces at boot.
export const S = {
  scene: null, camera: null, renderer: null,
  sun: null, moon: null, hemi: null, fill: null,
  skyMat: null, stars: null, sunDisc: null, moonDisc: null,
  clouds: [], water: null,
  sunFace: 0.8, sunTarget: 0.8,
  started: false, auto: false, muted: false,
  camYaw: 0, camPitch: 0.42, camDist: 17,
  time: 0
};
