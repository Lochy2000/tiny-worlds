# Tiny Worlds

Small interactive Three.js, WebGL and canvas projects you can play with
in the browser — a marbling tray, a pokeable 3D room, a tiny planet and
more, each built one at a time with notes on how it works.

Every project here is a single self-contained piece: one idea, pushed
as far as it goes, with lots to do and no filler. They are built to be
read as well as played — the interesting maths and techniques are
commented in the code and written up in each project's README.

## Projects

| Project | What it is | Tech | Status |
| --- | --- | --- | --- |
| [Ink Tray](projects/ink-tray/) | A paper-marbling tray. Drop ink, comb it, save the print. Real mathematical marbling: drops displace earlier colours into rings instead of covering them. | Canvas, inverse mapping | Ready |
| The Room | An isometric 3D room you can orbit and poke — TV, PCs, plants, sofa, day and night. Baked-light look built from simple shapes. | Three.js, WebGL | In progress |
| Small Planet | Walk right round a tiny spherical planet. Gravity pulls to the centre. Later this becomes the hub world for the whole collection. | Three.js, procedural generation | Planned |
| Endless Hills | Procedural terrain that generates as you walk, with day-night and weather. | Three.js, noise, instancing | Planned |
| Black Hole Toy | Throw planets into orbit around a black hole with gravitational lensing. | WebGL shaders, physics | Planned |
| Collapse Village | A wave-function-collapse town builder. Click tiles, a village resolves around your choices. | Canvas, WFC algorithm | Planned |
| Parcel Island | Drive a delivery trike around a small island with arcade physics. | Three.js, physics | Planned |
| Portal Room | Place two portals on walls and throw things (then yourself) through them. | Three.js, render targets | Planned |
| Cartridge | A 3D handheld console; swap cartridges to play tiny games on its screen. | Three.js, canvas | Planned |

Live demos will run on GitHub Pages at
https://lochy2000.github.io/tiny-worlds/ once Pages is enabled for this
repo; each project will get its own URL under `projects/`. Until then,
run them locally (below) — every project works by opening its
`index.html`.

## Design principles

These pieces share a standard, written up in
[docs/design-notes.md](docs/design-notes.md). The short version:

- The whole screen is the thing. No hero sections, no cards, no chrome
  competing with the piece itself.
- Two or three colours with a job each, flat, no gradients.
- Plain text labels at the edges. Deliberate type, tight palette,
  custom-coded visuals, motion with intent.
- Understood in five seconds, worth ten minutes. A real output where
  it makes sense — a saved print, a finished village, a delivered
  parcel.
- Original work. Inspiration is fine; copying someone else's code,
  models or layout is not.

## Running a project

No build step and no dependencies to install. Either open the file:

```sh
open projects/ink-tray/index.html
```

or serve the repo root, which is also how GitHub Pages will host it:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/projects/ink-tray/
```

## How it works

Each project folder has its own README with a how-it-works write-up:
the algorithm, the trade-offs, and where to look in the code. Start
with [Ink Tray](projects/ink-tray/#how-it-works) for the marbling
displacement maths.

## Contributing

Fixes, improvements and new worlds are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for how a project is structured and
the design rules a new piece has to meet.

## Licence

MIT — see [LICENSE](LICENSE). Use the code in your own projects; a
credit and a link back are appreciated.
