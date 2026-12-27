// ui.js: plain text labels, tool row and the one Menu. Owns
// the DOM side of the top bar, menu, help card and caption.
// Game logic stays in main.js; this module only reports clicks.
//
// Menu behaviour: Auto closes the menu so the village can be
// watched. Speed, Season and Sound stay open so they can be
// stepped. The rest close. How to play opens the help card.

const STAY_OPEN = new Set(['speed', 'season', 'sound']);

export function createUi(handlers) {
  const counters = document.getElementById('counters');
  const seedLabel = document.getElementById('seedLabel');
  const caption = document.getElementById('caption');
  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('menuBtn');
  const help = document.getElementById('help');
  let captionTimer = null;

  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
  }
  menuBtn.addEventListener('click', () => setMenu(menu.hidden));
  document.getElementById('helpClose')
    .addEventListener('click', () => { help.hidden = true; });

  const toolButtons = [...document.querySelectorAll('[data-tool]')];
  for (const btn of toolButtons) {
    btn.addEventListener('click', () => handlers.onTool(btn.dataset.tool));
  }
  const actionButtons = [...document.querySelectorAll('[data-action]')];
  for (const btn of actionButtons) {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      if (action === 'help') {
        help.hidden = false;
        setMenu(false);
        return;
      }
      handlers.onAction(action);
      if (!STAY_OPEN.has(action)) setMenu(false);
    });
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
    updateCounters(c, seed, seasonName) {
      counters.textContent =
        'Houses ' + c.houses + ' - Trees ' + c.trees +
        ' - River ' + c.river + ' - Settled ' + c.settled + '/81';
      seedLabel.textContent = seasonName + ' - Seed ' + seed;
    },
    say(text) {
      caption.textContent = text;
      caption.style.opacity = '1';
      clearTimeout(captionTimer);
      captionTimer = setTimeout(() => { caption.style.opacity = '0'; }, 2600);
    }
  };
}
