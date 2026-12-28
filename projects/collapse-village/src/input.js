// input.js: pointer picking and keys. Translates screen taps
// into board cells using render.js geometry, nothing more.

import { boardGeometry, pickCell } from './render.js';

export function attachInput(canvas, handlers) {
  function cellFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    // Same layout insets the frame was drawn with, so a tap
    // lands on the tile under the finger after the board moved
    // to the centre of the screen.
    const layout = handlers.layout ? handlers.layout() : null;
    const geom = boardGeometry(rect.width, rect.height, layout);
    return pickCell(geom, px, py);
  }

  canvas.addEventListener('pointerdown', (event) => {
    const cell = cellFromEvent(event);
    if (cell) handlers.onTap(cell.x, cell.y);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    handlers.onHover(cellFromEvent(event));
  });
  canvas.addEventListener('pointerleave', () => handlers.onHover(null));

  window.addEventListener('keydown', (event) => {
    handlers.onKey(event.key.toLowerCase());
  });
}
