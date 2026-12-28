# Collapse Village

Live demo:
https://lochy2000.github.io/tiny-worlds/projects/collapse-village/

A wave-function-collapse town builder. A 9 by 9 isometric island
village on a cliff, half settled and half ghost tiles. Tap a
ghost tile and it collapses into a house, a road, a stretch of
river, a wood. Its neighbours narrow down in a ripple. Force a
river and banks and bridges form around it. Lock the tiles you
love, re-roll the rest, save the village as a postcard. Day
and seasons turn on their own, windows and lamps light at
night, and the traveller wanders whatever streets
exist, the same brick-hatted figure as Small Planet, drawn
flat: face toward the camera walking east or south, pack and
cream bedroll toward the camera walking north or west, scarf
trailing behind either way.

## Controls

- Tap a ghost tile to collapse it. Tap a settled tile with the
  Collapse tool to re-roll just that tile.
- Tools 1 to 6: Collapse, River, Road, House, Trees, Lock. The
  middle four force that kind of tile where you tap. Lock marks
  a settled tile so re-roll keeps it.
- The screen shows the tools and one Menu. Everything else
  lives in the Menu: Auto, Speed, Season, Undo, Re-roll,
  Reseed, Postcard, Sound and How to play.
- Auto collapses tile after tile. Speed cycles 1x, 2x, 4x.
  Space toggles Auto, U undoes, R re-rolls, M mutes.
- Undo steps back one change at a time.
- Re-roll keeps locked tiles and settles the rest again.
- Day cycles itself over 240 seconds and seasons turn every
  90 seconds with a slow crossfade. Season in the Menu jumps
  ahead. Night lights the windows and street lamps.
- Reseed starts a new village. The seed sits in the URL, so a
  village can be shared as a link, for example `?seed=481516`.
- Postcard saves the village as a PNG with no interface in it.

A force the rules cannot satisfy is refused with a caption.
The board is never left corrupted or dead.

## Running it

No build step and no dependencies. The code is ES modules, so
serve the repo root rather than opening the file directly:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000/projects/collapse-village/`.

## How it works

Wave function collapse, the real thing, in `src/wfc.js`. The
board is a grid of domains: for each cell, the list of tile
variants it could still become. Settled cells have one variant
left. Ghost tiles draw faint dots for how many are left.

Tiles are defined in `src/tiles.js` by their four edge sockets,
N E S W. A socket is what that edge offers its neighbour: G for
grass verge, bank or house side, R for road, W for water, F for
house frontage, the side with the door. Two facing sockets fit
when they match, with one exception: frontage fits road only,
not even another frontage. That single rule is why houses line
streets. Roads and rivers carry their surface to the edges they
connect and grass to the rest. A bridge is road one way and
water the other, which is how a road crosses a river without
either rule bending. Twenty base tiles expand by rotation into
50 variants.

Collapsing picks a variant for a cell, weighted so grass
country is common and a church is not. Then propagation does
the work: every neighbour keeps only variants with a compatible
partner facing them, and that narrowing ripples outward until
nothing changes. That is arc consistency. It is why forcing a
river makes banks appear, and why a house forced into a field
pulls a road up to its door.

A pick can still paint the board into a corner that only shows
up a few cells later, so collapsing backtracks. Candidates are
tried in weighted random order on a clone of the domains. If
propagation empties a domain, the clone is thrown away and the
next candidate is tried. Forcing first tries inside the current
domains, then rebuilds from the settled cells only, so a force
is refused only when the settled village truly resists it.
Re-roll rebuilds from the locked tiles and solves the board
again with backtracking over cell choices as well.

Arrival state is a road through the middle, then collapses
growing outward as one blob until about half the board is
settled. Scattered settled tiles would box every ghost in and
forces would be refused everywhere. A blob leaves the ghost
half open, which is where the player steers.

Drawing is canvas 2D isometric in `src/render.js`. Tile centres
sit at sx = ox + (x - y) * tw / 2, sy = oy + (x + y) * th / 2,
painter order by x + y, and picking solves the same equations
backwards. Timing lives in `src/cycle.js`: day phase 0 to 1
over 240 seconds, night factor easing through dusk and dawn,
seasons holding 90 seconds then crossfading the ground
palette over 12. A season jump from the Menu fades in 1.2
seconds from a snapshot of the palette on screen, so it
never snaps. Snow follows the winter factor past half. The
character in `src/character.js` steers by eased velocity
along road, plaza and bridge tiles, slowing for sharp turns,
and steps to the nearest street if a re-roll takes her road
away.

## Layout

- `index.html` and `styles.css`: shell and plain text labels.
- `src/config.js`: palette, board size, seasons.
- `src/tiles.js`: tile set, sockets, rotation expansion, fit
  table.
- `src/wfc.js`: solver. Domains, propagation, backtracking,
  force, lock, re-roll, counters. Pure logic, tested in Node.
- `src/cycle.js`: day and season timing, pure logic.
- `src/render.js`: isometric drawing, tile art, picking,
  season palettes, the night blend and the traveller sprite,
  fed by `shared/character-spec.js`.
- `src/character.js`: the walker, eased steering and route
  choices.
- `src/input.js`, `src/ui.js`, `src/audio.js`, `src/main.js`:
  taps and keys, labels, quiet pops, wiring.
- `tests/harness.mjs`: measurements, run with
  `node tests/harness.mjs`.

## Known limits

- The preview was screenshot-checked on desktop and phone and
  approved from a phone on 26 Dec 2026. The declutter pass
  (one Menu, automatic day and seasons, eased walker) was
  approved from a preview on 27 Dec 2026. The traveller pass
  (shared palette and proportions, face and pack facings,
  marker collapse-traveller-2026-12-28) was screenshot-checked
  from a preview on 28 Dec 2026, day and night, phone and
  desktop. The layout pass (marker collapse-layout-2026-12-28)
  centres the board between the top labels and the tool row
  on tall phones and stacks the counters under the title.
  This repo copy has not had a browser render check
  in the build environment, so tile taps and the look on a
  real phone are still the check that counts.
- Forces next to settled tiles are often refused. That is the
  socket rules working, but it can feel stubborn. Undo and
  re-roll are the way out.
- No screenshot in this folder yet. The push route carries text
  only, so a PNG has to land through the GitHub web UI.
