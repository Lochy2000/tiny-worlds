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

## Movement and visual fixes (24 Dec 2026)

Playtest after the refactor found regressions. Fixed in one pass:

- Holding W ran in circles whenever the camera had any yaw
  offset, and A or D strafing circled too. Cause: the desired
  direction was recomputed from the camera every frame while the
  camera follows the heading, so the target direction rotated
  with the character. Held input now captures one direction and
  parallel transports it over the sphere. Dragging the camera
  while holding a key still steers. Measured in a harness running
  the real modules: net travel over path travel went from 0.004
  to 1.0 for W with camera yaw, and 0.146 to 1.0 for A and D.
- Sky switched instead of fading, and night was near black. Sky,
  sun, moonlight, hemisphere light, ocean, stars, windows, lamps
  and the boat lantern now all lerp from one smooth day factor
  with a dusk band at the horizon. Night sky is lighter, there is
  a moon directional light, and night hemisphere light went from
  0.32 to 0.72. Largest sky colour step measured was 0.022 per
  0.01 of sun facing, down from a 0.85 jump.
- Boat rebuilt: pointed hull with deck, rails, bench, boom and a
  striped sail, smaller caged stern lantern with a real point
  light so the boat and character read at night. Heel is eased,
  sail and flag sway, wake is fainter. Smoothing in the camera,
  heading, boat and rain cloud is frame rate independent now.
- Character got the backpack back: ochre pack, brick flap, cream
  bedroll, shoulder straps. Scarf is narrower, shorter and offset
  to the side of the pack so it trails instead of clipping.
  Coat lightened so the character is not a dark shape at night.
- Small fixes found on the way: landing from a jump called an
  unimported sound function, and two hint strings said "S.tool".

Code: `src/input.js`, `src/character.js`, `src/boat.js`,
`src/planet.js`, `src/main.js`, `styles.css`.

Known limits: still no boat collision with the rock islet.
Screenshots for this entry are outstanding, same as the others.

## Redesign stage 1: atmosphere (26 Dec 2026)

First stage of a staged redesign. The look felt off: flat white
sky, harsh shading, hard block clouds. Character and boat are
later stages and did not change here.

- Sky dome shader: soft blue zenith to warm cream horizon by day,
  amber dusk with glow toward the sun, deep blue night. The
  gradient runs from the character horizon, and every colour
  cross-fades from one sun-facing value in `src/atmosphere.js`.
  Largest measured sky step is 0.025 per 0.01 of sun facing.
- Fog matched to the horizon colour, so the far side of the
  planet melts into haze instead of ending at a hard edge.
- ACES tone mapping, hemisphere bounce, cool fill light, soft
  shadow map, contact blob shadows under character and boat.
- Terrain colours blend between sand, grass, rock and snow.
  Instanced trees, rocks, tufts, flowers and bushes get
  per-instance colour variation.
- Clouds are puffy clusters with shaded undersides, smaller and
  higher, kept off the spawn sky. Blob shadows drift with them.
- Ocean shader gained fresnel sky reflection, sun glint and
  hand-applied fog. Foam shoreline is smaller and softer.
- Day, Dusk and Night buttons top right jump round the planet
  to that light, landing on gentle ground or water when sailing.

Code: `src/atmosphere.js` (new, pure maths), `src/planet.js`,
`src/main.js`, `src/scatter.js`, `src/input.js`, `styles.css`,
both index shells. Tests: `tests/harness.mjs`, 29 checks,
including held-W, A/D signs, jump, house collision, boarding,
sailing and tools against a small three.js stub.

Known limits: the preview was screenshot-checked and approved
26 Dec 2026. The repo copy has no browser render check in this
environment, so the live page wants eyes on it. Screenshots for
this entry are outstanding, same as the others.

## Redesign stage 2: character (26 Dec 2026)

Second stage of the staged redesign. The character read as a
capsule with block arms. The boat is the next stage and did
not change here.

- Bigger head: eyes with brows, cheeks, nose, smile, ears,
  hair and a fringe under a tilted brimmed brick hat with an
  ochre band. The hat lags behind jumps, then settles.
- Tapered lathed coat: flared hem, pinched waist, rounded
  shoulders, placket with buttons, belt and buckle, angled
  hip pockets. No more cylinder body.
- Jointed limbs: shoulders and elbows with cream cuffs and
  mitten hands with thumbs; hips and knees with toed boots
  and soles. Knees bend one way, elbows the other, checked
  in the harness.
- Soft ochre backpack: rounded body, brick flap and pocket,
  strap buckles, canteen on the side, cream bedroll with
  spiral ring ends and ties. Shoulder straps join at a chest
  strap over the coat.
- Scarf wraps the neck with a knot and trails in four
  segments offset to the side, clear of the backpack.
- Pose blending: walk, idle, sit, sail and jump are weights
  that ease toward the current state, so nothing snaps.
  Walk has swing, knee and elbow bend, bob, lean and torso
  twist. Idle breathes, looks around and blinks. Sit after
  9 seconds alone. Jump flares the arms and splits the legs.
  Sailing sits with the right hand back on the tiller.
- Close up button top right, with Front, Side and Back
  views, moves the camera in on the character. Day, Dusk and
  Night stay where they were.
- Small fix found on the way: the camera up vector in
  `src/planet.js` was used but never defined. It is defined
  now, and the harness checks for it.

Code: `src/character.js` (model and poses), `src/planet.js`
(close up camera), `src/input.js`, `src/ui.js`, `src/state.js`,
`styles.css`, both index shells. Tests: `tests/harness.mjs`,
47 checks, including pose targets summing to 1, blend easing,
finite bounded angles for every pose, walk swing signs, sit
timer, seated sailing arm, blink, and the close up controls
in both shells.

Known limits: the preview was screenshot-checked front, back,
side and jump, and approved 26 Dec 2026. Walk mid-stride, the
idle sit and the seated boat pose could not be captured by
the preview probe, and the repo copy has no browser render
check in this environment, so the live page wants eyes on
those poses. Screenshots for this entry are outstanding,
same as the others.

## Redesign stage 3: boat and props (26 Dec 2026)

Third stage of the staged redesign. The boat read as a crate
with a plain sail. Atmosphere and character were already done
in stages 1 and 2 and did not change here.

- Dinghy hull lofted from seven stations, stern to bow: wide
  amidships, pinched bow, flat transom. Painted brick stripe
  along the topsides, gunwale rail following the sheer line,
  two plank seams a side, pale interior skin, floorboards
  with gaps and three thwart benches. The aft bench height
  matches the seated pose lift, so he sits on it, not in it.
  The boat is 1.58 units long. The oceans are small, so the
  boat stays small.
- Billowing striped mainsail on a grid, boom swung out to
  starboard so the sail clears his head, plus a jib. Rigging:
  forestay, backstays, shrouds, mainsheet. Pennant at the
  masthead. Tiller reaches forward to the seated right hand,
  rudder blade behind the transom.
- Cargo: crate with battens, barrel with hoops, coiled rope,
  shipped oar along the port side.
- Caged stern lantern with a warm halo and point light at
  night, same glow curve as the house windows and lamps.
- Water: fading foam wake dropped behind the stern, bow foam
  that grows with speed, heel into turns eased frame to
  frame, gentle bob and yaw while moored. Boarding is still
  near-instant and A and D still steer left and right.
- Dock rebuilt: planks with gaps, side beams, capped posts
  in pairs, rope swags down one side, a cleat at the water
  end and a sagging mooring line redrawn each frame from
  cleat to bow while moored. It hides when you sail.
- Houses: layered tile roofs with ridge caps, window frames
  with mullions and sills front and side, door frame, lintel
  and knob, stone foundation, chimney pot with the smoke
  starting above it.
- Fences have two rails between capped posts. Lamps have
  cage bars, a tray, a base and a night halo. Trees gained
  a second smaller crown, instanced for the scattered ones
  so it stays one extra draw call.
- Sail button top right puts you straight in the boat on
  deep water near where you stand, reading Step ashore while
  sailing. The search walks rings outward from where you are,
  so it finds water or land if any exists within reach.
  Close up and Day, Dusk, Night stay where they were.

Code: `src/boat.js` (dinghy, dock, mooring, Sail button),
`src/settlement.js` (houses, fences, lamps), `src/scatter.js`
(second crown), `src/planet.js` (lamp and lantern halos),
`src/main.js`, `src/input.js`, `src/ui.js`, `src/state.js`,
`styles.css`, both index shells. Tests: `tests/harness.mjs`,
69 checks, including dinghy part count, heel sign and clamp,
dock mooring and line sag, Sail button boarding on deep
water, sailing distance, wake, Step ashore landing on land,
house and tree part counts, and the Sail button in both
shells.

Known limits: the preview was screenshot-checked at phone
width and approved 26 Dec 2026. Desktop framing, held-key
steering and the repo copy have no browser render check in
this environment, so the live page wants eyes on those. The
boat can still sail through the rock islet. Screenshots for
this entry are outstanding, same as the others.

## Declutter and movement pass, 27 Dec 2026

Too many options on screen. Fourteen buttons was inspection
tools leaking into the finished piece. The rule now: the screen
shows what you need to play, time cycles itself, view buttons
go, the rest sits behind one Menu, the hint fades.

- Removed: Day, Dusk, Night, Close up, Front, Side, Back, the
  permanent Sail button, and the Use button. Screen now: title,
  Stones and Seed small, one Menu, Plant, Raise and Rain with
  drawn icons bottom centre, touch stick and round Jump button
  on touch only, Sail only near the boat or wading, Step ashore
  while sailing. Menu holds New planet, Sound, Postcard, How to
  play, and the project links on the site root. Hint names the
  controls for the device and fades after 5.5 seconds.
- Sun cycles itself over 300 seconds. `SUN_DIR` rotates in
  place around the axis across the base direction, so lights,
  sun and moon discs and shader uniforms follow with no extra
  wiring. Far side is still night, dusk still glows.
- Tools act on press. Tap or click Plant, Raise or Rain, or
  press 1, 2, 3 on PC. No selected tool. Hold Plant to keep
  planting every 450ms, hold Raise to keep raising, a tap of
  Raise leaves a small mound, Rain toggles off early with
  growth scaled to how long it fell and stays lit while
  falling. Plant and Raise refuse from the boat. Rain works.
  Touch is a coarse primary pointer, so a touchscreen PC driven
  by mouse gets keys and no stick or Jump button.
- Movement: fixed 120Hz physics step, capped at 12 a frame,
  frame time clamped, NaN guards. Walk velocity eases in and
  out, heading eases, body leans into turns. Camera is a
  critically damped spring, stiffness 38, correct sign,
  framed at spawn with zero velocity, distance and pitch
  clamped, NaN re-snap. Boat thrust direction eases, drag and
  heel as before with a tighter heel clamp.
- Boat and islet: colliders carry a kind. The boat collides
  with the rock islet only, sliding round a grazing pass and
  stopping head-on at 0.090 rad. Islet stone pickup is wider,
  0.115 against 0.075, so bumping the rocks collects it. Step
  ashore near the islet lands on the rocks with auto-boarding
  suppressed until clear. Elsewhere Step ashore searches a
  ring for gentle land and stays sailing if there is none.

Code: `src/movement.js` (new, pure maths), `src/main.js`,
`src/input.js`, `src/tools.js`, `src/character.js`,
`src/boat.js`, `src/planet.js`, `src/collision.js`,
`src/settlement.js`, `src/ui.js`, `src/audio.js`,
`src/config.js`, `src/state.js`, `src/world.js`,
`src/atmosphere.js`, `styles.css`, both index shells. Tests:
`tests/harness.mjs`, 94 checks, including sun cycle values,
fixed-step caps, walk ease timing at 30, 60 and 120fps, camera
spring bounded at all three rates, islet head-on stop and
grazing slide, contextual Sail, stone radii, step ashore on
the rocks, no-shore refusal, immediate and held tools, rain
toggle, boat refusal, and removed buttons absent from both
shells.

Known limits: the preview was screenshot and probe checked on
phone and approved 27 Dec 2026. Desktop capture timed out in
the checker, so no Jump button and no stick on PC is
code-verified, not screenshot-verified. The repo copy has no
browser render check in this environment. Walk and boat feel,
and the PC controls, want eyes and hands on the live page.
Screenshots for this entry are outstanding, same as the others.

## Movement smoothness, 31 Dec 2026

Walking still did not feel smooth. Audit first, then fix.
Causes ranked: no render interpolation with a rigid camera,
triple lag across velocity, heading and camera, heading
facing the wish instead of travel with an nlerp stall at
180 degrees, direction lock fighting auto-follow, terrain
height snap, pre-collision animation, and gait phase at
3.86 rad per unit sliding the feet at half ground speed.

- Camera-relative WASD and stick recomputed every physics
  tick from the camera frame, projected onto the tangent
  plane, facing as fallback. Direction lock removed.
- Camera heading independent: parallel transported while
  walking, dragged by the player, slow gated align only
  while pushing forward with an undragged view. A, D and S
  never swing the camera. Wide raised framing and
  canopy-only fade unchanged.
- Velocity 11/s accel, 16/s stop, 19/s reverse. Top speed
  stays 2.2. Stick deadzone 0.12, curve 1.35, hysteresis.
  Facing by signed angle, 10/s capped at 8 rad/s, following
  actual travel while moving.
- Render interpolation prev to current at accumulator
  alpha: direction, heading, radius. Camera smoothed on
  the same clock. Terrain visual radius smoothed, body up
  45 percent toward the terrain normal.
- Gait phase from post-collision ground covered, 5.6 rad
  per unit at full swing, amplitude scales with actual
  speed, bob at mid-stance. Wall contact strips the
  into-wall wish so sliding does not buzz.

Measured before and after in docs/movement.md: start to
90 percent speed 0.52s to 0.22s, stop 0.48s to 0.20s,
90 degree turn 0.57s to 0.23s, 180 heading stall fixed at
0.49s, 144Hz render step CV 0.45 to about 0.004, route end
spread across 30 to 144fps under 0.002 units.

Code: `src/movement.js`, `src/input.js`, `src/character.js`,
`src/planet.js`, `src/main.js`, `src/state.js`, both index
shells, `docs/movement.md`. Tests: `tests/harness.mjs`,
153 checks, including facing turn cap and 180 completion,
wish fallback, camera gate, stick hysteresis, contact
strip, gait rates, start, stop and turn timings, 144Hz
interpolation, frame-rate route ends, wall animation speed,
and Raise, logo, Plant and Rain staying gone.

Known limits: feel is judged on the live page, desktop
first, phone stick sweep second. Sailing is not
interpolated. The 180 turn backpedals briefly. Marker
movement-smooth-2026-12-31 in hint and menu, both shells.

## Rounded-world movement and camera follow, 31 Dec 2026

Movement still felt off after the smoothness pass: the
rounded world changed the feel. Radius 10, camera 10.8
away, so walking rotates the whole frame about 12.6
degrees a second at top speed, and anything with its own
smoothing lag in that frame behaved differently by
direction of travel: world-space camera lerp cutting the
chord, camera up slerp tilting the horizon, gated align
turning the input frame under a held W, terrain-normal
body lean, eased ground radius, and surface speed rising
on high ground.

- Stable tangent frame by default: camera up is radial up
  exactly, camera offset exact in the frame, body up
  radial, ground radius exact on the interpolated
  direction, angle step divided by ground radius and
  slope stretch so surface speed is constant uphill,
  downhill, high and low. Input read in the same frame
  every tick, so W/A/D/S mean the same screen directions
  everywhere. ?movement=current keeps the previous lags
  for compare, no switcher on screen.
- Camera auto-follow: the view forward eases behind his
  heading inside the tangent frame, camHeading turning
  and camYaw unwinding about radial up under one capped
  swing budget (rate 3.0, cap 2.2 rad/s moving, gentler
  idle), so pitch, distance and horizon roll stay exact.
  Dragging overrides for 1.6 seconds after the last drag
  movement. A and D strafe first; held, the camera swings
  behind travel. A wish anchor (the view forward when the
  input direction was chosen, parallel transported) keeps
  held inputs straight while the camera swings; a new
  direction re-anchors to the current view.

Measured in the harness: input direction error 0.00
degrees max over 24 positions x WASD, surface speed 2.05
to 2.25 u/s, camera roll, pitch and distance constant to
floating point; follow settles 90 degrees to within 5 in
1.09s and 180 in 1.81s, held A, D, S and W+D end with
view error under 6 degrees and net/path 1.0000.

Code: `src/movement.js`, `src/planet.js`,
`src/character.js`, `src/input.js`, `src/state.js`,
`src/ui.js`, both index shells, `docs/movement.md`.
Tests: `tests/harness.mjs`, round-frame and follow checks
included. Marker movement-follow-2026-12-31 in hint and
menu, both shells. Feel judged on the live page, desktop
first.


## Bigger world and discoveries, 1 Jan 2027

Radius 16, up from 10, area 2.56 times. Query compare at
13 and 20, no switcher. Houses, boat, traveller, stones and
camera keep their physical size; spacing and pickup angles
convert through angleForUnits.

Eight named places: standing stones near the village,
lighthouse, waterfall, forest clearing, high cairn, beach
cove, old dock, crystal cave. Placed by rule on standable
ground, about 9 units apart at least, scatter cleared from
each footprint. Walking close finds a place, the toast
names it, Found counter top right. Discoveries save per
seed in localStorage under tiny-worlds-small-planet-v1.
Reset discoveries is in the Menu.

Biomes: meadow, dry, lush and cold from warmth and wetness
noise fields, tinting ground and canopy, blended edges.
Scatter scales with area, capped for phone performance.
Marker bigger-world.

## Biomes and landmarks, 1 Jan 2027

Ground: two tones per biome (meadow #79B657/#A8C86B, dry
#D9B36C/#C48B4A, lush #3E7D4E/#2F6245, cold
#DDE8EC/#B9CED8) picked per face by jitter, so borders
dither across the 1.5 to 3 units the weights take to
cross, with a faster noise field fingering the edges.
Slope rock tints rust in dry country, blue-grey in cold,
mossy in lush. Shore sand, snow low and patchy in cold.

Species: round meadow crowns, tiered cold pines, broad
layered lush canopy, flat angular dry scrub, plus lush
ferns, cold shards, and biome-tinted tufts, flowers,
bushes and rocks at biome densities. All instanced,
capped. Placed flower patches, bare trees and planted
trees carry clear-radius tags so house and landmark
clearing removes them properly.

Air: one capped particle system round the traveller,
55 to 90 visible by biome: pollen, dust, leaf motes and
night fireflies, falling snow. Fog thickens in lush,
pales in cold, warms and thins in dry.

Places: terrain-seated aprons (2.4 to 3.6 units), worn
paths and signposts where there is an approach, props
seated on sampled ground, bases sunk. Waterfall and cave
face downhill, dock and cove face the water, lighthouse
door faces land. Colliders follow the silhouette (ring
stones one by one, hut as well as tower) and camera
occluders are registered solid, canopy-only fade
unchanged. Beam, ribbons, fireflies, sparkle, mist,
foam, lanterns and the cairn flag animate from one
registry with emissive and additive fakes, no point
lights. Placement relaxes in steps and falls back
rather than dropping a place, with a report on state.

Purpose note stays open: this pass is visual. It is
still a walking simulator with discoveries; the game
loop question is not answered here.
Marker biomes-landmarks.
