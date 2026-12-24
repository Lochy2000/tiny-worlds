// weather.js: weather that rolls in and out.
// A small state machine: clear, gathering, raining, clearing.
// Intensity and cloud cover ease continuously, never snap.
// Pure logic; skyView.js draws the rain, audio.js makes the noise.

export function createWeather(rand = Math.random) {
  return {
    phase: 'clear',        // clear | gathering | raining | clearing
    timer: 55 + rand() * 45,
    intensity: 0,          // 0 dry, 1 full rain
    cloud: 0.12,           // 0 clear sky, 1 overcast
    manual: false
  };
}

const approach = (v, target, rate, dt) =>
  v + (target - v) * (1 - Math.exp(-rate * dt));

export function stepWeather(w, dt, rand = Math.random) {
  w.timer -= dt;
  if (w.timer <= 0 && !w.manual) {
    if (w.phase === 'clear') { w.phase = 'gathering'; w.timer = 14 + rand() * 10; }
    else if (w.phase === 'gathering') { w.phase = 'raining'; w.timer = 28 + rand() * 26; }
    else if (w.phase === 'raining') { w.phase = 'clearing'; w.timer = 12 + rand() * 8; }
    else { w.phase = 'clear'; w.timer = 55 + rand() * 55; }
  }
  const rainTarget = w.phase === 'raining' ? 1 : 0;
  const cloudTarget = w.phase === 'raining' ? 0.92 :
    w.phase === 'gathering' ? 0.65 :
    w.phase === 'clearing' ? 0.3 : 0.12;
  w.intensity = approach(w.intensity, rainTarget, 0.35, dt);
  w.cloud = approach(w.cloud, cloudTarget, 0.18, dt);
  if (w.intensity < 0.003 && rainTarget === 0) w.intensity = 0;
  return w;
}

// Tool 3: call the rain, or send it away. Manual mode holds the
// chosen phase for a while, then the cycle takes over again.
export function toggleRain(w) {
  w.manual = true;
  const release = ms => {
    const t = setTimeout(() => { w.manual = false; }, ms);
    if (t && t.unref) t.unref();   // do not hold Node tests open
  };
  if (w.phase === 'raining' || w.phase === 'gathering') {
    w.phase = 'clearing'; w.timer = 16;
    release(45000);
    return 'clearing';
  }
  w.phase = 'gathering'; w.timer = 5;
  release(60000);
  return 'gathering';
}

export function weatherLabel(w, snowing) {
  if (snowing && w.intensity > 0.05) return 'Snow';
  if (w.intensity > 0.5) return 'Rain';
  if (w.intensity > 0.05) return 'Drizzle';
  if (w.phase === 'gathering') return 'Clouding over';
  if (w.phase === 'clearing') return 'Clearing';
  return 'Clear';
}
