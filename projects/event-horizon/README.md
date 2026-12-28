# Event Horizon

Throw planets at a black hole. Slingshot them into orbits, or feed the
hole and watch the accretion disc flare. Part of Tiny Worlds.

Live demo:
https://lochy2000.github.io/tiny-worlds/projects/event-horizon/

Drag anywhere and release to throw. The dashed line is the path the
planet will take, worked out with the same physics that then moves it.
Two planets are already in orbit when the page opens.

## Controls

- Throw mode (the default): drag and release to throw a planet.
  Longer drag, faster throw.
- Look mode: drag to orbit right round the hole, with a bit of
  inertia when you flick it. Tap Throw and Look above the planet
  labels, or press L.
- 1 to 4, or the labels at the bottom: rocky, ocean, ringed, moon.
- Right-drag, or two fingers: orbit the camera in either mode.
  Arrow keys orbit too.
- Scroll, pinch, or the + and - keys: zoom from the framed view
  right in close to the disc. There are no zoom buttons.
- Gravity and Time sliders, bottom right: gravity 0.50x to 1.80x,
  time 0.25x to 3.00x. They dim when left alone and wake on tap.
  G and T nudge them and wrap round.
- Menu, top right: pause, clear, reset, postcard PNG, sound and
  how to play. Reset keeps the slider settings.
- Space: pause. C: clear planets. R: reset the hole and ease the
  camera home. M: mute.

Counters at the top right track thrown, eaten, in orbit and the best
orbit so far. Captions mark the first orbit, a full loop, a slingshot
escape, a merge and feeding ten planets.

## How it works

Gravity is Newtonian, pulled toward one point, with a small softening
length so the force stays finite near the centre. Planets move with a
velocity Verlet integrator at a fixed 240 steps per second, so orbits
hold their shape and the feel does not change with frame rate. The aim
line runs the same integrator at the same step. Planets that meet
merge and keep their combined momentum. Planets that cross the
horizon are eaten: the hole grows a little, gravity rises with it,
and the disc flares.

The softening length is 0.08 and it matters. At the old 0.35 the
softened force bent tight ellipses into flower shapes, about 5
degrees of precession per orbit on a close pass, and planets
stretched to 3.6 times their length swinging by. Now precession is
under 0.2 degrees per orbit and stretch is capped at 1.32 times,
only very close in. The harness measures both. Trails are sampled by
distance travelled rather than time, so fast passes draw smooth
curves instead of straight chords.

The hole is one camera-facing shader, not separate meshes. Earlier
versions drew a flat disc ring plus two arc segments, and they read
as two rings with a dark gap where they should join. The current
shader composites two fields: a direct disc field in ellipse
coordinates, and a lensed arc field over it. The far side of the
disc bends over the top of the shadow and under the bottom, merging
into the disc plane at both sides, and the near side crosses in
front of the shadow. Streaks flow round the disc like brushed
metal, inner material lapping the outer, one side brighter. The
disc thins edge-on and rounds out as the camera orbits up, staying
a true ellipse at every elevation.

The arc has no strength fade at any elevation. Low down it is a
dome over and under the shadow. Rising toward top-down it opens
into a bright ring hugging the shadow inside the disc. Bent light
wraps the hole from every viewpoint, so the arcs are always there,
only their shape changes. Two earlier attempts got this wrong in
opposite ways. A single warped field pinched the disc into an eye
shape with pointed sides at mid elevations. The next port kept the
ellipse but faded the arc out as the camera rose, and lost the arc
over the top at normal viewing angles. The two-field version was
built as a preview, screenshot-checked against reference images at
default, mid, edge-on, top-down, below and zoomed views, and
approved from a phone on 26 Dec 2026 before its exact formulas
were ported here. The harness mirrors the shader alpha formulas
and checks the disc outline is an ellipse and the arc is present
over and under the shadow at 2, 13, 34 and 77 degrees elevation.
A second pass draws the warm glow with no depth write, so faint
glow never hides a planet behind it. The main pass writes depth, so
planets and trails behind the hole are cut by the shadow and ones in
front draw over the disc. The starfield bends round the rim in its
vertex shader. It is a graphic trick, not a ray tracer.

The camera distance is fitted to the screen shape in `framing.js`.
Portrait phones get a much longer distance than desktops, worked out
from the horizontal field of view, so the whole disc and the character
fit the width with sky to spare. The hole sits above the middle of the
screen. Zooming in eases the look target onto the hole itself, down
to just outside the disc inner rim. Resizing or rotating refits round
the current zoom, and Reset eases back to the fitted view. Throw
speed is scaled against the circular orbit speed where the planet
starts, so a thumb drag of about half the start radius reaches orbit
speed at any camera distance.

The traveller on the rock is the same traveller as the other pieces,
built by the shared module in `shared/traveller3d.js`: brick hat with
an ochre band, ochre backpack, cream bedroll. He is holding on with
one hand and waving with the other, and his brick scarf streams
toward the hole. He is fine.

## Structure

No build step. `index.html` is a shell, `styles.css` holds the labels,
and `src/` holds the modules. `config.js`, `physics.js` and `sim.js`
are pure logic with no three.js, so `tests/harness.mjs` can check them
in Node: orbit stability, precession and energy drift on a tight
pass, prediction accuracy, eating, merging, achievements, stretch
cap, frame-rate independence, camera fit at phone and desktop shapes,
throw scaling. `framing.js` holds the camera fit maths.
`world.js` draws the hole and planets, `character.js` builds and
poses the traveller on his rock from the shared module, `input.js`
reads gestures, `audio.js` hums, `ui.js` labels, `main.js` wires it.

## Running it

ES modules need a server. From the repo root:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000/projects/event-horizon/`. Three.js
loads from a CDN, so it needs a network connection.

## Known limits

- The disc went through several looks on 25 and 26 Dec 2026:
  blended bands that read as soup on a phone, flat bands with
  separate arc rings, a continuous shader that pinched into an eye
  shape at mid elevations, and a port that faded the arc out. The
  two-field shader here was screenshot-checked as a preview against
  reference images at six viewing angles and approved from a phone
  before its exact formulas were ported. This repo copy itself has
  no browser render check in the build environment, so the live
  page still wants eyes on it, mid elevations especially.
- Throws happen in the plane facing the camera. You cannot throw a
  planet toward or away from you. Orbit the camera first instead.
- The lensing is one billboard shader. It always faces the camera
  and rolls with the disc plane. Nothing is ray traced, and a planet
  passing behind the faint outer disc is hidden by it, which is
  roughly right but not exact.
- Planet trails are capped at 340 points each. Old trail fades out.
