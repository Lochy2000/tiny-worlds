# Planet maths

The tricks that make Small Planet work, in plain English. Each one
is also commented where it happens in the code.

## Seeded noise

Same seed, same planet. `src/noise.js` has mulberry32, a tiny
deterministic random generator, and 3D value noise: hash the
integer lattice corners around a point, then trilinear interpolate
with a smoothstep curve. Fractal sum stacks a few octaves, each
half the size and half the weight.

Noise is sampled in 3D on the sphere surface, not from a 2D
heightmap wrapped round a ball. That avoids the seam and the
pinched poles a wrapped heightmap gives you.

## Height as a function of direction

Terrain height is a pure function of direction:

```
h(dir) = fbm(dir * 1.7 + offset, 4 octaves) * 1.7
       + fbm(dir * 5 + offset, 3 octaves) * 0.3
       - 0.02
       + sum of player-raised gaussian bumps
```

Sea level is height 0. A point on the ground is
`dir * (R + h(dir))` with planet radius R = 10. The mesh, the
character, the trees and the houses all call `heightAt` in
`src/planet.js`, so they cannot disagree about where the ground is.

Raise adds a gaussian bump to that function:
`amp * exp(-d^2 / (2 * radius^2))`, where d is the angle between
the sample direction and the bump centre. The mesh recomputes and
everything seated on the ground re-seats from the same function,
so the character and nearby trees ride the hill up.

Colour is per face, from mean height and slope. Slope comes from
two nearby height samples. Sand near sea level, grass, rock on
steep or high ground, snow above height 1.05. Per-face jitter is
hashed from the face index, not random, so colours do not shimmer
when Raise recomputes the mesh.

## Spherical gravity and heading

The character is a direction on the sphere plus a heading, a
tangent vector. Position is derived from those two every frame,
never stored. Up is always the direction itself, so gravity to the
centre needs no special case. Nothing in the code knows which way
is down, so the underside just works.

Walking is a rotation. The direction rotates about the axis
perpendicular to up and travel direction, by `distance / R`
radians. Heading rotates with it, then is re-projected onto the
new tangent plane:

```
heading -= dir * dot(heading, dir); heading = normalize(heading)
```

Jump height is distance above ground along up, with radial
gravity pulling it back to zero.

Input signs: right on screen is forward cross up. A and Left are
-1 on that axis, D and Right are +1. Stick x uses the same sign.
This was wrong once in playtesting. `src/input.js` comments it and
the checks test it.

## Boarding thresholds

The boat is a terrain-height threshold, checked every frame in
`src/main.js`:

- Height under the character below `BOARD_H` (-0.2): the boat is
  under you that same frame, wading momentum kept. No timer, no
  fade. That is what makes boarding feel instant.
- Sailing where height rises above `SHORE_H` (-0.05) with some
  speed: you step off. The boat moors at the last deep spot
  (height below -0.28), never up on the beach.

Sailing velocity is a tangent vector with drag, kept tangent to
the sphere each frame, capped at one sail speed. Heading follows
velocity, turning slower than walking, so the boat drifts.

Both thresholds are in `src/config.js`. Tune them there.

## Collision sliding

Colliders are angular radii around a direction. Each house is a
circle of radius 0.068 radians. Fences are runs along a great
circle, sampled for the closest point, radius 0.026 radians.

If the character direction is inside a collider, it is pushed out
along the tangent away from the centre, to exactly the radius:

```
away = normalize(dir - centre * dot(dir, centre))
dir = normalize(centre + away * tan(radius))
```

The push only cancels the into-the-wall part of the move, so
diagonal input slides along the wall instead of sticking. Trees
have no colliders, on purpose. See `src/collision.js`.

## Day and night

One number: `dot(charDir, SUN_DIR)`, how much the character
direction faces the sun. Positive is day, negative is night, near
zero is dusk. Sky colour, sun and hemisphere light, stars,
fireflies, house windows, path lamps, boat lantern, ocean shading
and page text all read that number through smoothstep ranges.
Houses and lamps use their own direction, so the village lights up
as night reaches it, not when it reaches you.

## Instancing

Trees, rocks, grass, flowers, bushes and foam are instanced
meshes: hundreds of objects, a handful of draw calls. Each instance
matrix is ground position, rotation from local up to the surface
normal, random spin and scale. Placement lists are kept so Raise
can re-seat everything. See `src/scatter.js`.
