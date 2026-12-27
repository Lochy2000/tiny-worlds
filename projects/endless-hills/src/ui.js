// ui.js: plain text labels at the edges, captions, menu, postcard.
// The screen shows what you need to play. The rest sits in the menu.

const el = id => document.getElementById(id);
let captionTimer = null;

export function caption(text, holdMs = 4200) {
  const c = el('caption');
  c.textContent = text;
  c.style.opacity = '1';
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { c.style.opacity = '0'; }, holdMs);
}

export function setStats(distance, finds, seed, weather) {
  el('distance').textContent = 'Walked ' + Math.round(distance) + ' m';
  el('finds').textContent = 'Finds ' + finds;
  el('seedLabel').textContent = seed;
  el('weather').textContent = weather;
}

// Hint names the controls for this device, then fades away.
export function initHint() {
  const touch = window.matchMedia('(pointer: coarse)').matches;
  el('hint').textContent = touch
    ? 'Stick to walk. Tap a tool to use it. Drag to look. endless-hills-declutter-2026-12-27'
    : 'WASD walk. 1 Plant, 2 Rain, 3 Flag. Space jump. Drag to look. endless-hills-declutter-2026-12-27';
  setTimeout(() => el('hint').classList.add('faded'), 6500);
}

export function setRainLit(lit) {
  document.querySelector('#tools [data-tool="rain"]')
    .classList.toggle('lit', lit);
}

export function setNightUi(night) {
  document.body.classList.toggle('night', night);
}

export function setSoundLabel(muted) {
  el('soundBtn').textContent = muted ? 'Sound: off' : 'Sound: on';
}

export function toggleMenu(force) {
  const menu = el('menu');
  const open = force !== undefined ? force : menu.hidden;
  menu.hidden = !open;
  el('menuBtn').setAttribute('aria-expanded', String(open));
  return open;
}

// Save the current view as a PNG. Renders one fresh frame first
// so the buffer is full, no preserveDrawingBuffer needed.
export function savePostcard(renderer, scene, camera, seed) {
  renderer.render(scene, camera);
  renderer.domElement.toBlob(blob => {
    if (!blob) { caption('Postcard failed. Try again.'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'endless-hills-' + seed + '.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    caption('Postcard saved.');
  }, 'image/png');
}
