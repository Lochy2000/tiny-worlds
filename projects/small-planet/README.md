# Small Planet

A tiny planet you can walk right round. Gravity pulls to the centre,
so the underside is just more ground and the far side is night.
Plant trees, raise hills, call down rain, find five standing stones.
Wade into the sea and a boat appears under you. Sail it.

## Run it

The code is ES modules with no build step. Modules do not load from
`file://`, so serve the repo root and open the project path:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/projects/small-planet/
```

It is live on GitHub Pages at
https://lochy2000.github.io/tiny-worlds/projects/small-planet/
Three.js loads from a CDN, so it needs a network connection either
way.

## Controls

The screen shows what you need to play. Everything else is in
the Menu, top right. The sun cycles on its own over five
minutes. There are no Day and Night buttons.

- WASD or arrow keys to walk. A and D move left and right. There
  is no run key. One walk speed, eased in and out.
- Drag to look around, scroll to zoom. Space to jump.
- 1, 2, 3 use a tool straight away: Plant, Raise, Rain. Hold 1
  to keep planting, hold 2 to keep raising, a tap of 2 leaves a
  small mound. 3 toggles rain off early. Plant and Raise do not
  work from the boat. Rain does.
- Wade into deep enough water and you are in the boat, straight
  away. Same keys steer. The boat drifts and turns slower than
  walking. Sail into the shallows to step off. The boat stays
  moored where you left it. Walk back into deep water near it to
  get back in. There is a dock near where you start, with the boat
  tied up. Sail only shows near the boat or while wading, and
  reads Step ashore while sailing.
- On a phone: left stick to walk and steer, round Jump button on
  the right, tap or hold the tool icons. No Use button anywhere.
  On a PC there is no stick and no Jump button, just keys.
- Menu, top right: New planet, Sound, Postcard (a PNG of the
  scene with no UI), How to play, and links to the other
  projects on the site root. The seed is shown above it. Same
  seed, same planet.

Houses and fences block you. You slide along them. Trees do not
block you. That is on purpose.

The fifth stone is on a rock islet out at sea. You need the boat.
There is a message bottle drifting near it.

## Current features

- Seeded procedural planet: terrain, ocean, foam, clouds, day and
  night by walking round.
- Atmosphere redesign stage 1 (26 Dec 2026): gradient sky dome,
  dusk glow, fog, soft shadows, puffy shaded clouds, ocean with
  sky reflection and sun glint.
- Character redesign stage 2 (26 Dec 2026): bigger head, face
  and hair under a tilted brimmed hat, tapered lathed coat,
  jointed arms and legs with cuffs, mitten hands and toed
  boots, soft backpack with straps, buckles, canteen and
  bedroll, scarf trailing clear of the pack. Poses blend:
  walk, idle with blinking and look-around, sit after 9
  seconds alone, jump with hat lag, seated sailing with the
  right hand back on the tiller.
- Boat and props redesign stage 3 (26 Dec 2026): lofted plank
  dinghy with painted stripe, gunwale rail, floorboards and
  thwart benches, billowing striped mainsail swung clear of
  his head plus a jib, rigging and pennant, tiller to the
  seated hand, caged stern lantern with a warm night halo,
  crate, barrel, coiled rope and a shipped oar. Foam wake and
  bow foam, heel in turns, gentle bob and yaw while moored.
  The dock has plank gaps, side beams, capped posts, rope
  swags, a cleat and a sagging mooring line to the bow.
  Houses gained layered tile roofs with ridge caps, window
  frames with mullions, door frames, stone foundations and
  chimney pots. Fences have rails and capped posts, lamps
  have cages and night halos, trees a second crown.
- Declutter and movement pass (27 Dec 2026): Day, Dusk, Night,
  Close up, Front, Side and Back buttons removed. Sun cycles
  itself over 300 seconds. One Menu holds New planet, Sound,
  Postcard and How to play. Sail is contextual. Tools act on
  press, hold to repeat, Rain toggles. Fixed 120Hz physics,
  eased walking with turn lean, clamped spring camera, eased
  boat thrust. The boat now slides to a stop on the rock islet
  instead of sailing through it, and Step ashore near the
  islet lands on the rocks.
- Frozen split scale (28 Dec 2026): traveller at 0.88, 1.29
  tall, houses grown to a 4.13 by 3.35 footprint with a 1.55
  door, eaves 2.20 and ridge 3.10, dinghy 2.58 long with a
  2.06 mast, trees about 3.20. Numbers live in
  `shared/scale.js`. Houses are not enterable yet, the sizes
  are ready for that stage. Camera sits closer, walk speed
  unchanged.
- Village of three houses with paths, fences and lamps. Trees,
  bushes, rocks, flowers and grass, mostly instanced.
- Character with walk, jump, idle look-around, blink and
  sit-down.
- Boat with instant boarding, sailing, mooring and a dock.
- Tools: Plant, Raise, Rain. Five stones to collect.
- House and fence collision with sliding. Quiet sound after your
  first tap or key press.

## Docs

- [Scale and save](docs/scale-and-save.md): frozen sizes, and
  the save design. Design only, no save in code yet.
- [Architecture](docs/architecture.md): module map and how a frame
  runs. Read this before changing code.
- [Features](docs/features.md): feature log by stage, with
  screenshots. Updated every stage.
- [Planet maths](docs/planet-maths.md): noise, spherical gravity,
  boarding thresholds, collision, day and night.
- [Roadmap](docs/roadmap.md): what is planned and in what order.
- [Screenshots](docs/screenshots/README.md): how the feature
  screenshots are taken.

## Known limits

- Raised hills are capped, and there is no dig tool yet.
- Sound is a few quiet WebAudio blips. It starts after your first
  tap or key press, never on load.
- No seed in the URL yet, and changes are not saved. The save
  shape is designed in docs/scale-and-save.md, not built.
