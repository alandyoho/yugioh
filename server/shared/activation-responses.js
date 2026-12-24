// Responding to an activation: before a card's effect is carried out (after its costs), the
// player using it writes duel.pendingActivation; the server keeps it open only when the other
// player has a set card that could negate it (applyActivationWindow), so neither screen looks
// at the other's face-down cards. The other player answers on their screen (or the bot does),
// writing duel.activationAnswer; a negated effect stops and its card goes to the graveyard.
//
//   duel.pendingActivation: { by, board, kind, name, id, zone, index, at, turn }
//     kind: 'spell' | 'trap' | 'monster' (a monster's effect)
//   duel.activationAnswer: { at, by, negated, name }   (at: the pendingActivation it answers)

import { lockedOut } from './lockdown.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const other = (board) => (board === 'hostBoard' ? 'guestBoard' : 'hostBoard');
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

// ---- the cards the app carries out itself ----
//   kinds: what it answers; pay: LP ('half' or a number); discard: 1 card from the hand
//   ('Spell': a Spell); destroyMonster: the monster whose effect it was is destroyed;
//   opponentsOnly: only the opponent's activation; battleOnly: only in the Battle Phase
export const ACTIVATION_RESPONSES = {
  'Solemn Judgment': { kinds: ['spell', 'trap'], pay: 'half' },
  'Magic Jammer': { kinds: ['spell'], discard: 'any' },
  'Seven Tools of the Bandit': { kinds: ['trap'], pay: 1000 },
  'Cursed Seal of the Forbidden Spell': { kinds: ['spell'], discard: 'Spell' },
  'Divine Wrath': { kinds: ['monster'], discard: 'any', destroyMonster: true },
  'Trap Jammer': { kinds: ['trap'], battleOnly: true },
};
const NEGATE_WORDING = /negate (?:the|its|that card's|their) activation/i;

export function describeActivationResponse(entry) {
  const parts = [];
  if (entry.pay) parts.push(entry.pay === 'half' ? 'pay half your LP' : `pay ${entry.pay} LP`);
  if (entry.discard) parts.push(entry.discard === 'Spell' ? 'discard 1 Spell' : 'discard 1 card');
  parts.push(entry.destroyMonster ? 'negate it and destroy that monster' : 'negate it and destroy that card');
  return parts.join(', ');
}
export const activationKind = (card) => (/Monster/.test((card && card.type) || '') ? 'monster' : /Trap/.test((card && card.type) || '') ? 'trap' : 'spell');

// The responder's options: [{ key, card, index, entry }]; set cards set before this turn.
export function findActivationResponses({ board, duel, pending, room }) {
  const out = [];
  if (!board || !pending) return out;
  for (const i of [1, 2, 3, 4, 5, 6]) {
    const card = cardIn((board.st || [])[i]);
    if (!exists(card) || !card.set || !/Trap|Spell/.test(card.type || '')) continue;
    if (duel && card.setTurn != null && card.setTurn === duel.turn) continue;
    if (room && lockedOut(room, card)) continue;
    const entry = ACTIVATION_RESPONSES[card.name] || null;
    if (entry) {
      if (!entry.kinds.includes(pending.kind)) continue;
      if (entry.battleOnly && !(duel && duel.phase === 'battle')) continue;
      if (entry.pay && entry.pay !== 'half' && (Number(board.lifePoints) || 0) <= entry.pay) continue;
      if (entry.discard && !(board.hand || []).some((c) => c && c.id !== card.id && (entry.discard !== 'Spell' || /Spell/.test(c.type || '')))) continue;
      out.push({ key: `st:${i}:${card.id}`, card, index: i, entry });
    } else if (NEGATE_WORDING.test(card.desc || '')) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null });
  }
  return out.sort((a, b) => (a.entry ? 0 : 1) - (b.entry ? 0 : 1));
}

// The server rule: a new pendingActivation stays open only if the other player could answer;
// one from an earlier turn closes.
export function applyActivationWindow(previous, next) {
  if (!next || !next.duel) return next;
  const duel = next.duel;
  const p = duel.pendingActivation;
  if (!p) return next;
  const was = previous && previous.duel && previous.duel.pendingActivation;
  if (duel.result || p.turn !== duel.turn) return { ...next, duel: { ...duel, pendingActivation: null } };
  if (was && was.at === p.at) return next;
  if (findActivationResponses({ board: next[other(p.board)], duel, pending: p, room: next }).length) return next;
  return { ...next, duel: { ...duel, pendingActivation: null, activationAnswer: { at: p.at, by: null, negated: false } } };
}

// Uses one option: discard is the hand card discarded for it (when the entry needs one).
// Returns { responder, activator, negated } (boards copied). Without an entry the card is only
// flipped face-up (the player does the rest) and nothing is negated.
export function applyActivationResponse({ option, responder, activator, pending, discard, names }) {
  const copy = (b) => ({ ...b, m1: [...(b.m1 || [])], st: [...(b.st || [])], graveyard: [...(b.graveyard || [])], hand: [...(b.hand || [])] });
  const r = copy(responder);
  const a = copy(activator);
  const card = option.card;
  const entry = option.entry;
  if (!entry) { r.st[option.index] = { ...card, set: false }; return { responder: r, activator: a, negated: false }; }
  r.st[option.index] = emptySlot();
  r.graveyard.push(leaving(card));
  const lp = Number(r.lifePoints) || 0;
  if (entry.pay) r.lifePoints = Math.max(0, lp - (entry.pay === 'half' ? Math.floor(lp / 2) : entry.pay));
  if (entry.discard && discard) {
    const i = r.hand.findIndex((c) => c && c.id === discard.id);
    if (i >= 0) r.graveyard.push(leaving(r.hand.splice(i, 1)[0]));
  }
  // The card whose activation it was: destroyed (a Spell or Trap where it is; the monster for
  // Divine Wrath).
  const row = pending.zone === 'monsters' ? 'm1' : pending.zone === 'spelltraps' ? 'st' : null;
  if (row && (row === 'st' || entry.destroyMonster)) {
    const here = cardIn(a[row][pending.index]);
    if (exists(here) && here.id === pending.id) {
      a[row][pending.index] = emptySlot();
      const home = here.user === names.responder ? r : a;
      home.graveyard.push(leaving(here));
      for (const m of here.xyzMaterials || []) home.graveyard.push(leaving(m));
    }
  }
  return { responder: r, activator: a, negated: true };
}
