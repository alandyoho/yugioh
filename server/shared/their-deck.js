// Cards an effect took from the other player's side to that player's own Deck (Trap Dustshoot, Phoenix
// Wing Wind Blast). Only the server can put them there: duel.toTheirDeck asks it to, in the same write
// that takes them out (server/src/rules.js applyToTheirDeck).
import { copyKey } from './copies.js';

const PILES = { hand: 'hand', graveyard: 'graveyard', banished: 'banished', monsters: 'field', spelltraps: 'field' };

// One entry for each place they came from (Fiber Jar: the hand, the field and the graveyard):
// [{ from, ids, top?, bottom? }]. me: whoever uses the effect, whose own cards aren't the other player's.
export function backToTheirDeck(picks, step, me) {
  const out = [];
  for (const p of picks) {
    const from = p.side === 'theirs' && PILES[p.zone];
    if (!from || !p.card || p.card.isToken || p.card.user === me) continue;
    let entry = out.find((x) => x.from === from);
    if (!entry) out.push(entry = { from, ids: [], ...(step.top ? { top: true } : step.bottom ? { bottom: true } : {}) });
    entry.ids.push(copyKey(p.card));
  }
  return out;
}

// The value of duel.toTheirDeck for those entries.
export const theirDeckField = (board, entries, at) => ({ board, ...entries[0], ...(entries.length > 1 ? { also: entries.slice(1) } : {}), at });
