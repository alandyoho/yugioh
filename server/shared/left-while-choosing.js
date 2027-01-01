// An effect works from the boards as they were when it began, and may ask a question first (which
// material to detach?). Meanwhile the other player's card can change them: Compulsory Evacuation Device
// returns the monster, or Super Polymerization uses it. Saving the effect's own boards then would put it
// back. The duel screen checks an effect's first save with this, before anything is paid: the effect
// then starts over on the boards as they are, or stops if its own card is gone. After the first save,
// what changes is mostly the effect's own doing (a destroyed monster's Equip Spells), so it isn't checked.
//
//   changedMeanwhile({ before, now, live })   each [your board, your opponent's]
//     before, now   as the effect had them, and as it would save them
//     live          as they are in the duel
//     The first card that left the field, was turned face-down, or arrived in a pile the save would
//     overwrite; or null.
//   sourceNow(self, live)   where the effect's card is now ({ ...self, index }), or null when it's gone
import { sameCopy } from './copies.js';

const cardIn = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
const ROWS = ['m1', 'st'];
const row = (board, name) => ((board && board[name]) || []).map(cardIn).filter(Boolean);
const pile = (board, name) => ((board && board[name]) || []).filter(Boolean);

export function changedMeanwhile({ before, now, live }) {
  const there = live.flatMap((b) => ROWS.flatMap((name) => row(b, name)));
  for (const c of before.flatMap((b) => ROWS.flatMap((name) => row(b, name)))) {
    const real = there.find((x) => sameCopy(x, c));
    if (!real || (real.set && !c.set)) return c;
  }
  for (const [i, board] of before.entries()) for (const name of i === 0 ? ['graveyard', 'banishedZone', 'hand'] : ['graveyard', 'banishedZone']) {
    if (JSON.stringify(pile(board, name)) === JSON.stringify(pile(now[i], name))) continue;
    const arrived = pile(live[i], name).find((c) => c.uid && !pile(board, name).some((x) => sameCopy(x, c)));
    if (arrived) return arrived;
  }
  return null;
}

const ZONES = { monsters: 'm1', spelltraps: 'st', graveyard: 'graveyard', hand: 'hand', banished: 'banishedZone' };
export function sourceNow(self, live) {
  const card = self && self.card, name = self && ZONES[self.zone];
  if (!card || !name) return null;
  const list = ((live[self.side === 'theirs' ? 1 : 0] || {})[name]) || [];
  const index = list.findIndex((slot) => { const c = ROWS.includes(name) ? cardIn(slot) : slot; return !!c && sameCopy(c, card) && !(c.set && !card.set); });
  return index < 0 ? null : { ...self, index, card: ROWS.includes(name) ? cardIn(list[index]) : list[index] };
}
