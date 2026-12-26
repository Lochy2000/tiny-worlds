// ui.js: plain text labels and buttons. Owns the DOM side of
// the top bar, tool strip, action strip and caption. Game logic
// stays in main.js; this module only reports clicks.

export function createUi(handlers) {
  const counters = document.getElementById('counters');
  const seedLabel = document.getElementById('seedLabel');
  const caption = document.getElementById('caption');
  let captionTimer = null;

  const toolButtons = [...document.querySelectorAll('[data-tool]')];
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => handlers.onTool(btn.dataset.tool));
  }
  const actionButtons = [...document.querySelectorAll('[data-action]')];
  for (const btn of actionButtons) {
    btn.addEventListener('click', () => handlers.onAction(btn.dataset.action));
  }

  return {
    setTool(tool) {
      for (const btn of toolButtons) {
        btn.classList.toggle('active', btn.dataset.tool === tool);
      }
    },
    setActionLabel(action, label) {
      const btn = actionButtons.find((b) => b.dataset.action === action);
      if (btn) btn.textContent = label;
    },
    setActionActive(action, active) {
      const btn = actionButtons.find((b) => b.dataset.action === action);
      if (btn) btn.classList.toggle('active', active);
    },
    updateCounters(c, seed) {
      counters.textContent =
        'Houses ' + c.houses + ' · Trees ' + c.trees +
        ' · River ' + c.river + ' · Settled ' + c.settled + '/81';
      seedLabel.textContent = 'Seed ' + seed;
    },
    say(text) {
      caption.textContent = text;
      caption.style.opacity = '1';
      clearTimeout(captionTimer);
      captionTimer = setTimeout(() => { caption.style.opacity = '0'; }, 2600);
    }
  };
}
