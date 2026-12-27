// cycle.js: day and season timing. Pure logic, no DOM, so the
// harness can measure the fades. The village cycles on its own:
// no Night button, no season button on screen. Season can still
// be jumped from the menu.
//
// Day phase runs 0 to 1: sunrise 0, noon 0.25, sunset 0.5,
// midnight 0.75. nightF is 0 in full day and 1 in full night,
// easing through dusk (about phase 0.47 to 0.57) and dawn
// (about 0.93 to 0.03).

import {
  DAY_CYCLE, DAY_START_PHASE, SEASON_HOLD, SEASON_FADE,
  SEASON_JUMP_FADE, SEASONS
} from './config.js';

export function clamp01(v) {
  return Math.min(1, Math.max(0, v));
}

export function smoothstep(v) {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
}

export function nightFactor(phase) {
  return smoothstep((0.18 - Math.sin(2 * Math.PI * phase)) / 0.55);
}

export function createCycle() {
  return {
    dayPhase: DAY_START_PHASE,
    seasonIdx: 0,
    seasonClock: 0,
    // fade: { fromIdx, fromPalette, toIdx, t, dur } or null.
    // fromPalette is a snapshot of the palette on screen when
    // the fade started, so jumping mid-fade never snaps.
    fade: null
  };
}

export function startSeasonFade(cycle, toIdx, dur, fromPalette) {
  cycle.fade = {
    fromIdx: cycle.seasonIdx,
    fromPalette: fromPalette || null,
    toIdx: ((toIdx % SEASONS.length) + SEASONS.length) % SEASONS.length,
    t: 0,
    dur
  };
  cycle.seasonIdx = cycle.fade.toIdx;
  cycle.seasonClock = 0;
}

export function jumpSeason(cycle, fromPalette) {
  startSeasonFade(cycle, cycle.seasonIdx + 1, SEASON_JUMP_FADE, fromPalette);
}

// Advance time. Returns true when the season index changed, so
// the caller can refresh labels. snapshotPalette is called only
// when an automatic fade starts.
export function updateCycle(cycle, dt, snapshotPalette) {
  cycle.dayPhase = (cycle.dayPhase + dt / DAY_CYCLE) % 1;
  let changed = false;
  if (cycle.fade) {
    cycle.fade.t += dt;
    if (cycle.fade.t >= cycle.fade.dur) cycle.fade = null;
  }
  cycle.seasonClock += dt;
  if (cycle.seasonClock >= SEASON_HOLD) {
    startSeasonFade(
      cycle, cycle.seasonIdx + 1, SEASON_FADE,
      snapshotPalette ? snapshotPalette() : null);
    changed = true;
  }
  return changed;
}

// Blend state for the renderer: t is eased 0 to 1.
export function seasonBlend(cycle) {
  if (!cycle.fade) {
    return { fromIdx: cycle.seasonIdx, fromPalette: null,
      toIdx: cycle.seasonIdx, t: 1 };
  }
  return {
    fromIdx: cycle.fade.fromIdx,
    fromPalette: cycle.fade.fromPalette,
    toIdx: cycle.fade.toIdx,
    t: smoothstep(cycle.fade.t / cycle.fade.dur)
  };
}

// How wintry it is, 0 to 1. Snow follows this past 0.5.
export function winterFactor(cycle) {
  const b = seasonBlend(cycle);
  const from = b.fromIdx === 3 ? 1 : 0;
  const to = b.toIdx === 3 ? 1 : 0;
  return from + (to - from) * b.t;
}
