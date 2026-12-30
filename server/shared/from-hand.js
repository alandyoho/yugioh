// Traps and Quick-Play Spells a card lets you activate from your hand when the other player acts:
//   Traptrix Atrax    "You can activate "Hole" Normal Trap Cards from your hand."
//   Jetroid           while it is attacked, any Trap
//   Condemned Maiden  once per Duel, a Quick-Play Spell in the other player's turn (duel.locks 'maidenUsed')
// The windows (summon-responses.js, attack-responses.js) look at the board as if those cards were
// Set in free Spell & Trap Zones (withHandCards); using one puts it there first (placeFromHand).
import { sameCopy, isIt } from './copies.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const upNamed = (board, name) => ((board && board.m1) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === name);

// me: whose hand it is.
export function activatesFromHand(card, board, duel, me) {
  if (!card || !board) return false;
  if (/Trap/.test(card.type || '')) {
    if (card.race === 'Normal' && /\bHole\b/.test(card.name || '') && upNamed(board, 'Traptrix Atrax')) return true;
    const pa = duel && duel.pendingAttack, hit = pa && me && pa.by !== me && pa.targetIndex != null ? cardIn((board.m1 || [])[pa.targetIndex]) : null;
    return exists(hit) && hit.name === 'Jetroid' && isIt(hit, pa.targetUid || pa.targetId);
  }
  return /Spell/.test(card.type || '') && card.race === 'Quick-Play' && !!duel && !!me && !!duel.turnPlayer && duel.turnPlayer !== me
    && upNamed(board, 'Condemned Maiden') && !(duel.locks || []).some((l) => l && l.kind === 'maidenUsed' && l.by === me);
}

export function withHandCards(board, duel, me) {
  const from = ((board && board.hand) || []).filter((c) => activatesFromHand(c, board, duel, me));
  if (!from.length) return board;
  const st = [...(board.st || [])];
  for (const card of from) {
    const zone = [1, 2, 3, 4, 5].find((i) => !exists(cardIn(st[i])));
    if (!zone) break;
    st[zone] = { ...card, exists: true, set: true, fromHand: true };
  }
  return { ...board, st };
}

// The board with an option's card moved from the hand to its zone, still face-down.
export function placeFromHand(board, card, index) {
  if (!card || !card.fromHand) return board;
  const at = (board.hand || []).findIndex((c) => c && sameCopy(c, card));
  if (at < 0) return board;
  const { fromHand, ...rest } = card, st = [...(board.st || [])];
  st[index] = rest;
  return { ...board, st, hand: board.hand.filter((_, i) => i !== at) };
}
