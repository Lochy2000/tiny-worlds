# Endless Hills

Live demo:
https://lochy2000.github.io/tiny-worlds/projects/endless-hills/

Procedural hills that generate as you walk. Rolling grass, ponds
in the dips, pine and round trees, rocks, flowers, drifting
clouds, birds. Day turns to dusk to a readable night with stars
and fireflies. Weather rolls in on its own. Plant a tree, drop a
flag where you have been, call the rain or send it away. There is
a standing stone, a cabin and a bottle by a pond to come across,
and more of each further out. Save a postcard of the view.

## Controls

- WASD or arrows to walk. A is left, D is right.
- Space to jump. Drag to look around.
- 1 Plant, 2 Rain, 3 Flag. Tools work the moment you press
  the key or tap them. Hold Plant to keep planting. There is
  no selected tool and no Use button.
- On touch screens there is a stick and a round Jump button.
  On a PC neither shows.
- Menu (or M, or Escape) holds New hills, Postcard, Sound
  and How to play. New hills re-rolls the world. The seed
  sits in the URL, so a world can be shared as a link, for
  example `?seed=481516`.

## Running it

No build step. The code is ES modules, so serve the repo root
rather than opening the file directly:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000/projects/endless-hills/`.
Three.js loads from a CDN, so it needs a network connection.

## How it works

One seeded height function, `heightAt(x, z)` in `src/height.js`,
is shared by the terrain meshes, the character grounding and
scatter placement, so they can never disagree. It sums a
low-frequency fractal noise for the hills, a ridged term for the
occasional high shoulder, and a fine octave for detail. Face
colour comes from height and slope: sand at the shore, mud under
the ponds, rock where it is steep, snow up high.

Terrain is built in 28 metre chunks, seven by seven around the
character. Chunks that fall behind are recycled and new ones are
built ahead, so the mesh count stays flat however far you walk.
Trees, rocks, grass and flowers are instanced, one draw call per
type per chunk, placed deterministically from the seed and chunk
coordinates. Walk away and come back and the same trees are
there.

Movement captures one world direction when a key is pressed.
Small Planet taught us why: recomputing the direction from a
following camera every frame makes the target rotate with the
character, and they run in circles. Here the captured direction
only changes when you press a different key or drag the camera,
and then by exactly the drag amount.

Physics steps at a fixed 120Hz whatever the frame rate, and
the camera rides a clamped spring, so walking feels the same
at 30, 60 and 120 fps. The sky is a gradient dome, zenith to
horizon, aligned with the redesigned Small Planet.

Day and night are one smooth factor from the sun elevation in
`src/sky.js`. Sky colour, fog, sun, moonlight, stars, lit cabin
windows and the UI text all lerp from it. There is no night
switch. Weather is a small state machine in `src/weather.js`:
clear, gathering, raining, clearing, with intensity and cloud
cover easing between them. Rain falls as snow above about six
metres.

## Layout

- `index.html` and `styles.css`: shell and plain text labels.
- `src/config.js`: palette, sizes, speeds.
- `src/noise.js`, `src/height.js`, `src/chunks.js`: pure maths.
- `src/movement.js`, `src/sky.js`, `src/weather.js`,
  `src/tools.js`: pure logic, tested in Node.
- `src/world.js`: chunk meshes, scatter, ponds, finds.
- `src/character.js`, `src/skyView.js`: the traveller adapter,
  and drawing the sky, clouds, birds, fireflies and rain. The
  traveller model and poses are shared with the other pieces in
  `shared/traveller3d.js`, palette in `shared/character-spec.js`,
  so the character is the same one as Small Planet.
- `src/input.js`, `src/ui.js`, `src/audio.js`, `src/main.js`:
  keys and stick, labels and postcard, quiet sound, wiring.
- `tests/harness.mjs`: measurements, run with `node tests/harness.mjs`.

## Known limits

- Not yet rendered in a browser by its author. The logic is
  measured in Node (straight-line walking, chunk recycling, sky
  continuity, tools), but the look needs a human playtest.
- Trees can be walked through, on purpose. Cabins and standing
  stones block.
- Planted trees and flags stay where you put them, but they are
  not saved between visits. Finds reset on a new seed.
- Ponds can be waded, slowly. There is no swimming and no boat.
  Small Planet has the boat.
- Chunk building happens on the main thread. Walking fast into
  new ground may hitch for a frame on a slow phone.
