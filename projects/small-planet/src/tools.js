// tools.js: jump only. Plant, Rain and Raise were removed
// 29 Dec 2026 as screen clutter while the piece moves
// desktop first.
import { S } from './state.js';
import { char } from './character.js';
import { caption } from './ui.js';
import { blip } from './audio.js';

export function jump() {
  if (S.sailing) { caption('Not from the boat.'); return; }
  if (!char.grounded) return;
  char.grounded = false;
  char.jumpV = 3.4;
  blip(300, 0.14, 0.04);
}
