// audio.js: quiet WebAudio blips, created after first interaction.
// No music system, no autoplay.

/* ---------- sound ---------- */

let audio = null;
let muted = false;
export function setMuted(value) { muted = !!value; return muted; }
export function isMuted() { return muted; }
export function ensureAudio() {
  if (!audio) {
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { audio = null; }
  }
  if (audio && audio.state === 'suspended') {
    const r = audio.resume();
    if (r && r.catch) r.catch(() => {});
  }
}
export function blip(freq, dur = 0.12, gain = 0.05, type = 'sine') {
  if (!audio || muted) return;
  const t = audio.currentTime;
  const osc = audio.createOscillator(), g = audio.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.4, t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(audio.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}
