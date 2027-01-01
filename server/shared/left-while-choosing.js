// An effect works from the boards as they were when it began, and may ask a question first (which
// material to detach?). Meanwhile the other player's answer to an attack can remove a monster: saving
// the effect's own boards then would put it back (Number 96: Dark Mist, after Compulsory Evacuation
// Device), or move a card that is already somewhere else. The duel screen checks an effect's first save
// with this; after it, what changes is mostly the effect's own doing (a destroyed monster's Equip Spells).
//
//   leftMeanwhile({ before, now, live })
//     before, now   [one board, the other]: as the effect had them, and as it would save them
//     live          the same boards as they are in the duel
//   The first card, in a row the save would change, that left the field or was turned face-down; or null.
import { sameCopy } from './copies.js';

const cardIn = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
const ROWS = ['m1', 'st'];
const row = (board, name) => ((board && board[name]) || []).map(cardIn).filter(Boolean);

export function leftMeanwhile({ before, now, live }) {
  const there = live.flatMap((b) => ROWS.flatMap((name) => row(b, name)));
  for (const [i, board] of before.entries()) for (const name of ROWS) {
    if (JSON.stringify((board || {})[name]) === JSON.stringify((now[i] || {})[name])) continue;
    for (const c of row(board, name)) {
      const real = there.find((x) => sameCopy(x, c));
      if (!real || (real.set && !c.set)) return c;
    }
  }
  return null;
}
