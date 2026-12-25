// framing.js: camera fit maths. Pure numbers, no three.js, so the
// harness can check portrait and desktop framing in Node.
//
// The old camera sat at a fixed distance. That works wide, but in
// portrait the horizontal field of view shrinks with the aspect ratio
// and the disc falls off both edges. So the distance is worked out
// from the fit radius: the disc, a margin, and the character on his
// rock all have to fit inside whichever field of view is narrower.

import { DISC_OUTER } from './config.js';

export const FOV_DEG = 46;
// Disc outer edge is DISC_OUTER scaled up a little as the hole grows.
// Fit a bit more than that so there is sky round the disc and the
// character at the left edge stays in frame.
export const FIT_RADIUS = DISC_OUTER * 1.49; // about 12.8

export function fitDistance(aspect, fovDeg = FOV_DEG, radius = FIT_RADIUS) {
  const tanV = Math.tan((fovDeg * Math.PI / 180) / 2);
  const tanH = tanV * aspect;
  // Distance at which the fit radius exactly fills each axis.
  return Math.max(radius / tanH, radius / tanV);
}

// How much of the screen width the disc itself takes at the fit
// distance. 1 would mean edge to edge with no margin.
export function discWidthFraction(aspect, fovDeg = FOV_DEG) {
  const tanV = Math.tan((fovDeg * Math.PI / 180) / 2);
  const dist = fitDistance(aspect, fovDeg);
  const discRadius = DISC_OUTER * 1.15; // disc scale at starting mass
  return discRadius / (dist * tanV * aspect);
}

// The camera looks slightly below the hole, so the hole sits above
// the middle of the screen and the planet labels at the bottom sit
// on sky, not on the disc. Portrait needs more lift than desktop.
export function targetYFor(aspect) {
  if (aspect < 0.8) return -5;
  if (aspect < 1.2) return -2.4;
  return -1.2;
}
