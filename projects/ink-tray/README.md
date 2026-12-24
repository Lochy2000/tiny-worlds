# Ink Tray

A paper-marbling tray in the browser. Drop ink onto water, drag a comb
through it, pull lines with a stylus, then save the print as a PNG.

Open `index.html` — no build step, no dependencies, works with mouse
and touch.

## Controls

- **Drop** — tap to drop ink, hold to grow the drop before releasing.
  The ink cycles indigo, ochre, brick so rings alternate; pick a colour
  directly from the labels if you prefer.
- **Comb** — drag to pull a comb through the tray, at wide, medium or
  fine tine spacing. Drag one way, then across, for the classic
  feathered pattern.
- **Stylus** — drag a single point to swirl and draw lines.
- **Undo / Clear / Save print** — save downloads the pattern only, no
  labels in the image.
- Keys: `1` / `2` / `3` switch tools, `U` or `Ctrl+Z` undoes.

## How it works

The pattern is never painted directly. The code keeps an ordered list
of operations — drops and strokes — and works out the colour of each
output pixel by walking that list backwards. This is inverse mapping,
and it is why the colour regions stay flat with hairline boundaries: a
pixel belongs to exactly one drop, or to the paper. Nothing blends,
nothing blurs.

### Drops displace, they do not cover

Real marbling (ebru) works because a new drop of ink pushes the ink
already floating on the tray out of its way. The mathematical model,
after Aubrey Jaffer, is a radial displacement: when a drop of radius
`r` lands, every point at distance `d` from its centre moves out to

```
sqrt(d^2 + r^2)
```

along the same ray. This map preserves area, so earlier colours are
compressed into thin rings around the new drop instead of being
covered by it. Drop the same colour inside itself a few times and you
get concentric rings for free.

Rendering runs the map in reverse. For an output pixel at distance
`d` from a drop centre:

- if `d <= r`, the pixel is inside that drop — that is its colour;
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
displacement evaluated at the output point. At these magnitudes the
approximation is invisible and the edges stay crisp.

### Performance notes

- One render is one pass over the pixels, walking the operation list
  per pixel. The internal resolution is capped (about 750k pixels) so
  a render stays around a few hundred milliseconds even with many
  operations; flat colour upscales cleanly.
- Strokes cache their bounding box, so pixels far from a stroke skip
  it entirely.
- Save print exports the already-rendered canvas bitmap with
  `toBlob`. Re-rendering at print resolution on click would block the
  main thread for seconds; exporting the bitmap is instant whatever
  the operation count.
- The maths functions are pure and exported when run under Node, so
  they can be unit-checked outside the browser (round-tripping the
  drop displacement, area preservation, ring formation, comb profile).

### Palette

Paper `#F3EFE6`, near-black text `#1A1714`, and three inks only:
indigo `#27355C`, ochre `#C98A1B`, brick `#A63A2A`. No gradients
anywhere, including the interface.
