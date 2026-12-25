// audio.js: quiet WebAudio. A low hum that rises as a planet nears the
// hole, a soft blip on throw, a deep swell when one is eaten.
// Starts on first interaction, as browsers require.

export function createAudio() {
  let ctx = null, humOsc = null, humGain = null, humFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    humOsc = ctx.createOscillator();
    humOsc.type = 'sine';
    humOsc.frequency.value = 42;
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 63;
    humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 220;
    humGain = ctx.createGain();
    humGain.gain.value = 0.0;
    humOsc.connect(humFilter);
    sub.connect(humFilter);
    humFilter.connect(humGain).connect(ctx.destination);
    humOsc.start();
    sub.start();
  }

  // nearness 0 far away, 1 at the horizon.
  function setNearness(n) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    humGain.gain.setTargetAtTime(0.015 + n * 0.11, t, 0.25);
    humOsc.frequency.setTargetAtTime(42 + n * 55, t, 0.25);
    humFilter.frequency.setTargetAtTime(220 + n * 700, t, 0.25);
  }

  function blip() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.12);
    gain.gain.setValueAtTime(0.06, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.2);
  }

  function swell() {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.9);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + 1.15);
  }

  function toggleMute() {
    muted = !muted;
    if (ctx && humGain) humGain.gain.setTargetAtTime(muted ? 0 : 0.02, ctx.currentTime, 0.1);
    return muted;
  }

  return { ensure, setNearness, blip, swell, toggleMute, isMuted: () => muted };
}
