# Parcel Island

Drive a delivery trike round a small island village. Parcels
wait at the depot, each addressed to a house. Pick one up,
follow the beacon and the chevron, deliver against the clock,
chain deliveries to bank combo time. Every fourth parcel is
for the lighthouse keeper.

Live demo:
https://lochy2000.github.io/tiny-worlds/projects/parcel-island/

## Controls

- W or Up: pedal. S or Down: brake, then reverse.
- A and D, or Left and Right: steer. A is left, D is right.
- Space: handbrake. Hold it in a corner to drift.
- Drag to look round. The camera eases back behind the
  trike while you drive.
- R: back on the ring road. M: mute.
- Phone: Left, Right, Drift, Brake and Pedal buttons.
- The screen only shows the objective, timer, counters and
  speed. Postcard, sound, reset, how to play and the secrets
  list sit behind the one Menu button.
- The island cycles through the day on its own, 270 seconds
  a cycle: morning, midday, golden hour, dusk, night with
  lit windows and the lighthouse beam, then dawn.

## The island

A ring road round a village: depot, post office, church, ten
named houses, a harbour with a quay and dock you can drive
on, and a lighthouse on the north-west hill. Ramps launch the
trike. Crates, cones and barrels knock over. The harbour
shallows splash and drag. Houses and fences slide you round
them instead of stopping you dead, and a jump can clear a
fence.

Fourteen secrets hide in plain sight: the church bell, the
harbour gulls, a message bottle, a golden parcel, driving
feats and streak milestones. The Menu lists hints and what
you have found. Postcard saves the view as a PNG.

## How it works

No build step. Three.js 0.160 loads from unpkg through an
import map, so serve the repo root rather than opening the
file directly:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/projects/parcel-island/
```

The code is modules split by job, each with a header saying
what it owns:

- `src/config.js` - island layout: ring road, places, palette.
- `src/terrain.js` - pure height maths. One `heightAt` drives
  the mesh, the grounding, building pads and tree placement.
  The quay and dock are decks in `surfaceAt`, so the trike
  rides them instead of splashing.
- `src/driving.js` - pure arcade physics. Velocity vector,
  engine along the nose, lateral grip bleeding sideways
  speed. Inputs are spring-eased and engine force is
  jerk-limited, so pull-away builds instead of kicking.
  Handbrake blends the grip down, which is the drift.
  Circle colliders push out and keep the along-wall speed,
  which is the slide. Physics steps at a fixed 120 Hz, so
  the feel is the same at any display rate.
- `src/movement.js` - pure movement maths: the spring chase
  camera and the rider leg solver. The camera spring is
  critically damped with distance, lookahead and FOV hard
  clamped, and corrupt state re-snaps to spawn framing. An
  earlier flipped spring sign zoomed the camera away to a
  black screen; the harness now proves it stays bounded.
  Legs are two-bone IK, boots planted on the pedals, knee
  flex about 52 to 126 degrees over a pedal turn.
- `src/deliveries.js` - the round state machine: pickup,
  timer scaled by distance, combo time banked from fast
  deliveries, the keeper special every fourth parcel.
- `src/secrets.js` - the fourteen definitions and tracker.
- `src/sky.js` - pure sky colour maths and the day cycle.
  Keyframes over 270 seconds give one sun-facing value that
  drives sky, fog, lights, clouds and window glow, so the
  whole cycle cross-fades with no switch and no buttons.
- `src/island.js`, `src/buildings.js`, `src/trike.js` - the
  meshes: terrain, roads, sea, clouds, trees, fences, lamps,
  ramps, houses with framed windows on every side, the
  church bell, lighthouse beam, trike and rider. The rider
  is the same traveller as every other piece, built by
  `shared/traveller3d.js` from `shared/character-spec.js`:
  brick brimmed hat with an ochre band, brick scarf clear of
  the ochre backpack, cream bedroll. trike.js only adapts
  him to the saddle - seated lean, hands on the grips, legs
  solved onto the pedals, scarf spring in the wind. Marker
  parcel-traveller-2026-12-28.
- `src/input.js`, `src/ui.js`, `src/audio.js`, `src/main.js`
  - keys and touch pedals, plain text HUD, quiet WebAudio,
  boot, camera and the frame loop.

Checks: `node tests/harness.mjs` from this folder. It
measures acceleration, top speed near 24.4, 0 to 20 in
about 2.8 seconds, A left and D right, drift slip against
grip slip, the fixed timestep giving the same run at 30,
60 and 120 fps, steering reaching 90 percent in about 0.3
seconds, collision sliding, the delivery loop, secret
conditions, road and quay heights, sky continuity, the
270 second cycle keyframes, the camera staying bounded
through start, idle and driving at three frame rates plus
dt spike and NaN recovery, knee flex, and the shell having
no day, auto or view buttons, and the rider coming from
the shared traveller build with a brick scarf. 55 checks.

## Known limits

- The declutter and movement preview was screenshot-checked
  on desktop and phone, the camera zoom-away glitch was
  found on a real phone and fixed, and Lochlann confirmed
  the fix before this push. The repo copy has had no browser
  render check in the build environment, so the live page
  wants eyes on it: driving feel in hand, ramp air, a
  completed delivery, secret triggers and audio.
- Best streak and found secrets last for the visit only.
- The trike can drive into deep water and slow to a crawl.
  Reset puts it back on the ring road.
