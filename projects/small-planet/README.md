# Small Planet

A tiny planet you can walk right round. Gravity pulls to the centre,
so the underside is just more ground and the far side is night.
Find five standing stones.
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
- Plant, Rain and Raise were removed 29 Dec 2026 as clutter.
- Wade into deep enough water and you are in the boat, straight
  away. Same keys steer. The boat drifts and turns slower than
  walking. Sail into the shallows to step off. The boat stays
  moored where you left it. Walk back into deep water near it to
  get back in. There is a dock near where you start, with the boat
  tied up. Sail only shows near the boat or while wading, and
  reads Step ashore while sailing.
- On a phone: left stick to walk and steer, round Jump button on
  the right, No tool buttons anywhere.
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
  press and hold to repeat. Fixed 120Hz physics,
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
- Wide raised camera and calm movement (29 Dec 2026,
  approved): desktop first, phone still works. Desktop
  distance 10.8, pitch 0.74. Phone distance 13.0, pitch
  0.80. Fixed on land, no occlusion pull-in or zoom. Only
  tree canopy ghosts, between camera and traveller or in
  the ahead cone. Roofs, walls, trunks, boat, clouds and
  props stay solid. Top speed 2.2, gentler stick curve,
  slower heading, camera lags turns. Plant and Rain
  buttons removed. Marker
  small-planet-desktop-2026-12-29.
- Houses (29 Dec 2026): B varied
  village is the build, A cosy cottage and C storybook stay
  behind ?houses= with no visible switcher. Proper pitched roofs with
  thickness, eaves, gable ends, ridge roll and tile rows,
  recessed windows, planked doors, porches, dormers and
  chimneys. Frozen footprint, door wall and collider
  unchanged, so interiors still match exteriors later.
  Marker small-planet-houses-2026-12-29.
- House size and grounding (29 Dec 2026):
  Lochlann picked 0.70 from his phone and flagged houses
  floating off the floor. Footprint 2.89 by 2.35, eaves
  1.82, ridge 2.56, door held at 1.40 by 0.50 over the
  1.29 traveller, walls a little taller than a uniform
  shrink so the door head clears the eaves. No visible
  switcher, sizes stay behind ?hscale=. Houses site on
  ground the whole footprint can sit on, pick the flattest
  rotation, meet the ground at the door, and a stepped
  stone foundation skirt reaches the lowest sampled
  corner, recomputed whenever houses are seated.
  Path, fence and lamps keep clear of the footprints and
  seat on their own ground. Marker
  small-planet-houses-2026-12-29. Raise button and the on-screen title removed at the same time.
- Movement smoothness (31 Dec 2026): camera-relative WASD
  recomputed every tick, no direction lock, camera heading
  independent with a slow gated align so A, D and S never
  swing the view. Velocity, facing and camera lag cut:
  start to 90 percent speed 0.52s to 0.22s, stop 0.48s to
  0.20s, 180 turn no longer stalls into a moonwalk. Render
  interpolation between 120Hz physics steps, smoothed
  camera and terrain height, partial slope alignment, gait
  phase from ground actually covered so feet stop sliding.
  Top speed stays 2.2, wide raised camera and canopy-only
  fade unchanged. Notes and numbers in docs/movement.md.
  Marker movement-smooth-2026-12-31.
- Rounded-world movement and camera follow (31 Dec 2026):
  stable tangent frame, so screen movement, surface speed
  and framing are the same everywhere on the planet; camera
  up is radial up exactly and the planet rolls under him.
  The view eases behind his heading after a strafe, an S
  turn or a drag, with a wish anchor so held inputs walk
  straight while it swings. ?movement=current keeps the
  previous lags for compare, no switcher on screen. Notes
  and numbers in docs/movement.md. Marker
  movement-follow-2026-12-31.
- Bigger world (1 Jan 2027): radius 16, up from 10, area
  2.56 times, lap about 46 seconds. Houses, boat, traveller
  and camera keep their physical size. Meadow, dry, lush
  and cold biomes, and eight named places to find: standing
  stones, lighthouse, waterfall, forest clearing, high
  cairn, beach cove, old dock and crystal cave. Walking
  close finds a place; discoveries save per seed and the
  Found counter sits next to Stones and Seed. Reset
  discoveries in the Menu. ?radius=13 and ?radius=20 stay
  behind the query for comparison, no switcher on screen.
  Marker bigger-world.
- Biomes and landmarks (1 Jan 2027): each biome has its
  own ground tones, tree silhouette, understorey, density
  and air. Meadow is round crowns and flowers with pollen,
  dry is flat angular scrub and rust rock with dust, lush
  is broad layered canopy and ferns with mist and night
  fireflies, cold is tiered pines, ice shards and snow.
  Borders cross over a few units with noisy fingers. The
  eight places are rebuilt with dressed aprons that follow
  the ground, paths and signposts, orientation to slope
  and shore, colliders and camera blockers that follow
  the silhouette, and small animations: a turning
  lighthouse beam at night, scrolling waterfall ribbons,
  fireflies at the stones and clearing, crystal sparkle.
  Placement never drops a place silently; the build keeps
  a report of any relaxed spacing. Marker
  biomes-landmarks.
- Village of three houses with paths, fences and lamps. Trees,
  bushes, rocks, flowers and grass, mostly instanced.
- Character with walk, jump, idle look-around, blink and
  sit-down.
- Boat with instant boarding, sailing, mooring and a dock.
- Five stones to collect.
- House, fence, lamp and trunk collision with sliding round corners. Only tree canopy fades between camera and traveller. Quiet sound after your
  first tap or key press.

## Docs

- [Scale and save](docs/scale-and-save.md): frozen sizes, and
  the save. Discovery save built 1 Jan 2027.
- [Movement](docs/movement.md): why walking felt off, what
  changed, measured numbers and sources.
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

- Sound is a few quiet WebAudio blips. It starts after your first
  tap or key press, never on load.
- No seed in the URL yet, and changes are not saved. The save
  shape is designed in docs/scale-and-save.md, not built.
