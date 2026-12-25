# Event Horizon

Throw planets at a black hole. Slingshot them into orbits, or feed the
hole and watch the accretion disc flare. Part of Tiny Worlds.

Live demo:
https://lochy2000.github.io/tiny-worlds/projects/event-horizon/

Drag anywhere and release to throw. The dashed line is the path the
planet will take, worked out with the same physics that then moves it.
Two planets are already in orbit when the page opens.

## Controls

- Drag and release: throw a planet. Longer drag, faster throw.
- 1 to 4, or the labels at the bottom: rocky, ocean, ringed, moon.
- Right-drag, or two fingers: orbit the camera.
- Scroll or pinch: zoom.
- Space: pause. G: gravity weak, normal or strong. T: time speed.
- C: clear planets. R: reset the hole. M: mute.
- Postcard button: save the view as a PNG.

Counters at the top right track thrown, eaten, in orbit and the best
orbit so far. Captions mark the first orbit, a full loop, a slingshot
escape, a merge and feeding ten planets.

## How it works

Gravity is Newtonian, pulled toward one point, with a small softening
length so the force stays finite near the centre. Planets move with a
velocity Verlet integrator at a fixed 120 steps per second, so orbits
hold their shape and the feel does not change with frame rate. The aim
line runs the same integrator ahead of time. Planets that meet merge
and keep their combined momentum. Planets that cross the horizon are
eaten: the hole grows a little, gravity rises with it, and the disc
flares.

The disc is a shader on a flat ring. Bands wind inward, faster near the
middle, and the side turning toward the camera is brighter. The bright
arcs over and under the hole are the far side of the disc bent by
lensing, drawn as two ring segments that always face the camera. The
starfield bends the same way in its vertex shader: stars near the rim
are pushed outward. It is a graphic trick, not a ray tracer, and it
reads well at this scale.

The character on the rock is holding on. His scarf streams toward the
hole. He is fine.

## Structure

No build step. `index.html` is a shell, `styles.css` holds the labels,
and `src/` holds the modules. `config.js`, `physics.js` and `sim.js`
are pure logic with no three.js, so `tests/harness.mjs` can check them
in Node: orbit stability, prediction accuracy, eating, merging,
achievements, frame-rate independence. `world.js` draws, `input.js`
reads gestures, `audio.js` hums, `ui.js` labels, `main.js` wires it.

## Running it

ES modules need a server. From the repo root:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000/projects/event-horizon/`. Three.js
loads from a CDN, so it needs a network connection.

## Known limits

- Not yet rendered in a browser by the author. The physics is checked
  in Node. The look needs a playtest.
- Throws happen in the plane facing the camera. You cannot throw a
  planet toward or away from you. Orbit the camera first instead.
- The lensing is faked with geometry and a vertex shader. Stars bend,
  the disc arcs are drawn, nothing is ray traced.
- Planet trails are capped at 220 points each. Old trail fades out.
