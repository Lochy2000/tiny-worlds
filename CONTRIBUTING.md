# Contributing

Thanks for looking. Fixes, improvements and new worlds are all welcome.

## Ground rules

- **Original work only.** Taking inspiration from other people's
  projects is fine, and worth crediting in your README. Copied code,
  models, art or layouts are not.
- **One idea per project, done properly.** A piece should make sense in
  five seconds and still be worth playing with after ten minutes.
  Half-finished experiments do not get merged. Finished small things do.
- **Meet the design standard** in
  [docs/design-notes.md](docs/design-notes.md): full-screen piece, a
  small flat palette, plain text labels, no gradients, no cards, no
  emoji icons, no filler copy.
- **Standalone.** A project runs by opening its `index.html` or serving
  the repo root. No build step needed to try it. If you use a library,
  load it from a CDN and say so in the README.
- **Comment the interesting part.** The maths, the shader, the physics
  trick: whatever makes the piece work gets explained in code comments
  and in the project README. This repo exists partly so other devs can
  learn from it.
- **Works on a phone.** Touch input, no page scroll, sensible
  performance. Test at a narrow width before opening a PR.
- **Write docs plainly.** Follow
  [docs/writing-style.md](docs/writing-style.md): short sentences, plain
  ASCII, no filler words, no decorative symbols.

## Adding a project

1. Create `projects/<your-project>/index.html`, plus any assets it
   genuinely needs.
2. Add `projects/<your-project>/README.md`: what it is, controls, and
   how it works.
3. Add a row to the project table in the main README.
4. Open a pull request with a screenshot or short GIF of the piece
   running.

## Fixing or improving a project

Open an issue first for anything large, so effort is not duplicated.
Small fixes can go straight to a pull request. Keep changes to one
project where possible, and do not reformat code you are not otherwise
touching.

## Licence

By contributing you agree your work is released under the MIT licence
in [LICENSE](LICENSE), the same as the rest of the repo.
