# Revisit checklist

Seven projects are live. Before building more, go back over each one
and check it properly. The harness checks prove the logic. They do
not prove the look or the feel. That needs eyes on a phone and a
desktop.

Work through one project at a time. Tick a box only after looking.
Write down what is off, fix it, then tick.

## Every project

- [ ] Open it on a phone. Layout clean, labels readable, no scroll.
- [ ] Open it on a desktop. Same check at a wide window.
- [ ] First five seconds: is it clear what to do?
- [ ] Ten minutes in: is there still something to do?
- [ ] Every control in the hint text does what it says.
- [ ] Sound on and off. Nothing harsh, mute works.
- [ ] Screenshot for the docs, taken from the live page.
- [ ] README matches the piece as it is now. Controls, limits, links.

## Ink Tray

- [ ] Drop, comb and stylus all feel right with mouse and touch.
- [ ] Hold to grow a drop. Growth speed feels calm, not slow.
- [ ] Undo and clear. No hang, no leftover ink.
- [ ] Save print. PNG downloads with no interface in it.
- [ ] Colours on paper still read as indigo, ochre and brick.
- [ ] Fast bake, 28 Dec 2026: drop 100+ drops and comb through
      them on a real phone. Each release should feel instant, no
      slowdown as the tray fills, thin rings should sharpen back
      up a moment after you stop. Menu holds Clear and How to
      play, hint fades once you start. Marker
      ink-fast-2026-12-28 in the hint and menu footer.

## The Room

- [ ] Orbit and zoom. Limits stop before the room breaks up.
- [ ] Tap every pokeable. Found counter reaches 16 of 16.
- [ ] Glass wall and balcony read well. Blind up and down.
- [ ] Fish tanks, drawers, stool and both balcony chairs in place.
- [ ] Pegboard tap toggles the edge lighting. No flash.
- [ ] Day and night. Night is dim, not muddy.
- [ ] Declutter, 28 Dec 2026: no Day/Night buttons, light cycles
      itself over 240 seconds (80 day, 40 dusk, 80 night, 40 dawn,
      opens mid-day), amber dusk and dawn, lamp eases on and off
      unless poked. One Menu: Light jump, Sound, How to play,
      Reset found. Hint fades at 16 seconds or first find.
      Marker room-declutter-2026-12-28 in hint and menu footer.
- [ ] Building view, 28 Dec 2026: Lochlann picked the building
      exterior and left it there. Room sits in a grounded block
      slice, street below, brick row across, no exterior switcher.
      Mapping the entire flat properly is deferred to a later date.
      Marker room-building-2026-12-28 in hint and menu footer.
      Check phone and desktop framing, ground corner in frame,
      day, dusk and night.

## Small Planet

- [ ] Hold W for ten seconds, then after dragging the camera. The
      character walks straight, no circling.
- [ ] A and D go left and right on land and in the boat.
- [ ] Wade in. The boat appears fast and sailing feels smooth.
- [ ] Run aground, step off, get back in. Boat stays where left.
- [ ] Walk to the far side. Sky fades through dusk, night is
      readable, lamps and windows lit.
- [ ] Houses and fences block with sliding. Trees walk through.
- [ ] Backpack and scarf look right walking, sitting and sailing.
- [ ] Same traveller, 28 Dec 2026: this piece now builds him from
      `shared/traveller3d.js` like the others, no local copy.
      Geometry and pose numbers identical to the stage 2 build,
      so nothing should look different. Marker
      small-planet-shared-2026-12-28 in hint and menu, both shells.
- [ ] Frozen split scale, 28 Dec 2026: traveller 0.88 beside
      a 1.55 door, house footprint 4.13 by 3.35, dinghy 2.58
      with seated pose and tiller hand, trees about 3.20.
      Check spawn, village spacing, sailing room and phone
      readability walking. Marker
      small-planet-scale-2026-12-28 in hint and menu, both
      shells. Pushed 32eb18e, live.
- [ ] Controls and camera, 28 Dec 2026: stick, Jump, tools,
      Sail and Menu all answer on the phone, pinch zooms, drag
      looks. Houses and trees pull the camera in or fade
      instead of covering the frame, seed 408907 included.
      Walk, village and boat framing judged separately.
      Marker small-planet-camera-2026-12-28 in hint and menu,
      both shells. Preview only, not pushed.
- [ ] Camera inside geometry and stuck on building, 29 Dec
      2026: camera never inside house, tree, lamp, fence or
      terrain, no black frame, traveller readable at seeds
      478606, 202289 and 408907, day and night, village and
      boat. Running into a building from any angle slides
      round corners or stops head-on, never sticks, reverse
      always escapes. Marker
      small-planet-camera2-2026-12-29 in hint and menu, both
      shells. Preview only, not pushed.
- [ ] Wide raised camera, calm movement, desktop first,
      29 Dec 2026: approved from phone preview. Desktop
      10.8, pitch 0.74. Phone 13.0, pitch 0.80. Only tree
      canopy ghosts. Roofs, walls, trunks, boat, clouds and
      props solid. Plant, Rain and Raise gone.
      Check desktop walk, village, forest, boat and night,
      phone still works, no camera zoom or swing. Marker
      small-planet-desktop-2026-12-29 in hint and menu,
      both shells.
- [ ] Houses, 29 Dec 2026: B Village at 0.70, no visible
      switcher. Check desktop close, village side view and
      night, traveller beside the door, phone sanity.
      Houses sit on stepped stone foundations with no
      floating underside on slopes or shorelines, door
      meets the ground, path and fence clear the walls.
      Marker small-planet-houses-2026-12-29.
      No Raise button, no on-screen title.
- [ ] Movement smoothness, 31 Dec 2026: desktop WASD start,
      stop, A/D strafe with no camera swing, S turn round
      with no moonwalk, drag camera then hold W straight,
      village walls slide without buzz, slopes keep boots
      planted. Phone held stick sweep up, right, down
      without release. Marker movement-smooth-2026-12-31
      in hint and menu, both shells.
- [ ] Rounded-world movement, 31 Dec 2026: walk W, A, D
      and S for a full lap and across slopes, same speed
      and screen direction everywhere, horizon level, no
      tilt when strafing, boots planted uphill and down.
      Compare ?movement=current. Marker
      movement-round-2026-12-31 in hint and menu, both
      shells.
- [ ] Camera follow, 31 Dec 2026: hold D and A, camera
      swings behind travel and path stays straight; hold
      S, view swings round behind him; W+D diagonal does
      not spiral; drag to look sideways, release, view
      eases back behind him; W is screen up after every
      swing. Desktop WASD and phone stick sweep. Marker
      movement-follow-2026-12-31 in hint and menu, both
      shells.
- [ ] Bigger world, 1 Jan 2027: radius 16, lap about 46
      seconds, village and traveller the same physical
      size. Eight named places to find, standing stones a
      short walk from the village, Found counter ticks and
      discoveries save per seed; Reset discoveries in the
      Menu clears the current seed only. Meadow, dry, lush
      and cold biomes blend into each other. Compare
      ?radius=13 and ?radius=20, no switcher on screen.
      Marker bigger-world in hint and menu, both shells.
- Note, 1 Jan 2027: the world size is good for now.
      Biomes and landmarks need a lot of work. The purpose
      and game loop are unclear - currently it is a walking
      simulator. Next work is that: a purpose and game
      loop for the world, and better biomes and landmarks.
- [ ] Biomes and landmarks, 1 Jan 2027: four biomes with
      their own ground, tree silhouette, understorey,
      density, particles and fog. Eight places rebuilt
      with ground-following aprons, paths, signposts,
      slope and shore orientation, silhouette colliders
      and camera blockers, beam, ribbons, fireflies and
      sparkle. Check desktop each biome and each place,
      day and night, phone sanity, no switcher, canopy
      fade only. Marker biomes-landmarks in hint and
      menu, both shells. Biomes and landmarks improved;
      purpose and game loop still open, still a walking
      simulator with discoveries.
- [ ] Atmosphere stage 1 (26 Dec 2026): sky is a gradient, never
      flat white. Dusk glows toward the sun, night stays readable.
      Day, Dusk and Night buttons removed 27 Dec 2026, the sun
      cycles itself instead.
- [ ] Clouds are puffy with shaded undersides and do not fill
      the frame edge at spawn. Blob shadows drift with them.
- [ ] Soft shadows ground the character, trees and houses.
      Ocean has sky reflection and sun glint, foam shoreline
      reads soft. Far side melts into fog.
- [ ] Repo copy has had no browser render check. The preview
      was screenshot-checked and approved 26 Dec 2026, so the
      live page wants eyes on it against that memory.
- [ ] Character stage 2 (26 Dec 2026): face, hat, backpack
      straps, bedroll and scarf tail clear of the pack. Close up
      buttons removed 27 Dec 2026, drag and pinch do that job.
- [ ] Walk cycle mid-stride, idle sit after 9 seconds, jump
      pose and seated sailing pose with hand on the tiller.
      These could not be captured in the preview probe.
- [ ] Poses blend without snapping: walk to idle, idle to
      sit, boarding into the seated pose.
- [ ] Boat stage 3 (26 Dec 2026): dinghy hull, stripe,
      benches, billowing sails clear of his head, rigging,
      tiller to the seated hand, cargo. Reads as a boat at
      gameplay distance and close up, phone and desktop.
- [ ] Wake and bow foam at speed, heel in turns, bob and
      yaw while moored. Lantern halo at night.
- [ ] Dock planks, posts, rope swags and the mooring line
      to the bow. Line hides when sailing.
- [x] Declutter (27 Dec 2026): Day, Dusk, Night, Close up,
      Front, Side, Back, permanent Sail and Use removed. One
      Menu, contextual Sail, hint fades. Preview approved.
- [x] Tools acted on press then; all tool buttons removed
      29 Dec 2026. PC has no stick or Jump
      button. Preview approved, desktop still wants a live look.
- [x] Sun cycles itself over 300 seconds, far side still night.
- [x] Movement pass: fixed 120Hz physics, eased walk and boat
      thrust, clamped spring camera. Harness measured at 30, 60
      and 120fps. Feel wants hands on the live page.
- [x] Boat slides to a stop on the rock islet instead of
      sailing through it. Step ashore near the islet lands on
      the rocks.
- [ ] Sail shows only near the boat or wading. Step ashore
      lands on land. Held-key steering A left, D right.
- [ ] House tile roofs, window frames, foundations and
      chimney pots. Fence rails, lamp cages and halos,
      second tree crowns.
- [x] Tool buttons removed 29 Dec 2026: Plant, Rain, Raise.
- [ ] Five stones collectable, fifth one by boat.
- [ ] Screenshots: the five shots in
      `projects/small-planet/docs/screenshots/README.md` are still
      outstanding and the links in `features.md` are broken until
      the PNGs land.

## Endless Hills

- [x] Declutter, 27 Dec 2026: one Menu (New hills, Postcard,
      Sound, How to play), tools apply at once (1 Plant, 2 Rain,
      3 Flag, hold Plant repeats), no Use button, Jump and stick
      touch only, hint fades. Fixed-step movement, clamped
      camera spring, gradient sky and jointed traveller aligned
      with Small Planet. Marker endless-hills-declutter-2026-12-27.
- [ ] Same traveller, 28 Dec 2026: shared model and poses from
      `shared/traveller3d.js`, canonical Small Planet build.
      Marker endless-hills-traveller-2026-12-28. Tick after a
      live look from front, side and back, walking and jumping.

- [ ] Hold W for ten seconds, then after dragging the camera. No
      circling, no heading drift.
- [ ] Walk a long way. Terrain keeps generating, no seams, no
      slowdown as chunks recycle.
- [ ] Ponds sit in the dips. Shores and snow line look right.
- [ ] Day to night over the full cycle. Dusk fades, night readable,
      fireflies out.
- [ ] Weather rolls in and clears. Rain, and snow up high.
- [ ] Plant, Flag and Rain tools. Wet planting refusal is clear.
- [ ] Finds: standing stone, cabin with lit window, message bottle.
- [ ] Seed in the URL reproduces the same hills. Postcard saves.

## Event Horizon

- [ ] Drag and release to throw, mouse and touch. The dashed path
      matches where the planet actually goes.
- [ ] Orbits hold as clean ellipses, no flower shapes on tight
      passes. Slingshot round the hole feels fast, and the planet
      does not stretch into a carrot.
- [ ] Planet types 1 to 4. Ringed planet reads as ringed.
- [ ] Eating flares the disc and the hole grows.
- [ ] Collisions merge. Counters and captions fire when they should.
- [ ] Disc and arcs read as one connected shape, merging at the
      sides with no dark gap bands. Streaks flow, shadow stays clean
      black, bent stars round the rim. Two-field shader ported with
      exact preview formulas 26 Dec 2026. The preview was
      screenshot-checked against the reference at default, mid,
      edge-on, top-down, below and zoomed views and approved from a
      phone. The repo copy itself has not had a browser render
      check, so the live page wants eyes on it.
- [ ] Arcs at every viewing angle: dome over the top and under the
      bottom at the default view, still there at mid elevations,
      bright ring hugging the shadow top-down, mirrored from below.
      The arc never fades out. That was the fault in the 25 Dec
      live build.
- [ ] Look mode: one finger orbits right round the hole, flick
      inertia feels right, disc thins edge-on and rounds out from
      above, staying a smooth ellipse at mid elevations with no
      eye or diamond distortion. Zoom right in close, then Reset
      eases home.
- [ ] Portrait phone: whole disc fits the width, hole above the
      middle, counters and controls clear of the right edge, planet
      types readable on their strip.
- [x] Declutter 27 Dec 2026: one Menu (pause, clear, reset,
      postcard, sound, how to play), gravity/time sliders that dim
      when untouched, zoom buttons gone, hint fades. Shader,
      orbits and character untouched in that pass.
- [ ] Same traveller, 28 Dec 2026: shared model from
      `shared/traveller3d.js`, canonical Small Planet build,
      waving on the rock, scarf streaming toward the hole.
      Marker event-horizon-traveller-2026-12-28. Tick after a
      live look at default, mid and top-down: hat band,
      bedroll, face three-quarter, arcs unchanged over and
      under the shadow.
- [ ] Character on the rock: hat, backpack, scarf streaming in,
      inside the portrait frame.
- [ ] Gravity and time speed toggles. Pause, clear, reset, mute.
- [ ] Postcard saves the view as a PNG.

## Collapse Village

- [ ] Tap ghost tiles on a phone. Picking lands on the tile
      tapped, ripples show, board fits portrait with margins.
- [ ] Force River, Road, House and Trees. Banks, bridges and
      front doors facing roads appear. Refusals read clearly
      and never corrupt the board.
- [ ] Lock tiles, re-roll the rest. Locked tiles stay put.
- [ ] Undo steps back cleanly, including after a re-roll.
- [ ] Auto at each speed, pause mid-run. Village completes.
- [x] Declutter, 27 Dec 2026. One tool row and one Menu, day
      and seasons cycle on their own, walker steering eased.
      Marker collapse-declutter-2026-12-27.
- [ ] Same traveller, 28 Dec 2026: flat drawing fed by
      shared/character-spec.js, brick brimmed hat with ochre
      band, face walking toward the camera, pack and bedroll
      walking away, scarf trailing. Marker
      collapse-traveller-2026-12-28. Tick after a live look
      day and night, both facings.
- [ ] Board centred on a tall phone, 28 Dec 2026: island in
      the middle of the band between the top labels and the
      tool row, counters stacked under the title clear of the
      board and clouds, taps still landing on the tile under
      the finger. Marker collapse-layout-2026-12-28. Tick
      after a live look.
- [ ] Four seasons and night on a phone. Windows and lamps
      lit, ghost dots still readable at night, season fade
      smooth with no snap.
- [ ] Character wanders the streets and survives a re-roll.
- [ ] Reseed changes the URL seed and the same seed rebuilds
      the same arrival village. Postcard PNG has no interface.
- [ ] Counters and both control strips clear of the right edge
      on a narrow phone.
- [ ] Repo copy has had no browser render check. The preview
      was screenshot-checked and approved 26 Dec 2026, so the
      live page wants eyes on it against that memory.

## Parcel Island

- [ ] Hold W and steer. A goes left, D goes right, driving
      feels right at speed and in corners. Space drifts.
- [ ] Pick up at the depot, follow beacon and chevron,
      deliver in time. Combo time banks onto the next parcel.
- [ ] Fourth parcel goes to the lighthouse keeper.
- [ ] Ramps launch, air tilt and landing squash read well.
      Crates, cones and barrels knock over.
- [ ] Harbour quay and dock drive as decks. Shallows splash
      and drag. Houses and fences slide, jumps clear fences.
- [ ] Secrets trigger: bell, gulls, bottle, golden parcel,
      cones, big air, drift, splash, night delivery, streaks.
      Hints list and counter update, toasts show.
- [x] Declutter done 27 Dec 2026: Day, Dusk, Night, Auto and
      view buttons removed, island cycles itself over 270
      seconds, one Menu holds postcard, sound, reset, how to
      play and secrets. Preview approved on phone.
- [x] Movement pass done 27 Dec 2026: fixed 120 Hz physics,
      spring-eased inputs, jerk-limited pull-away, IK legs on
      the pedals, clamped spring camera. The flipped-sign
      zoom-away glitch was found and fixed in preview.
- [ ] Same traveller, 28 Dec 2026: shared model from
      `shared/traveller3d.js`, canonical Small Planet build,
      brick scarf instead of terracotta. Marker
      parcel-traveller-2026-12-28. Tick after a live look
      from front, side and back, at rest and riding: hat
      band, scarf clear of the pack, bedroll, hands on the
      grips, boots on the pedals.
- [ ] Day cycle reads well live: windows and lamps lit at
      night, lighthouse beam turning, grass dark at night.
- [ ] Phone HUD: objective, counters, speed, Menu and touch
      pedals clear of each other and the edges. Postcard
      saves.
- [ ] Repo copy has had no browser render check. The preview
      was screenshot-checked, reviewed and approved 26 Dec
      2026, so the live page wants eyes on it.

## Repo level

- [ ] About description and topics pasted in on GitHub.
- [ ] Repo pinned on the profile.
- [ ] Social preview image set.
- [ ] README opens with a GIF or screenshot, not just text.
- [ ] Live demo links all checked from the README table.
- [ ] Root page is Small Planet, links to the other six projects.
- [ ] Licence, contributing guide and writing style still accurate.
