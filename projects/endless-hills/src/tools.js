// tools.js: what the three tools do, as plain state changes.
// world.js draws the planted trees and flags; main.js shows the
// captions. Keeping this pure makes the actions testable.
import { WATER_Y } from './config.js';
import { toggleRain } from './weather.js';

export const TOOLS = ['plant', 'flag', 'rain'];

export function createToolState() {
  return { tool: 'plant', planted: 0, flags: 0 };
}

// Returns { caption, plantAt?, flagAt? } for main/world to act on.
export function useTool(state, weather, x, z, groundH) {
  if (state.tool === 'plant') {
    if (groundH < WATER_Y + 0.08) return { caption: 'Too wet to plant here.' };
    if (groundH > 8) return { caption: 'Nothing grows up here but snow.' };
    state.planted++;
    return { caption: 'Planted. It will outlive the walk.', plantAt: [x, z] };
  }
  if (state.tool === 'flag') {
    state.flags++;
    return {
      caption: state.flags === 1 ? 'Flag planted. You were here.' :
        'Flag ' + state.flags + '. The hills keep the rest.',
      flagAt: [x, z]
    };
  }
  const phase = toggleRain(weather);
  return { caption: phase === 'gathering' ? 'Rain on its way.' : 'Sending the rain away.' };
}
