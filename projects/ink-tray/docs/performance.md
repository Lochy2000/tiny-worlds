# Ink Tray performance notes

Written 28 Dec 2026, after the tray was found to slow down a lot
as more dots were added.

## Symptom

The tray felt fine for the first few drops, then every release,
undo and resize got heavier the longer a session ran. Combing a
full tray was the worst case. It was not the phone struggling
with the drawing itself. The work per interaction grew with the
number of operations already on the tray.

## Root cause

The pattern is defined by an ordered list of operations, drops
and strokes. The exact colour of an output pixel comes from
walking that list backwards, inverse mapping each operation in
turn. That is what keeps colour regions flat with hairline
boundaries.

The old renderer re-ran that exact walk for every pixel on every
change. Cost was O(pixels x operations). The pixel count was
already capped, internal buffer about 750k pixels at most, phone
585 x 1050 and desktop 1162 x 646 in the benchmark below. The
operation count had no cap, so the cost grew without limit.
Stroke displacement also allocated arrays and objects per pixel
per path segment, which made combing far worse than drops.

## Measured before

Exact full render, Node on the build machine, deterministic
seeded scenes. One render is what a single release used to cost.

| Drops on tray | Phone size | Desktop size |
| --- | --- | --- |
| 10 | 97 ms | 161 ms |
| 25 | 279 ms | 511 ms |
| 50 | 469 ms | 1021 ms |
| 100 | 610 ms | 1825 ms |
| 200 | 535 ms | 2828 ms |

Phone drop cost levels off past about 100 drops because many
pixels land inside a recent drop and the backwards walk exits
early. Desktop keeps climbing. Worst case measured: 25 drops
plus 20 comb strokes of 60 points each took 8.7 s at phone size
and 7.5 s at desktop size for one exact render.

## The fix: bake, then refine

The marbling maths did not change. What changed is when the
exact walk runs.

The current pattern is kept as a raster, an Int8Array with one
byte of colour index per pixel, -1 for paper and 0 to 2 for the
inks. A new operation bakes into that raster in one pass,
O(pixels), however long the history is:

- A drop paints its disc with the new ink. Everywhere else it
  samples the previous raster at the inverse-displaced point,
  distance sqrt(d^2 - r^2) along the same ray. Nearest sample,
  no blending, so edges stay flat colour.
- A stroke samples the previous raster at p - pull(p). The pull
  field is worked out on a coarse 4 px grid over the stroke
  bounding box and bilinearly interpolated per pixel, with the
  maths inlined and buffers reused, so there are no per-pixel
  allocations.

Measured after: one drop bake is about 5 to 6 ms at phone and
desktop size, flat from 0 to 200 drops. A comb stroke bake is
about 29 ms phone, 16 ms desktop. The comb release is now the
slowest single operation, and it is roughly 300 times faster
than the exact render it replaced.

## Why refinement is needed

Baking samples the previous raster, so rounding creeps in.
Nearest sampling slowly erodes the thinnest rings. After 100
drops about 2.7 percent of pixels at phone size and 3.2
percent at desktop size differ from the exact pattern.

So 500 ms after the last operation, an exact refinement pass
runs the true inverse map over the tray in row slices of about
8 ms between animation frames, then swaps the exact raster in.
Any new operation aborts the pass and reschedules it. Playing
never waits for refinement, and the settled pattern, the one
you look at and save, is exact. The checks confirm refinement
output matches the exact colour function at every pixel.

## Undo, clear, resize, save

- Undo keeps a raster snapshot from before each operation,
  capped at about 24 MB total. Past the cap, snapshots are
  pruned to checkpoints spread through the history, keeping the
  first and last. Undoing to a pruned point rebuilds by baking
  forward from the nearest checkpoint. If refinement has run,
  the snapshot at the current operation count is upgraded to
  the exact raster, so undoing back to it is exact too.
- Clear and resize re-bake the operation list in order at the
  new size, checkpointing as they go, then schedule refinement.
- Save print exports the canvas as it stands with toBlob. The
  canvas is already painted from the raster, so saving is
  instant at any operation count, even mid-refinement. The one
  trade-off: saving inside the half second before refinement
  finishes exports the baked pattern, which can differ from
  exact in the thinnest rings.

## Trade-offs kept

- The pattern during fast play is the baked one. It can differ
  from exact by a few percent of pixels until refinement lands
  half a second after you stop. In practice the rings sharpen
  back up a moment after the last release.
- Undo snapshots cost memory, capped at about 24 MB, in
  exchange for instant undo.
- Internal resolution is capped at about 750k pixels and flat
  colour upscales cleanly. That cap is what keeps a bake at
  5 to 6 ms. Raising it would sharpen edges on big screens and
  slow every bake in proportion.

## Checking it

The maths and bake functions are pure and exported when the
page script runs under Node, so they can be checked outside the
browser: drop displacement round-trip, area preservation, ring
formation, comb profile, bake against exact, refinement equals
exact at every pixel, undo restore, snapshot cap, pruned undo
rebuild. The benchmark scenes are deterministic, seeded, so the
numbers above can be re-measured after any change to this code.
