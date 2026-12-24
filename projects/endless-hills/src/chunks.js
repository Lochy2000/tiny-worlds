// chunks.js: which chunks should exist around a position.
// Pure grid bookkeeping. world.js turns the diff into meshes.
// A chunk is keyed "cx,cz" and covers [cx*CHUNK, (cx+1)*CHUNK).
import { CHUNK, RADIUS } from './config.js';

export const chunkKey = (cx, cz) => cx + ',' + cz;
export const chunkOf = (x, z) => [Math.floor(x / CHUNK), Math.floor(z / CHUNK)];

export function neededChunks(x, z, radius = RADIUS) {
  const [ccx, ccz] = chunkOf(x, z);
  const set = new Set();
  for (let cx = ccx - radius; cx <= ccx + radius; cx++)
    for (let cz = ccz - radius; cz <= ccz + radius; cz++)
      set.add(chunkKey(cx, cz));
  return set;
}

// Diff the live set against the needed set. Returns keys to build
// and keys to recycle. Counts stay flat however far you walk:
// every chunk that leaves one side is replaced on the other.
export function diffChunks(live, needed) {
  const build = [], recycle = [];
  for (const k of needed) if (!live.has(k)) build.push(k);
  for (const k of live) if (!needed.has(k)) recycle.push(k);
  return { build, recycle };
}

export const parseKey = k => k.split(',').map(Number);
