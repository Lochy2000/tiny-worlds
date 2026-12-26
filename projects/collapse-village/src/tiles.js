// tiles.js: the tile set and its socket rules. Pure data plus
// rotation expansion, no DOM, so the harness can check every
// variant pair in Node.
//
// Each tile has four sockets, N E S W. A socket is what that edge
// offers its neighbour:
//   G  grass verge, field, bank, house side or back
//   R  road surface
//   W  water
//   F  house frontage, the side with the door
// Two facing sockets fit when they are the same letter, or when
// one is F and the other is R. That single extra rule is what
// makes houses line streets: a front door can only face a road,
// and a road can run past a front door.
//
// Roads and rivers carry their surface to the edges they connect
// and grass to the rest, so a road tile next to a field shows a
// verge, not a cliff of tarmac. A bridge is road one way and
// water the other, which is how a road crosses a river without
// either rule bending.

export const DIRS = [
  { dx: 0, dy: -1, name: 'N', opp: 2 },
  { dx: 1, dy: 0, name: 'E', opp: 3 },
  { dx: 0, dy: 1, name: 'S', opp: 0 },
  { dx: -1, dy: 0, name: 'W', opp: 1 }
];

export function socketsFit(a, b) {
  // Frontage is the exception: it fits road only, not even
  // another frontage. Two front doors facing each other across
  // no street is exactly what this rule exists to prevent.
  if (a === 'F' || b === 'F') {
    return (a === 'F' && b === 'R') || (a === 'R' && b === 'F');
  }
  return a === b;
}

// Base tiles before rotation. sockets are N E S W in the drawn
// orientation. weight steers the random pick: grass country is
// common, a church is not. category is what the force tools and
// the counters group by.
const BASE = [
  { kind: 'grass',   category: 'land',  sockets: 'GGGG', weight: 26 },
  { kind: 'meadow',  category: 'land',  sockets: 'GGGG', weight: 12 },
  { kind: 'forest',  category: 'trees', sockets: 'GGGG', weight: 14 },
  { kind: 'field',   category: 'land',  sockets: 'GGGG', weight: 8 },
  { kind: 'sand',    category: 'land',  sockets: 'GGGG', weight: 3 },
  { kind: 'pond',    category: 'river', sockets: 'WWWW', weight: 1.2 },
  { kind: 'river',   category: 'river', sockets: 'WGWG', weight: 7 },   // straight, N-S
  { kind: 'river',   category: 'river', sockets: 'WWGG', weight: 5 },   // corner, N-E
  { kind: 'spring',  category: 'river', sockets: 'WGGG', weight: 2.5 }, // river end
  { kind: 'road',    category: 'road',  sockets: 'RGRG', weight: 9 },   // straight, N-S
  { kind: 'road',    category: 'road',  sockets: 'RRGG', weight: 7 },   // corner, N-E
  { kind: 'road',    category: 'road',  sockets: 'RRRG', weight: 4 },   // T junction
  { kind: 'road',    category: 'road',  sockets: 'RRRR', weight: 2.5 }, // crossroads
  { kind: 'road',    category: 'road',  sockets: 'RGGG', weight: 3 },   // road end
  { kind: 'plaza',   category: 'road',  sockets: 'RRRR', weight: 1.6 },
  { kind: 'bridge',  category: 'road',  sockets: 'RWRW', weight: 3 },   // road N-S over water E-W
  { kind: 'house',   category: 'house', sockets: 'FGGG', weight: 9 },
  { kind: 'cottage', category: 'house', sockets: 'FGGG', weight: 6 },
  { kind: 'shop',    category: 'house', sockets: 'FGGG', weight: 2.4 },
  { kind: 'church',  category: 'house', sockets: 'FGGG', weight: 0.9 }
];

function rotateSockets(sockets, turns) {
  // One turn clockwise: the old W edge becomes the new N edge.
  let s = sockets.split('');
  for (let i = 0; i < turns; i++) s = [s[3], s[0], s[1], s[2]];
  return s.join('');
}

// Every distinct rotation of every base tile. Symmetric tiles
// (grass, pond, plaza, crossroads) collapse to one variant, so
// their weight is not multiplied by four.
export const VARIANTS = [];
{
  const seen = new Set();
  for (const base of BASE) {
    for (let rot = 0; rot < 4; rot++) {
      const sockets = rotateSockets(base.sockets, rot);
      const key = base.kind + '|' + sockets;
      if (seen.has(key)) continue;
      seen.add(key);
      VARIANTS.push({
        id: VARIANTS.length,
        kind: base.kind,
        category: base.category,
        sockets,
        rot,
        weight: base.weight
      });
    }
  }
}

export const CATEGORIES = ['river', 'road', 'house', 'trees'];

export function variantsInCategory(category) {
  return VARIANTS.filter((v) => v.category === category).map((v) => v.id);
}

// Precomputed fit table: FITS[dir] is a Set of "a,b" pairs where
// variant a can sit with variant b on its dir side. The solver
// leans on this thousands of times, so it pays to build it once.
export const FITS = DIRS.map((dir, d) => {
  const set = new Set();
  for (const a of VARIANTS) {
    for (const b of VARIANTS) {
      if (socketsFit(a.sockets[d], b.sockets[dir.opp])) {
        set.add(a.id + ',' + b.id);
      }
    }
  }
  return set;
});

export function isWalkable(variant) {
  // The character strolls roads, plazas and bridges.
  return variant.kind === 'road' || variant.kind === 'plaza' ||
    variant.kind === 'bridge';
}
