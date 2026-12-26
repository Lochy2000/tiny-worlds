// audio.js: quiet WebAudio. Engine hum follows speed, bell
// tolls, delivery chime, secret pop. Starts on first input,
// as browsers require. Mute flips the master gain.
import { S } from './state.js';

let ctx = null, master = null, engine = null, engineGain = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch (e) { return; }
  master = ctx.createGain();
  master.gain.value = S.muted ? 0 : 0.5;
  master.connect(ctx.destination);
  engine = ctx.createOscillator();
  engine.type = 'triangle';
  engine.frequency.value = 55;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engine.connect(engineGain).connect(master);
  engine.start();
}

export function setMuted(m) {
  S.muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
}

export function engineSound(speed, throttle) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  engine.frequency.setTargetAtTime(52 + Math.abs(speed) * 4.2, t, 0.08);
  engineGain.gain.setTargetAtTime(
    Math.min(0.05, Math.abs(speed) * 0.0022 + (throttle ? 0.012 : 0)), t, 0.1);
}

function tone(freq, dur, gain, type = 'sine', when = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sounds = {
  bell() { tone(392, 1.6, 0.16); tone(587, 1.1, 0.07); tone(784, 0.7, 0.04); },
  chime() { tone(880, 0.35, 0.1); tone(1318, 0.5, 0.08, 'sine', 0.09); },
  pickup() { tone(660, 0.18, 0.09, 'triangle'); },
  pop() { tone(523, 0.22, 0.1, 'triangle'); tone(784, 0.3, 0.09, 'triangle', 0.08); },
  thud() { tone(90, 0.16, 0.14, 'sine'); },
  splash() { tone(300, 0.25, 0.05, 'triangle'); },
  gull() { tone(1400, 0.16, 0.04, 'sawtooth'); tone(1150, 0.2, 0.035, 'sawtooth', 0.14); }
};
