// ui.js: DOM labels, objective, timer bar, toasts and the
// menu panel with the secrets list. Plain text at the edges, nothing over the
// middle of the island for long.
import { SECRET_DEFS } from './secrets.js';

const el = id => document.getElementById(id);
let toastTimer = 0, captionTimer = 0;

export function setObjective(label, dist) {
  el('objective').textContent = label +
    (dist != null ? '  ' + Math.round(dist) + ' m' : '');
}
export function setTimer(frac, secs, carrying) {
  el('timerWrap').style.opacity = carrying ? '1' : '0.25';
  el('timerBar').style.width = Math.max(0, Math.min(1, frac)) * 100 + '%';
  el('timerBar').style.background = secs < 6 && carrying ? '#A63A2A' : '#C98A1B';
  el('timerText').textContent = carrying ? Math.ceil(secs) + ' s' : '';
}
export function setCounters(delivered, streak, secretsFound, secretsTotal) {
  el('counters').textContent =
    'Delivered ' + delivered + '   Streak ' + streak +
    '   Secrets ' + secretsFound + '/' + secretsTotal;
}
export function toggleMenu(show) {
  el('menuPanel').hidden = !show;
  el('menuBtn').setAttribute('aria-expanded', show ? 'true' : 'false');
}
export function menuOpen() {
  return !el('menuPanel').hidden;
}
export function fadeHint() {
  el('hint').classList.add('faded');
}
export function setSpeed(kmh) {
  el('speed').textContent = Math.round(kmh) + ' km/h';
}
export function toast(text) {
  const t = el('toast');
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3400);
}
export function caption(text) {
  const c = el('caption');
  c.textContent = text;
  c.classList.add('show');
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => c.classList.remove('show'), 4200);
}
export function renderSecrets(secrets) {
  const list = el('secretList');
  list.innerHTML = '';
  for (const def of SECRET_DEFS) {
    const row = document.createElement('div');
    const found = secrets.found.has(def.id);
    row.className = 'secretRow' + (found ? ' found' : '');
    row.textContent = (found ? 'Found: ' + def.name
      : def.name + ' - ' + def.hint);
    list.appendChild(row);
  }
  el('secretTitle').textContent =
    'Secrets ' + secrets.found.size + '/' + secrets.total;
}
