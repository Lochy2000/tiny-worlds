# Scale and save

## Scale, frozen 28 Dec 2026

Split route, judged on the scale sheet. The traveller is
built at 0.88 scale, 1.29 units tall. Props are grown to
him. The numbers live in `shared/scale.js` and every piece
imports them.

- Door 1.55 tall, 0.58 wide. Hat brim clears.
- Eaves 2.20, ridge 3.10, house footprint 4.13 by 3.35.
- Sofa seat 0.39, desk top 0.54.
- Dinghy 2.58 long, 1.10 across, mast 2.06.
- Tree about 3.20, lamp 1.68, fence 0.58.
- Planet radius was 10 then. It is 16 from 1 Jan 2027, see
  below. Walk speed is 2.2, so walking right round takes
  about 46 seconds. Camera distances did not change.

Inside matches outside. One house definition builds the
exterior and the interior from the same footprint, with the
door in the same place both sides. Houses are not enterable
yet. That is the three doors stage. The sizes are ready for
it, so the door he walks through later is the door drawn
now.

## Bigger world, 1 Jan 2027

Radius 16, up from 10. Surface area is 2.56 times the old
planet. Radius 13 and 20 stay behind the query for
comparison, ?radius=13 or ?radius=20, with no switcher on
screen. The traveller, houses, boat, stones and camera
distances are physical units and did not scale. Angles that
meant a physical distance at radius 10 now convert through
angleForUnits in config.js, so village spacing, pickup
reach and dock search stay the same size in the world.

Eight named places sit on the planet: standing stones a
short walk from the village, then a lighthouse, waterfall,
forest clearing, high cairn, beach cove, old dock and
crystal cave spread round the rest, at least about 9 units
apart. Walking close finds a place. The caption names it
and the Found counter ticks. Biome regions (meadow, dry,
lush, cold) come from two slow noise fields and tint the
ground and trees, blended at the edges.

Scatter counts scale with area and are capped, so density
holds without the draw count running away on a phone.
Terrain detail scales with radius. Movement speed, camera
framing and the tangent-frame follow are unchanged.

## Save, first slice built

The discovery save is built. The wider design below still
has to carry all four directions: seed plus changes plus
memory. What exists now is the first slice of it.

- One versioned object in localStorage, key
  tiny-worlds-small-planet-v1, version 1. It holds the
  current seed and discoveries per seed, so coming back to
  a seed keeps its finds and a new planet starts clean.
  Corrupt data or a wrong version falls back to an empty
  save, never a crash. Reset discoveries lives in the Menu
  and clears the current seed only. Clearing browser data
  wipes the save.
- Seed: planet seed, plus per-place seeds later. A seed in
  the URL shares a fresh planet. A shared link never
  overwrites an existing save without asking.
- Changes: only what the player altered. Planted trees,
  raised ground, placed houses and furniture, hung prints,
  a founded village board and its locks, boat position and
  version. Never store the whole generated world.
- Memory: stones and finds, parcels carried and delivered,
  prints owned, secrets, villager familiarity and favours,
  jobs done, current place, traveller position and facing,
  settings such as sound.
- Places hand state through the save. One page per place.
  A door or dock writes where he stands, the next page
  reads it, and leaving returns him to the doorstep facing
  out.
- A share link encodes seed plus changes, compressed, with
  a fork option. Link length is the limit to watch on a
  phone.
