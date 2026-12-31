// Cards chained to a Spell or Trap of your own, offered as you activate it (its costs paid, before
// the other player can answer): Trap Reclamation, Spell Reclamation and Serial Spell.
//   ownChains(...)    -> [{ name, card, from: 'st' | 'hand', index }] that can be chained now
//   payOwnChain(...)  -> the board with its cost paid and the card in the graveyard
// A reclaimed card carries `reclaimed` while it's on the field; top-rules.js returns it to its
// owner's hand once it's sent to the graveyard. Serial Spell's copy of the effect is carried out
// by the phone after the Spell itself.
import { sameCopy } from './copies.js';
import { lockedOut } from './lockdown.js';
import { lockProblems } from './turn-locks.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const leaving = (c) => { const { destroyedTurn, reclaimed, ...rest } = c; return { ...rest, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 }; };
const empty = () => ({ card: { defenseMode: false, exists: false } });
const RECLAIMS = { 'Trap Reclamation': 'Trap', 'Spell Reclamation': 'Spell' };

export function ownChains({ card, self, board, room, me }) {
  const duel = room && room.duel;
  if (!card || !self || self.zone !== 'spelltraps' || !board || !duel) return [];
  const here = cardIn((board.st || [])[self.index]);
  if (!exists(here) || !sameCopy(here, card)) return [];
  const usable = (c, from) => c && !sameCopy(c, card) && !lockedOut(room, c) && !lockProblems(room, me, { kind: 'activate', card: c, from }).length;
  const fits = (c) => (RECLAIMS[c.name] ? new RegExp(RECLAIMS[c.name]).test(card.type || '') && !here.reclaimed && (board.hand || []).some(Boolean)
    : c.name === 'Serial Spell' && /Spell/.test(card.type || '') && card.race === 'Normal');
  const out = [];
  (board.st || []).forEach((slot, index) => {
    const c = cardIn(slot);
    if (exists(c) && c.set && fits(c) && !(c.setTurn != null && c.setTurn === duel.turn) && usable(c, 'st')) out.push({ name: c.name, card: c, from: 'st', index });
  });
  // A Quick-Play Spell from the hand: in your own turn, with a free zone.
  const free = [1, 2, 3, 4, 5].some((i) => !exists(cardIn((board.st || [])[i])));
  if (duel.turnPlayer === me && free) (board.hand || []).forEach((c, index) => { if (c && c.name === 'Serial Spell' && fits(c) && usable(c, 'hand')) out.push({ name: c.name, card: c, from: 'hand', index }); });
  return out.filter((o, i) => out.findIndex((x) => x.name === o.name) === i);
}

export function payOwnChain({ board, option, self, discard }) {
  const b = { ...board, st: [...board.st], hand: [...board.hand], graveyard: [...board.graveyard] };
  if (option.from === 'st') b.st[option.index] = empty(); else b.hand.splice(option.index, 1);
  if (option.name === 'Serial Spell') b.graveyard.push(...b.hand.splice(0).map(leaving));
  else {
    const i = b.hand.findIndex((c) => c && sameCopy(c, discard));
    if (i < 0) return null;
    b.graveyard.push(leaving(b.hand.splice(i, 1)[0]));
    const slot = b.st[self.index], here = cardIn(slot);
    b.st[self.index] = slot && slot.card ? { ...slot, card: { ...here, reclaimed: true } } : { ...here, reclaimed: true };
  }
  b.graveyard.push(leaving(option.card));
  return b;
}
