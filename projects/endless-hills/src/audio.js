// audio.js: quiet WebAudio, started on first interaction.
// Soft blips for tools and finds, filtered noise for rain,
// the odd bird in daytime. Mute with M or the Sound label.

let ctx = null, master = null, rainGain = null, muted = false;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);

  // Rain: looped white noise through a lowpass, gain follows weather.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 900;
  rainGain = ctx.createGain(); rainGain.gain.value = 0;
  src.connect(filter).connect(rainGain).connect(master);
  src.start();
}

export function setRainLevel(level) {
  if (rainGain) rainGain.gain.setTargetAtTime(level * 0.16, ctx.currentTime, 0.4);
}

function tone(freq, dur, gain, type = 'sine', slideTo = null) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  o.connect(g).connect(master);
  o.start(); o.stop(ctx.currentTime + dur + 0.02);
}

export const blipPlant = () => { tone(392, 0.16, 0.12); setTimeout(() => tone(587, 0.2, 0.1), 70); };
export const blipFlag = () => tone(523, 0.18, 0.11, 'triangle');
export const blipFind = () => { tone(659, 0.25, 0.1); setTimeout(() => tone(880, 0.35, 0.09), 110); };
export const blipJump = () => tone(300, 0.14, 0.05, 'sine', 520);
export const chirp = () => tone(2200 + Math.random() * 700, 0.12, 0.025, 'sine', 2900);

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;
