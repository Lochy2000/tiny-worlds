# Features

Living log of what Small Planet does, by stage. Every stage adds an
entry here with screenshots. Dates are when the stage landed in the
repo.

Screenshot files live in `docs/screenshots/`. They are captured with
`tools/screenshot.mjs`. See `docs/screenshots/README.md` for the
shot list and upload note. Links below use the final filenames, so
they work once the PNGs are in the repo.

## Stage 0: the planet (24 Dec 2026)

- Seeded procedural planet. Flat-shaded terrain from 3D value
  noise, colour by height and slope, teal ocean, instanced trees,
  rocks, grass and flowers, houses with chimney smoke, drifting
  clouds. Seed shown top right. New planet re-rolls.
- Walk a small character right round it. Gravity pulls to the
  centre, so the far side is night with stars, fireflies and lit
  windows. Space jumps with radial gravity. Drag looks around.
- Tools, plain text labels, keys 1 to 3: Plant grows a tree or
  flower at your feet. Raise, held, grows a hill you ride up.
  Rain sends a cloud that greens the ground and pops flowers.
- Five glowing standing stones to collect, counter top right, dry
  caption at the end. Flag at spawn.
- Quiet WebAudio pops and chimes after first interaction.

Code: `src/planet.js`, `src/scatter.js`, `src/character.js`,
`src/tools.js`, `src/world.js`.

Screenshots: [planet overview](screenshots/01-planet-overview.png),
[night side](screenshots/04-night-side.png),
[tools](screenshots/05-tools.png).

Known limits at this stage: no boat, no collision, shift to run
existed and did nothing useful. All fixed in stage 1.

## Stage 1: boat, assets, movement (24 Dec 2026)

- Boat. Wade into water and a small boat spawns under you almost
  instantly. Sail with drift, momentum, bobbing, heel and a fading
  wake. Run aground in the shallows to step off. The boat stays
  moored and can be re-boarded. Wooden dock near spawn with the
  boat tied up at the start.
- The fifth stone moved to a rock-stack islet out at sea, so
  sailing has a point. A message bottle drifts nearby.
- Character upgrade: face, boots, hands, belt, trailing scarf,
  swinging arms, look-around idle, sits down if left alone, seated
  sailing pose with a hand on the tiller.
- Asset pass: bare trees, bushes, dirt paths between houses with
  fences and lamps that light at night, window boxes, door steps,
  mossy rocks, flower patches. Ocean waves, foam ring at shores,
  sun and moon discs, cloud blob shadows.
- Movement fixes from playtesting: shift to run removed, one walk
  speed. A and D un-inverted, on land and in the boat, stick
  matching. Houses and fences block with sliding. Trees stay
  walk-through. Boat shrunk to suit the small oceans, boarding
  made near-instant.

Code: `src/boat.js`, `src/character.js`, `src/collision.js`,
`src/input.js`, `src/settlement.js`, `src/scatter.js`.

Screenshots: [settlement](screenshots/02-settlement.png),
[boat sailing](screenshots/03-boat-sailing.png).

Known limits: the boat can sail through the rock islet. No dig
tool. Hills from Raise are capped. No saved changes yet.

## Modular refactor and docs (24 Dec 2026)

No new gameplay. The single 1818-line `index.html` became a small
shell plus ES modules in `src/`, behaviour preserved. This docs
folder and the screenshot tooling were added so features get
documented as they land.

Code: all of `src/`. See `docs/architecture.md`.
