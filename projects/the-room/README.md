# The Room

An isometric 3D room you can orbit and poke. It is based on a real
room: teak sideboard and wall TV, two PC towers, a desk with a
pegboard over it, a tan sofa, fish tanks by a floor-to-ceiling glass
wall, and a balcony outside. The room sits in a grounded building
slice with the street below and a brick row across it, so it reads
as one flat in a block rather than a slab hovering in space.

Open `index.html`. It loads Three.js 0.160.0 from the unpkg CDN, so it
needs a network connection. There is no build step. Works with mouse
and touch.

## Controls

- **Drag** to look around. The orbit is limited on purpose, so you
  cannot get behind the walls or under the floor.
- **Scroll or pinch** to zoom.
- **Tap things.** There are 16 of them: the TV, both PCs, the monitor,
  the speaker, the guitar, the bonsai, the sofa, the beanbag, the
  sideboard door, the blind, the lamp, the fish tanks, the parts
  drawers, the pegboard and the cable reel. The counter at the top
  right keeps track.
- **Light cycles on its own.** 240 seconds round: 80 day, 40 dusk,
  80 night, 40 dawn, opening mid-day. The lamp eases on at dusk and
  off at dawn unless you poke it, which leaves it as you set it.
  The neighbours' windows light up at night, and the pegboard edge
  lighting gets brighter if you have switched it on.
- **Menu** (top right) holds Light, which jumps to the next part of
  the cycle, Sound on or off, How to play, and Reset found. The hint
  fades after 16 seconds or at your first find.

A few worth finding: tap the TV four times to cycle through static, a
test pattern and a small animated scene. Tap the blind to roll it down
over the whole glass wall. Tap the pegboard for warm edge lighting
round the board. Tap a fish tank to feed the fish.

## How it works

Everything is built from Three.js primitives in one file: boxes,
cylinders, spheres, a few tubes for cables. There are no model files
and no image textures. The rug pattern, floor planks, TV screen,
monitor code, circuit board print and pegboard holes are small canvases
drawn in code and used as textures.

### The baked-light look

Real baked lighting needs a 3D package and lightmaps. This fakes it:

- One warm directional light from the glass side does most of the work,
  with soft shadows.
- A hemisphere fill stops the shadows going black.
- Materials are flat and matte, with roughness near 1, so surfaces
  read like printed colour rather than shiny render.
- Contact shadow blobs (a radial-gradient canvas texture on a plane)
  sit under the furniture. They ground objects more cheaply than real
  ambient occlusion and look the same at this scale.

### Orbit limits and tap handling

The orbit is hand-rolled instead of using OrbitControls, so the limits
are exact. Azimuth is clamped to about 35 degrees either side of the
default view and the polar angle to a narrow band. Damping is a simple
lerp of the current angles toward the target each frame.

One pointer does both jobs. A press that moves less than 7 pixels and
lasts under 450ms counts as a tap and raycasts into the scene.
Anything else is an orbit drag. Two pointers pinch to zoom.

### The poke registry

Each pokeable thing registers its meshes under one id, with an action
that returns a caption. Raycasting only tests registered meshes. The
Found counter denominator is the size of the registry, so the count
cannot drift from the real number of things to find.

### The light cycle

No Day and Night buttons. The light cycles itself over 240 seconds:
80 day, 40 dusk, 80 night, 40 dawn, opening mid-day so dusk starts
about 30 seconds in. One parameter runs from 0 (day) to 1 (night),
with an amber amount peaking mid-dusk and mid-dawn. Background
colour, sky, sun intensity and colour, hemisphere fill, neighbour
window glow, lamp and pegboard lighting are all lerps on those two
parameters, so every point in the cycle is smooth with no special
cases. The lamp eases on as dusk falls and off at dawn. Poking the
lamp takes it manual: it stays as you left it. Menu Light jumps the
clock to the next part of the cycle.

### Sound

Small WebAudio tones, made on the first tap. Nothing autoplays. The
speaker plays a chord, the guitar strums, the open PC beeps.

## Palette

Taken from the room itself. Paper `#F3EFE6` page, walls `#EDE8DE`,
floorboards `#D9C3A3`, teak `#A96A35`, sofa tan `#C68B4E`, cushions
brick `#8E3B2F`, electronics near-black `#23211F`, cable reel blue
`#2456A6`, parts drawers orange, plants in two greens. No gradients in
the interface. Plain text labels at the edges.

## Known limits

- The building view was picked on 28 Dec 2026 and left there for
  now. Mapping the entire flat properly is deferred to a later
  date. The facade is built around the room footprint (11 by 7.6,
  glass wall, 3.4 balcony, 14.4 by 7.6 all in) so inside and
  outside match if a traveller ever walks in.
- The brick row and street trees across the road are simple shapes
  on purpose. They read as the street outside, not a second scene.
- Taps and sound need a real browser to check. The maths and structure
  are checked in Node, but if a tap does not land on your device,
  open an issue and say which object and which browser.
