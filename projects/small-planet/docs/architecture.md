# Architecture

Small Planet is plain ES modules. No build step, no framework.
`index.html` is a shell: markup, UI labels, an import map that pins
Three.js, and one module script tag. Styling is in `styles.css`.
Everything else is in `src/`.

## Module map

| File | Owns | Does not own |
| --- | --- | --- |
| `src/main.js` | Boot, renderer, scene, lights, frame loop | Feature logic |
| `src/config.js` | Palette, sizes, speeds, thresholds | State, behaviour |
| `src/state.js` | The shared mutable state object `S` | Logic |
| `src/noise.js` | Seeded random, 3D value noise | Planet knowledge |
| `src/atmosphere.js` | Pure sky and terrain colour maths | three.js, DOM |
| `src/movement.js` | Pure movement maths: sun cycle, fixed step, velocity and facing turns, wish direction, tangent frame, camera follow, gait, boat collision | DOM, scene |
| `src/planet.js` | Terrain maths and mesh, ocean, foam, clouds, sky, camera | Character, boat, tools |
| `src/scatter.js` | Instanced nature and seating it on the ground | Collision |
| `src/settlement.js` | Houses, paths, fences, lamps, stones, islet, bottle | Movement |
| `src/character.js` | Traveller adapter, walking, jump, placement | The model itself, sailing |
| `shared/traveller3d.js` (repo root) | The traveller model and blended poses, same in every 3D piece | Placement, movement |
| `src/boat.js` | Boat model, dock, boarding, sailing, mooring | Walking |
| `src/tools.js` | Jump | Input handling |
| `src/input.js` | Keyboard, stick, drag look, zoom, A/D signs | Moving anything |
| `src/collision.js` | House and fence collision with sliding | Building colliders |
| `src/audio.js` | Quiet WebAudio blips | Music, autoplay |
| `src/ui.js` | Captions, counters, hints, Menu labels, Sail visibility | Game logic |
| `src/explore.js` | Landmark placement and models, discovery save | Movement, captions |
| `src/world.js` | Building one planet from a seed, in order | The pieces themselves |

Each file starts with a short header saying what it owns. Keep that
true when you edit it. If a change needs a new responsibility, it
probably needs a new file or a note here.

## Where state lives

One object, `S`, in `src/state.js`. Per-planet lists (stones,
houses, colliders, placed objects) live there so `buildPlanet` can
reset them in one place. Play state (sailing
timers, sun cycle time) and camera state live there too.

Two objects are exceptions, exported from their own modules because
they are singletons with behaviour attached: `char` from
`src/character.js` and `boat` from `src/boat.js`.

Modules import `S` and read and write fields. Do not keep a private
copy of shared state in a module. That is how the old single file
stayed consistent, and it still matters.

There are a few circular imports (planet, character and boat refer
to each other). They only call each other inside functions, never at
load time, so ES module live bindings handle it. Keep it that way:
no top-level calls into another module except in `main.js`.

## How a frame runs

`animate()` in `src/main.js`, in order:

1. The sun cycle advances and `SUN_DIR` rotates in place, so
   lights, discs and shader uniforms follow it.
2. Physics runs on a fixed 120Hz step, capped at 12 steps a
   frame. Before each step `snapshotPrev` saves the render
   interpolation state. Then `moveCharacter` walks or sails,
   `updateJump`, and the boarding check compares terrain
   height against `BOARD_H`. The accumulator remainder over
   the step is alpha, the render interpolation factor.
3. Sail visibility is worked out: sailing, near the boat, or
   wading. Otherwise the button is hidden.
4. `placeBoat` and `placeCharacter` set positions and poses.
   Walking renders between the previous and current physics
   state at alpha, on a smoothed visual ground radius.
5. Ambient updates: ocean time, foam pulse, wake fade, bottle bob,
   stone spin and collection, chimney smoke, cloud drift.
6. `updateSky` sets day and night from the sun angle and puts
   the lights and discs where the sun is.
7. `updateCamera` eases toward the fixed wide framing of the
   interpolated traveller, canopy fade only, then render.
   See docs/movement.md for the movement model.

Building a planet is separate from the frame loop. `buildPlanet`
in `src/world.js` runs on load and on New planet: reset state,
terrain, ocean and foam, scatter, settlement, clouds, seat
everything, spawn the character and dock.

## Adding a feature

1. Work out which module owns it. New animal: probably a new
   `src/animals.js`, built from `world.js`, updated from `main.js`.
   New tool: `src/tools.js` plus a button in `index.html`.
2. Put shared state on `S` in `src/state.js`. Put numbers in
   `src/config.js`.
3. Comment the interesting part where it happens. The maths, the
   threshold, the sign convention. Future readers are the point.
4. Update `docs/features.md` in the same change: what it does,
   controls, where the code lives, known limits.
5. Add a screenshot to `docs/screenshots/` and link it from the
   feature entry. See `docs/screenshots/README.md`.
6. Check on a phone width. Touch input, no page scroll.

## Conventions

- No build step. If it needs compiling, it does not go in.
- Three.js is pinned in the import map in `index.html`. Upgrade it
  on purpose, not by accident.
- Plain text UI labels at the edges. No cards, no panels, no emoji.
- One walk speed, one sail speed. No run modifier.
- Sound only after first interaction, and quiet.
- Docs follow the repo writing style in `docs/writing-style.md` at
  the repo root: plain ASCII, short sentences, no filler.
