# Small Planet

A tiny planet you can walk right round. Gravity pulls to the centre,
so the underside is just more ground and the far side is night.
Plant trees, raise hills, call down rain, find five standing stones.
Wade into the sea and a boat appears under you. Sail it.

Open `index.html` in a browser. It loads Three.js from a CDN, so it
needs a network connection. No build step.

## Controls

- WASD or arrow keys to walk. A and D move left and right. There
  is no run key. One walk speed.
- Drag to look around, scroll to zoom. Space to jump.
- Wade into deep enough water and you are in the boat, straight
  away. Same keys steer. The boat drifts and turns slower than
  walking. Sail into the shallows to step off. The boat stays
  moored where you left it. Walk back into deep water near it to
  get back in. There is a dock near where you start, with the boat
  tied up.
- 1, 2, 3 pick a tool: Plant, Raise, Rain. E uses it. Hold E with
  Raise selected to grow a hill under your feet. Plant and Raise
  do not work from the boat. Rain does.
- On a phone: left stick to walk and steer, Jump and Use buttons
  on the right, tap a tool name to pick it.
- New planet, top right, rolls a fresh world. The seed is shown
  next to it. Same seed, same planet.

Houses and fences block you. You slide along them. Trees do not
block you. That is on purpose.

The fifth stone is on a rock islet out at sea. You need the boat.
There is a message bottle drifting near it.

## How it works

The character is a direction on a sphere plus a heading. Position
is worked out from those two every frame, never stored. Up is
always the direction itself, so gravity to the centre needs no
special case. Walking rotates the direction vector about the axis
across the travel direction, then the heading is projected back
onto the tangent plane. That is the whole trick. The underside
works because nothing in the code knows which way is down.

Input signs are worth a note, because they were wrong once. Right
on screen is forward cross up. A is -1 on that axis, D is +1. The
touch stick uses the same sign. Same for steering the boat.

Terrain height is a pure function of direction: seeded value noise
sampled in 3D, so there is no seam and no pinched pole. The mesh,
the character, the trees and the houses all call the same function,
so they agree on where the ground is. Raise adds a gaussian bump
to that function and recomputes the mesh. Everything seated on the
ground re-seats itself from the same function, so trees and the
character ride the hill up.

The boat is a height threshold. Every frame the code checks the
terrain height under the character. Below -0.2, the boat is under
you that same frame, with your walking momentum kept. No timer and
no fade, so it feels instant. Sailing is a tangent velocity vector
with drag, so the boat drifts. Sail where the height rises above
-0.05 and you step off. The boat moors at the last deep spot, not
up on the beach.

Collision is angular distance. Each house is a circle on the
sphere with a radius in radians. Fences are runs along a great
circle. If you step inside one, your direction is pushed out
along the tangent. The push only cancels the into-the-wall part
of the move, so you slide along walls instead of sticking.

Colour comes from height and slope per face: sand at the shore,
grass, rock on steep ground, snow up high. The planet mesh is an
icosahedron, not a lat/long sphere, so the triangles stay even
everywhere. Trees, rocks, grass and flowers are instanced:
hundreds of objects, a handful of draw calls. The ocean is a
small shader: vertices bob along their normal, two flat teals mix
by a moving band pattern. Foam is instanced discs sampled where
the terrain height is near sea level.

Day and night come from one number, the angle between the
character and the sun. Sky colour, light, stars, fireflies, lit
windows, path lamps, the boat lantern and the page text all read
that number. Walk far enough and it gets dark. Keep walking and
it gets light again.

## Known limits

- Raised hills are capped, and there is no dig tool yet.
- The boat can sail through the rock islet. It is small and the
  stone is the point. Collision for the boat is not done yet.
- Sound is a few quiet WebAudio blips. It starts after your first
  tap or key press, never on load.
- The standalone page has not had a full browser test pass yet.
  Stage 1 was playtested in the hosted version this was rebuilt
  from. Syntax and structure checks pass here.
