// ui.js: plain text labels at the edges, captions, postcard.
// No panels, no cards. The hills are the interface.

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

export function setActiveTool(tool) {
  document.querySelectorAll('#tools button').forEach(b =>
    b.classList.toggle('active', b.dataset.tool === tool));
}

export function setNightUi(night) {
  document.body.classList.toggle('night', night);
}

export function setSoundLabel(muted) {
  el('soundBtn').textContent = muted ? 'Sound off' : 'Sound on';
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
