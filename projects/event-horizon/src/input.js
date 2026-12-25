// input.js: pointer handling. In Throw mode one finger or left mouse
// drags to throw. In Look mode one finger orbits the hole. Right
// mouse, or two fingers, orbit in either mode. Pinch and wheel zoom.
// It reports gestures; main.js decides what they mean in world space.

export function attachInput(canvas, handlers) {
  const pointers = new Map();
  let mode = null;         // 'aim' or 'orbit'
  let pinchDist = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    handlers.onFirstTouch();
    if (pointers.size === 2) {
      if (mode === 'aim') handlers.onAimCancel();
      mode = 'orbit';
      handlers.onOrbitStart();
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
    } else if (e.button === 2 || e.button === 1 || handlers.isLook()) {
      mode = 'orbit';
      handlers.onOrbitStart();
    } else {
      mode = 'aim';
      handlers.onAimStart(e.clientX, e.clientY);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    e.preventDefault();
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'aim' && pointers.size === 1) {
      handlers.onAimMove(e.clientX, e.clientY);
    } else if (mode === 'orbit') {
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) handlers.onZoom(pinchDist / d);
        pinchDist = d;
        handlers.onOrbit(dx * 0.5, dy * 0.5);
      } else {
        handlers.onOrbit(dx, dy);
      }
    }
  });

  function end(e) {
    const wasAim = mode === 'aim' && pointers.size === 1;
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      if (wasAim) handlers.onAimEnd(e.clientX, e.clientY);
      if (mode === 'orbit') handlers.onOrbitEnd();
      mode = null;
    } else if (pointers.size === 1 && mode === 'orbit') {
      // One finger left after a pinch. End the gesture rather than
      // letting the remaining finger orbit or throw by accident.
      mode = null;
    }
  }
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) { handlers.onAimCancel(); mode = null; }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    handlers.onZoom(Math.exp(e.deltaY * 0.0012));
  }, { passive: false });
}
