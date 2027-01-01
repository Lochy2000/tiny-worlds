# Roadmap

Built in stages, not all in one go. Each stage is one build,
checked in play, then pushed to the repo with its feature entry and
screenshots before the next starts.

Done: stage 0 planet, stage 1 boat and assets, modular refactor
and docs. See `docs/features.md`.

## Bigger world first, 1 Jan 2027

Reordered by Lochlann: villagers and jobs are parked, not
cancelled. The planet grew to radius 16 with biome regions
and eight named places to find, discoveries saved per seed.
Space exploration and travelling between planets come later,
once this world has places worth travelling between.

## Next: living world

Build the world out before making it a hub. Only three projects
exist in the collection, so a hub would feel empty.

- Biomes: meadow, dry, lush and cold regions are in, blended
  at edges. Own plants per biome are still to come.
- Weather: rain fronts drifting round the planet, wind bending
  trees and grass, rainbow after rain, snow on the cap.
- Animals: sheep or goats wandering, birds circling, fish jumping
  near the boat, a cat that follows you for a while.
- Seasons toggle or slow cycle: blossom, green, autumn, snow.
- More tools: Build (hut, fence, lamp), Dig (lower terrain, make
  ponds), Paint ground colour. Plain text labels, as now.
- Boat collision with the islet and dock. Known limit from stage 1.

## Then: shareable planets

- Seed in the URL, `?seed=12345`, so a planet can be linked.
- Changes saved locally: trees planted, hills raised, stones
  found, boat position. Reset button.
- Postcard button: save a clean PNG of the planet, no UI.
- Later, only if wanted: visitor flags and short messages on a
  shared planet. That needs a small backend. It stops being a
  static page at that point, so it is a deliberate decision.

## Later: hub world

The planet becomes the front door to the other projects in the
collection. Each project is a place you walk or sail to:

- The Room: a house with a glass wall and balcony. Walk to the
  door, step in, exit returns you to the doorstep.
- Ink Tray: a marbling stall by a lake.
- Future pieces get places as they are built. Signposts with plain
  text names, a paper map overlay, no minimap chrome during play.

Deferred on purpose, 24 Dec 2026: map and build the world first,
and wait until there are five or six projects worth walking to.

## Parked ideas

- Multiplayer ghosts of other visitors.
- Quests or deliveries between houses. That is Parcel Island's
  job, a separate planned piece.
- Character customisation beyond hat and scarf colour.
- Bigger planet with multiple islands as separate projects.

## Rules that stay

One stage at a time, checked before the next. No AI-looking design,
plain text UI, tight palette, phone playable, quiet sound after
first tap. Docs and screenshots updated in the same change as the
feature. Repo writing style applies.
