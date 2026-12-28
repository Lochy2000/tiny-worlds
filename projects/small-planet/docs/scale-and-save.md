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
- Planet radius stays 10. Walk speed stays 3.0, so walking
  right round still takes about 21 seconds. The camera sits
  a little closer so he does not shrink on a phone.

Inside matches outside. One house definition builds the
exterior and the interior from the same footprint, with the
door in the same place both sides. Houses are not enterable
yet. That is the three doors stage. The sizes are ready for
it, so the door he walks through later is the door drawn
now.

## Save design, not built yet

Design only. There is no save in the code yet, and this
page does not pretend otherwise. The shape is settled now
because it is the expensive decision to reverse. It has to
carry all four directions: seed plus changes plus memory.

- One versioned object in localStorage. Version field
  first. Migrate or reset cleanly, never corrupt silently.
  Reset lives in the Menu. Clearing browser data wipes the
  game, and the docs will say so when it ships.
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
