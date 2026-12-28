# Ink Tray

A paper-marbling tray in the browser. Drop ink onto water, drag a comb
through it, pull lines with a stylus, then save the print as a PNG.

Open `index.html`. No build step, no dependencies. Works with mouse
and touch.

## Controls

- **Drop**: tap to drop ink, hold to grow the drop before releasing.
  The ink cycles indigo, ochre, brick so the rings alternate. Pick a
  colour directly from the labels if you prefer.
- **Comb**: drag to pull a comb through the tray, at wide, medium or
  fine tine spacing. Drag one way, then across, for the classic
  feathered pattern.
- **Stylus**: drag a single point to swirl and draw lines.
- **Undo / Save print**: save downloads the pattern only, with no
  labels in the image.
- **Menu** (top right): Clear, and How to play.
- Keys: `1` / `2` / `3` switch tools, `U` or `Ctrl+Z` undoes.

## How it works

The pattern is never painted directly. The code keeps an ordered list
of operations, drops and strokes, and works out the colour of each
output pixel by walking that list backwards. This is inverse mapping.
It is why the colour regions stay flat with hairline boundaries: a
pixel belongs to exactly one drop, or to the paper. Nothing blends and
nothing blurs.

### Drops displace, they do not cover

Real marbling (ebru) works because a new drop of ink pushes the ink
already floating on the tray out of its way. The mathematical model,
after Aubrey Jaffer, is a radial displacement. When a drop of radius
`r` lands, every point at distance `d` from its centre moves out to

```
sqrt(d^2 + r^2)
```

along the same ray. This map preserves area, so earlier colours are
squeezed into thin rings around the new drop instead of being covered
by it. Drop the same colour inside itself a few times and you get
concentric rings for free.

Rendering runs the map in reverse. For an output pixel at distance
`d` from a drop centre:

- if `d <= r`, the pixel is inside that drop. That is its colour.
- otherwise it came from distance `sqrt(d^2 - r^2)`, so move it there
  and keep walking backwards through earlier operations.

### Combs and styluses

Strokes displace points along the direction of travel:

- A **comb** has tines, so its pull is periodic across the stroke:
  full pull at each tine line, none halfway between, shaped by a
  raised cosine, `0.5 + 0.5 * cos(2 * pi * perp / spacing)`, where
  `perp` is the point's coordinate across the direction of travel.
  That periodicity is what makes the repeating feathered waves.
- A **stylus** is one point, so its pull falls off smoothly with
  distance from the path (a Gaussian).

Inverting a stroke exactly is awkward, so the renderer subtracts the
displacement evaluated at the output point. At these sizes the
approximation is invisible and the edges stay crisp.

### Performance notes

The tray used to slow down a lot as more dots were added.
Re-running the exact inverse map for every operation costs
O(pixels x operations), so every release replayed the whole
history for every pixel. Measured before the fix, one exact
render at 100 drops took about 610 ms at phone size and
1825 ms at desktop size, and a combed tray took over 8 seconds.
Full findings, numbers and trade-offs are in
[docs/performance.md](docs/performance.md).

So the pattern is also kept as a raster: one byte of colour index
per pixel, internal resolution capped at about 750k pixels.

- A new operation bakes into the raster in one pass, O(pixels),
  however long the history is. A drop paints its disc with the new
  ink and samples the previous raster at the inverse-displaced
  point everywhere else. A stroke samples the previous raster at
  `p - pull(p)`, with the pull field worked out on a coarse 4px
  grid over the stroke bounding box and interpolated per pixel.
  Measured in Node on the build machine: about 5.5ms per drop at
  phone size and 6ms at desktop size, the same at 10 drops as at
  200. A comb stroke is about 29ms phone, 16ms desktop.
- Nearest sampling slowly erodes the thinnest rings (about 3% of
  pixels differ from exact after 100 drops), so 500ms after the
  last operation an exact refinement pass runs the true inverse
  map in row slices between frames and swaps the result in. Any
  new operation aborts and reschedules it. The settled pattern is
  exact, and playing never waits for the pass.
- Undo keeps a raster snapshot from before each operation, capped
  at about 24MB. Past the cap, snapshots are pruned down to
  checkpoints spread through the history, and undoing to a pruned
  point rebuilds from the nearest checkpoint.
- Clear and resize re-bake the operation list in order at the new
  size, then schedule exact refinement.
- Save print exports the canvas as it stands with `toBlob`. It is
  already painted from the raster, so it is instant at any
  operation count, even mid-refinement.
- The maths and bake functions are pure and exported when run
  under Node, so they can be checked outside the browser:
  round-tripping the drop displacement, area preservation, ring
  formation, comb profile, bake against exact, undo rebuilds.

### Palette

Paper `#F3EFE6`, near-black text `#1A1714`, and three inks only:
indigo `#27355C`, ochre `#C98A1B`, brick `#A63A2A`. No gradients
anywhere, including the interface.
