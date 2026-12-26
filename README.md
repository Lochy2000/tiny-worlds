# Tiny Worlds

Small interactive Three.js, WebGL and canvas projects that run in the
browser. A marbling tray, a pokeable 3D room, a tiny planet,
endless hills, a black hole, a village that builds itself, a
delivery trike and more. Seven projects so far.
Each one is built one at a time, with notes on how it works.

Every project is one idea taken as far as it goes. There is a lot to do
in each one and not much else on the page. The code is meant to be read
as well as played with, so the interesting maths is commented and each
project folder has a write-up.

## Projects

| Project | What it is | Tech | Status |
| --- | --- | --- | --- |
| [Ink Tray](projects/ink-tray/) | A paper-marbling tray. Drop ink, comb it, save the print. The drops push earlier colours into thin rings instead of covering them. | Canvas, inverse mapping | Ready |
| [The Room](projects/the-room/) | An isometric 3D room you can orbit and poke. TV, PCs, fish tanks, sofa, a glass wall onto a balcony, day and night. Built from plain shapes with a baked-light look. | Three.js, WebGL | Ready |
| [Small Planet](projects/small-planet/) | Walk right round a tiny spherical planet. Gravity pulls to the centre, the far side is night. Plant trees, raise hills, call rain, wade in and sail a boat, find five stones. Later this becomes the hub world for the whole collection. | Three.js, procedural generation | Ready |
| [Endless Hills](projects/endless-hills/) | Procedural hills that generate as you walk. Ponds, trees, weather that rolls in, day turning to night. Plant trees, drop flags, call the rain, save a postcard. | Three.js, noise, instancing | Ready |
| [Event Horizon](projects/event-horizon/) | Throw planets at a black hole. Drag to aim, the dashed line is the path they will take. Slingshot them into orbits or feed the hole and watch the disc flare. | Three.js, WebGL shaders, physics | Ready |
| [Collapse Village](projects/collapse-village/) | A wave-function-collapse town builder. Tap ghost tiles and a village resolves around your choices. Force rivers and roads, lock what you love, re-roll the rest, save a postcard. | Canvas, WFC algorithm | Ready |
| [Parcel Island](projects/parcel-island/) | Drive a delivery trike round an island village. Parcels against the clock, drift, ramps, knockable cones, fourteen secrets. | Three.js, arcade physics | Ready |
| Portal Room | Place two portals on walls and throw things, then yourself, through them. | Three.js, render targets | Planned |
| Cartridge | A 3D handheld console. Swap cartridges to play tiny games on its screen. | Three.js, canvas | Planned |

Live demos run on GitHub Pages at
https://lochy2000.github.io/tiny-worlds/ The root page is Small
Planet itself, with plain links to the other projects until they have
places on the planet. Each project also has its own path: [Ink Tray](https://lochy2000.github.io/tiny-worlds/projects/ink-tray/),
[The Room](https://lochy2000.github.io/tiny-worlds/projects/the-room/),
[Small Planet](https://lochy2000.github.io/tiny-worlds/projects/small-planet/),
[Endless Hills](https://lochy2000.github.io/tiny-worlds/projects/endless-hills/),
[Event Horizon](https://lochy2000.github.io/tiny-worlds/projects/event-horizon/)
[Collapse Village](https://lochy2000.github.io/tiny-worlds/projects/collapse-village/)
and [Parcel Island](https://lochy2000.github.io/tiny-worlds/projects/parcel-island/).

## Design rules

The full list is in [docs/design-notes.md](docs/design-notes.md). The
short version:

- The whole screen is the thing. No hero sections, no cards, no chrome
  competing with the piece itself.
- Two or three flat colours, each with a job. No gradients.
- Plain text labels at the edges. Type chosen on purpose, visuals coded
  by hand, motion that comes from the thing itself.
- Understood in five seconds, worth ten minutes. A real output where it
  makes sense: a saved print, a finished village, a delivered parcel.
- Original work. Inspiration is fine. Copying someone else's code,
  models or layout is not.

## Running a project

No build step and nothing to install. Open the file:

```sh
open projects/ink-tray/index.html
```

Or serve the repo root, which is how GitHub Pages hosts it:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000/projects/the-room/
```

The Room, Small Planet, Endless Hills, Event Horizon and
Parcel Island load Three.js from a CDN, so they need a
network connection. Small Planet, Endless Hills, Event
Horizon, Collapse Village and Parcel Island are
ES modules, so serve the repo root rather than opening their
files directly. Ink Tray and Collapse Village have no
dependencies at all.

## How it works

Each project folder has its own README with a how-it-works section: the
algorithm, the trade-offs, and where to look in the code. Start with
[Ink Tray](projects/ink-tray/#how-it-works) for the marbling maths,
[The Room](projects/the-room/#how-it-works) for the orbit limits and
tap handling, or [Small Planet](projects/small-planet/docs/planet-maths.md)
for spherical gravity and seeded terrain. Small Planet is built as
modules with its own docs folder: architecture, feature log,
roadmap and screenshots.

## Contributing

Fixes, improvements and new worlds are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md) for how a project is structured, the
design rules, and the writing style for docs. The current pass over
the live projects is tracked in [docs/revisit.md](docs/revisit.md).

## Licence

MIT. See [LICENSE](LICENSE). Use the code in your own projects. A
credit and a link back are appreciated.
