// tools.js: what the three tools do, as plain state changes.
// Tools apply the moment they are tapped or their number key is
// pressed. There is no selected tool and no Use button.
// world.js draws the planted trees and flags; main.js shows the
// captions. Keeping this pure makes the actions testable.
import { WATER_Y } from './config.js';
import { toggleRain } from './weather.js';

export const TOOLS = ['plant', 'rain', 'flag'];

export function createToolState() {
  return { planted: 0, flags: 0 };
}

// Returns { caption, plantAt?, flagAt? } for main/world to act on.
export function applyTool(state, weather, tool, x, z, groundH) {
  if (tool === 'plant') {
    if (groundH < WATER_Y + 0.08) return { caption: 'Too wet to plant here.' };
    if (groundH > 8) return { caption: 'Nothing grows up here but snow.' };
    state.planted++;
    return { caption: 'Planted. It will outlive the walk.', plantAt: [x, z] };
  }
  if (tool === 'flag') {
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

// Rain button stays lit while rain gathers or falls.
export function rainLit(weather) {
  return weather.phase === 'gathering' || weather.phase === 'raining';
}
