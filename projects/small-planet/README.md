# Small Planet

A tiny planet you can walk right round. Gravity pulls to the centre,
so the underside is just more ground and the far side is night.
Plant trees, raise hills, call down rain, find five standing stones.

Open `index.html` in a browser. It loads Three.js from a CDN, so it
needs a network connection. No build step.

## Controls

- WASD or arrow keys to walk. Shift to run. Drag to look around,
  scroll to zoom.
- Space to jump.
- 1, 2, 3 pick a tool: Plant, Raise, Rain. E uses it. Hold E with
  Raise selected to grow a hill under your feet.
- On a phone: left stick to walk, Jump and Use buttons on the right,
  tap a tool name to pick it.
- New planet, top right, rolls a fresh world. The seed is shown next
  to it. Same seed, same planet.

## How it works

The character is a direction on a sphere plus a heading. Position is
worked out from those two every frame, never stored. Up is always
the direction itself, so gravity to the centre needs no special
case. Walking rotates the direction vector about the axis across
the travel direction, then the heading is projected back onto the
tangent plane. That is the whole trick. The underside works because
nothing in the code knows which way is down.

Terrain height is a pure function of direction: seeded value noise
sampled in 3D, so there is no seam and no pinched pole. The mesh,
the character, the trees and the houses all call the same function,
so they agree on where the ground is. Raise adds a gaussian bump to
that function and recomputes the mesh. Everything seated on the
ground re-seats itself from the same function, so trees and the
character ride the hill up.

Colour comes from height and slope per face: sand at the shore,
grass, rock on steep ground, snow up high. The planet mesh is an
icosahedron, not a lat/long sphere, so the triangles stay even
everywhere. Trees, rocks, grass and flowers are instanced: hundreds
of objects, a handful of draw calls.

Day and night come from one number, the angle between the character
and the sun. Sky colour, light, stars, fireflies, lit windows and
the page text all read that number. Walk far enough and it gets
dark. Keep walking and it gets light again.

## Known limits

- The ocean is a flat sphere. You walk on it at sea level rather
  than swimming.
- Raised hills are capped, and there is no dig tool yet.
- Sound is a few quiet WebAudio blips. It starts after your first
  tap or key press, never on load.
- The standalone page has not had a full browser test pass yet.
  Walking, tools and re-rolling were checked in the hosted version
  this was rebuilt from.
