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
- Drag to look round. Scroll to move the camera in and out.
- R: back on the ring road. M: mute.
- Phone: Left, Right, Drift, Brake and Pedal buttons.
- Day, Dusk and Night buttons cross-fade the sky. Auto lap
  drives the ring for you. View buttons jump to the depot,
  harbour, church and lighthouse.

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
feats and streak milestones. The Secrets button lists hints
and what you have found. Postcard saves the view as a PNG.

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
  speed. Handbrake drops the grip, which is the drift.
  Circle colliders push out and keep the along-wall speed,
  which is the slide.
- `src/deliveries.js` - the round state machine: pickup,
  timer scaled by distance, combo time banked from fast
  deliveries, the keeper special every fourth parcel.
- `src/secrets.js` - the fourteen definitions and tracker.
- `src/sky.js` - pure sky colour maths. One sun-facing value
  drives sky, fog, lights, clouds and window glow, so day
  to dusk to night cross-fades with no switch.
- `src/island.js`, `src/buildings.js`, `src/trike.js` - the
  meshes: terrain, roads, sea, clouds, trees, fences, lamps,
  ramps, houses with framed windows on every side, the
  church bell, lighthouse beam, trike and rider.
- `src/input.js`, `src/ui.js`, `src/audio.js`, `src/main.js`
  - keys and touch pedals, plain text HUD, quiet WebAudio,
  boot, camera and the frame loop.

Checks: `node tests/harness.mjs` from this folder. It
measures acceleration, top speed, A left and D right, drift
slip against grip slip, frame rate independence, collision
sliding, the delivery loop, secret conditions, road and
quay heights, and sky continuity. 33 checks.

## Known limits

- The preview was screenshot-checked on desktop and phone
  and reviewed before this port. The repo copy has had no
  browser render check in the build environment, so the
  live page wants eyes on it: driving feel, ramp air, a
  completed delivery, secret triggers and audio.
- Best streak and found secrets last for the visit only.
- The trike can drive into deep water and slow to a crawl.
  Reset puts it back on the ring road.
