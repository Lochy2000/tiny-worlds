# Screenshots

Feature screenshots for `docs/features.md`. One PNG per shot, named
so the order reads as a tour:

| File | Shot |
| --- | --- |
| `01-planet-overview.png` | Whole planet, idle orbit view, day side |
| `02-settlement.png` | Village close up: houses, paths, fences, lamps, character |
| `03-boat-sailing.png` | Sailing, wake behind, islet or coast in frame |
| `04-night-side.png` | Night: stars, fireflies, lit windows and lamps |
| `05-tools.png` | A tool in use: rain cloud, raised hill, or planting pop |

## Taking them

`tools/screenshot.mjs` captures the shots with Playwright. It serves
nothing itself; start a server first, from the repo root:

```sh
python3 -m http.server 8000
npm install playwright
npx playwright install chromium
node projects/small-planet/tools/screenshot.mjs
```

The script opens the page at a fixed seed, waits for the planet,
then drives keys to walk, sail and reach night. Shots that need
play (boat, night, tools) are best effort: if a shot looks wrong,
retake it by hand in a browser at 1280x800 and save over the file.
Keep the filenames. `docs/features.md` links to them.

## Upload note

PNGs are binary. The push route used for this repo from Muse
only sends UTF-8 text files, so screenshots cannot be pushed that
way. Until that changes, upload the PNGs through the GitHub web UI:
open this folder on GitHub, Add file, Upload files. The docs
already link to the filenames above, so links start working as
soon as the files land.

Do not fake screenshots with generated art. If a shot is missing,
the link is broken and that is honest. Take the shot instead.
