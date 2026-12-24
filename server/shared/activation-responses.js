// Responding to an activation: before a card's effect is carried out (after its costs), the
// player using it writes duel.pendingActivation; the server keeps it open only when the other
// player has a set card that could negate it (applyActivationWindow), so neither screen looks
// at the other's face-down cards. The other player answers on their screen (or the bot does),
// writing duel.activationAnswer; a negated effect stops and its card goes to the graveyard.
//
//   duel.pendingActivation: the top link of the Chain
//     { by, board, kind, name, id, zone, index, at, turn, response?, chain: [lower links], passed? }
//     kind: 'spell' | 'trap' | 'monster' (a monster's effect); response: the response card's name
//     (a link added by responding); chain: the links under it, the first card at the bottom
//   duel.activationAnswer: { at, by, negated, name }   (at: the bottom link it answers)
//
// A Chain: responding adds a link (its costs are paid then: the card goes to the graveyard, LP,
// the discard) that the other player can respond to in turn. When the player who could respond
// passes, or can't respond, the server resolves the links from the top down (applyChainRule):
// a link that wasn't negated itself negates the one under it.

import { lockedOut } from './lockdown.js';
import { materialsOf, detach } from './xyz.js';
import { SUMMON_RESPONSES, resolveSummonResponse } from './summon-responses.js';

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
  // These negate the monster's effects (until the end of the turn), so its effect does nothing;
  // the monster stays. Effect Veiler is used from the hand, during the opponent's Main Phase.
  'Breakthrough Skill': { kinds: ['monster'], negateMonster: true, onField: true },
  'Effect Veiler': { kinds: ['monster'], negateMonster: true, onField: true, from: 'hand', phases: ['main1', 'main2'] },
  // Face-up Xyz Monsters that detach materials (shared/xyz.js) and stay on the field.
  'Evolzar Dolkka': { kinds: ['monster'], from: 'm1', detach: 1, destroyMonster: true },
  'Evolzar Laggia': { kinds: ['spell', 'trap'], from: 'm1', detach: 2 },
  'Photon Strike Bounzer': { kinds: ['monster'], from: 'm1', detach: 1, opponentsOnly: true, damage: 1000, oncePerTurn: true },
  'Norito the Moral Leader': { kinds: ['spell', 'trap'], from: 'm1', detach: 1, opponentsOnly: true, oncePerTurn: true },
  // Face-up monsters, no cost. specialSummonedOnly: only a Special Summoned monster's effect.
  'Justice Bringer': { kinds: ['monster'], from: 'm1', detach: 0, opponentsOnly: true, oncePerTurn: true, specialSummonedOnly: true },
};
const NEGATE_WORDING = /negate (?:the|its|that card's|their) activation/i;

export function describeActivationResponse(entry) {
  const parts = [];
  if (entry.pay) parts.push(entry.pay === 'half' ? 'pay half your LP' : `pay ${entry.pay} LP`);
  if (entry.discard) parts.push(entry.discard === 'Spell' ? 'discard 1 Spell' : 'discard 1 card');
  if (entry.from === 'hand') parts.push('send this card to the graveyard');
  if (entry.detach) parts.push(`detach ${entry.detach} material${entry.detach === 1 ? '' : 's'}`);
  parts.push(entry.negateMonster ? "negate that monster's effects until the end of the turn" : entry.destroyMonster ? 'negate it and destroy that monster' : entry.damage ? `negate it and inflict ${entry.damage} damage` : 'negate it and destroy that card');
  return parts.join(', ');
}
export const activationKind = (card) => (/Monster/.test((card && card.type) || '') ? 'monster' : /Trap/.test((card && card.type) || '') ? 'trap' : 'spell');

// The responder's options: [{ key, card, index, from?, entry }]: set cards set before this turn,
// and cards used from the hand (from: 'hand'; index is in the hand).
export function findActivationResponses({ board, duel, pending, room }) {
  const out = [];
  if (!board || !pending) return out;
  for (const i of [1, 2, 3, 4, 5, 6]) {
    const card = cardIn((board.st || [])[i]);
    if (!exists(card) || !card.set || !/Trap|Spell/.test(card.type || '')) continue;
    if (duel && card.setTurn != null && card.setTurn === duel.turn) continue;
    if (room && lockedOut(room, card)) continue;
    const entry = ACTIVATION_RESPONSES[card.name] || null;
    if (entry && entry.from) continue;
    if (entry) {
      if (!entry.kinds.includes(pending.kind)) continue;
      if (entry.onField && pending.zone !== 'monsters') continue;
      if (entry.battleOnly && !(duel && duel.phase === 'battle')) continue;
      if (entry.pay && entry.pay !== 'half' && (Number(board.lifePoints) || 0) <= entry.pay) continue;
      if (entry.discard && !(board.hand || []).some((c) => c && c.id !== card.id && (entry.discard !== 'Spell' || /Spell/.test(c.type || '')))) continue;
      out.push({ key: `st:${i}:${card.id}`, card, index: i, entry });
    } else if (NEGATE_WORDING.test(card.desc || '')) out.push({ key: `st:${i}:${card.id}`, card, index: i, entry: null });
  }
  // From the hand (Effect Veiler): during the other player's turn, against a monster on the field.
  (board.hand || []).forEach((card, i) => {
    const entry = card && ACTIVATION_RESPONSES[card.name];
    if (!entry || entry.from !== 'hand' || !entry.kinds.includes(pending.kind)) return;
    if (entry.onField && pending.zone !== 'monsters') return;
    if (duel && duel.turnPlayer && duel.turnPlayer !== pending.by) return;
    if (entry.phases && duel && duel.phase && !entry.phases.includes(duel.phase)) return;
    out.push({ key: `hand:${i}:${card.id}`, card, index: i, from: 'hand', entry });
  });
  // Face-up Xyz Monsters (Evolzar Dolkka): enough materials, face-up, not negated, either turn.
  for (const i of [1, 2, 3, 4, 5]) {
    const card = cardIn((board.m1 || [])[i]);
    const entry = exists(card) && !card.set && !card.negated ? ACTIVATION_RESPONSES[card.name] : null;
    if (!entry || entry.from !== 'm1' || !entry.kinds.includes(pending.kind)) continue;
    if (materialsOf(card) < (entry.detach || 0)) continue;
    if (room && lockedOut(room, card)) continue;
    if (entry.specialSummonedOnly) {
      const activator = room && cardIn(((room[pending.board] || {}).m1 || [])[pending.index]);
      if (pending.zone !== 'monsters' || !activator || !activator.specialSummoned) continue;
    }
    if (entry.oncePerTurn && duel && (duel.used || []).some((u) => u && u.key === `xyzResponse:${card.id}` && u.turn === duel.turn)) continue;
    out.push({ key: `m1:${i}:${card.id}`, card, index: i, from: 'm1', entry });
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
  if ((Array.isArray(p.chain) && p.chain.length) || p.summon) return next; // applyChainRule
  if (findActivationResponses({ board: next[other(p.board)], duel, pending: p, room: next }).length) return next;
  return { ...next, duel: { ...duel, pendingActivation: null, activationAnswer: { at: p.at, by: null, negated: false } } };
}

const copyBoard = (b) => ({ ...b, m1: [...(b.m1 || [])], st: [...(b.st || [])], graveyard: [...(b.graveyard || [])], hand: [...(b.hand || [])] });

// Using a response: its costs, paid when it's added to the Chain. The card goes to the graveyard
// (or, without an entry, is only flipped face-up), the LP and the discard are paid.
export function payResponse({ option, responder, discard }) {
  const r = copyBoard(responder);
  const card = option.card;
  const entry = option.entry;
  if (!entry) { r.st[option.index] = { ...card, set: false }; return r; }
  if (option.from === 'm1') {
    r.m1 = [...r.m1];
    detach({ board: r, index: option.index, n: entry.detach });
    return r;
  }
  if (option.from === 'hand') {
    const i = r.hand.findIndex((c) => c && c.id === card.id);
    if (i >= 0) r.hand.splice(i, 1);
  } else r.st[option.index] = emptySlot();
  r.graveyard.push(leaving(card));
  const lp = Number(r.lifePoints) || 0;
  if (entry.pay) r.lifePoints = Math.max(0, lp - (entry.pay === 'half' ? Math.floor(lp / 2) : entry.pay));
  if (entry.discard && discard) {
    const i = r.hand.findIndex((c) => c && c.id === discard.id);
    if (i >= 0) r.graveyard.push(leaving(r.hand.splice(i, 1)[0]));
  }
  return r;
}

// The link a response adds to the Chain.
export function linkFor({ option, by, board, turn, under }) {
  const { chain = [], passed: _, ...below } = under;
  return {
    by, board, kind: activationKind(option.card), name: option.card.name, id: option.card.id,
    zone: option.from === 'hand' ? 'hand' : option.from === 'm1' ? 'monsters' : 'spelltraps', index: option.index, at: Math.max(Date.now(), (under.at || 0) + 1), turn,
    response: option.card.name, chain: [...chain, below],
  };
}

// A response resolving against the link under it (target): its card is destroyed where it is (a
// Spell or Trap; the monster for Divine Wrath), or the monster's effects are negated (Effect
// Veiler). owner/target: the boards of the response's and the target's players.
export function resolveResponse({ entry, target, owner, targetBoard, names }) {
  const r = copyBoard(owner);
  const a = copyBoard(targetBoard);
  // Photon Strike Bounzer: the effect is negated (the monster stays) and its player takes damage.
  if (entry.damage) {
    a.lifePoints = Math.max(0, (Number(a.lifePoints) || 0) - entry.damage);
    return { owner: r, targetBoard: a };
  }
  if (entry.negateMonster) {
    const here = target.zone === 'monsters' ? cardIn(a.m1[target.index]) : null;
    if (exists(here) && here.id === target.id) {
      const updated = { ...here, negated: target.turn || true };
      a.m1[target.index] = a.m1[target.index] && a.m1[target.index].card ? { ...a.m1[target.index], card: updated } : updated;
    }
    return { owner: r, targetBoard: a };
  }
  const row = target.zone === 'monsters' ? 'm1' : target.zone === 'spelltraps' ? 'st' : null;
  if (row && (row === 'st' || entry.destroyMonster)) {
    const here = cardIn(a[row][target.index]);
    if (exists(here) && here.id === target.id) {
      a[row][target.index] = emptySlot();
      const home = here.user === names.owner ? r : a;
      home.graveyard.push(leaving(here));
      for (const m of here.xyzMaterials || []) home.graveyard.push(leaving(m));
    }
  }
  return { owner: r, targetBoard: a };
}

// Uses one option and resolves it at once (a Chain of two): { responder, activator, negated }.
export function applyActivationResponse({ option, responder, activator, pending, discard, names }) {
  const paid = payResponse({ option, responder, discard });
  if (!option.entry) return { responder: paid, activator: copyBoard(activator), negated: false };
  const r = resolveResponse({ entry: option.entry, target: pending, owner: paid, targetBoard: activator, names: { owner: names.responder, target: names.activator } });
  return { responder: r.owner, activator: r.targetBoard, negated: true };
}

const BOARD_OF = { hostBoard: 'host', guestBoard: 'opponent' };
// The server rule for a Chain: once the player who could respond passes (pendingActivation.passed),
// or a new link has nothing that could answer it, the links resolve from the top down.
export function applyChainRule(previous, next) {
  if (!next || !next.duel) return next;
  const p = next.duel.pendingActivation;
  if (!p || next.duel.result) return next;
  const chain = Array.isArray(p.chain) ? p.chain : [];
  const was = previous && previous.duel && previous.duel.pendingActivation;
  const fresh = !(was && was.at === p.at);
  // A Summon response (Bottomless Trap Hole) is the first link of a Chain of its own.
  const stuck = (chain.length || p.summon) && fresh && !findActivationResponses({ board: next[other(p.board)], duel: next.duel, pending: p, room: next }).length;
  if (!p.passed && !stuck) return next;
  const links = [...chain, p];
  const boards = { hostBoard: next.hostBoard, guestBoard: next.guestBoard };
  const negated = links.map(() => false);
  const events = [];
  const used = [];
  for (let i = links.length - 1; i >= 1; i--) {
    if (negated[i]) continue;
    const link = links[i];
    const target = links[i - 1];
    const entry = ACTIVATION_RESPONSES[link.response];
    if (!entry || link.board === target.board) continue;
    const r = resolveResponse({ entry, target, owner: boards[link.board], targetBoard: boards[target.board], names: { owner: link.by } });
    boards[link.board] = r.owner;
    boards[target.board] = r.targetBoard;
    negated[i - 1] = true;
    events.push({ by: link.by, kind: 'negatedActivation', name: link.response, target: target.name });
    if (entry.oncePerTurn) used.push({ by: link.by, key: `xyzResponse:${link.id}`, turn: next.duel.turn });
  }
  // A Summon response at the bottom that wasn't negated: it resolves (the server does it, as
  // there's no one waiting to carry it out).
  const base = links[0];
  if (base.summon && !negated[0]) {
    const entry = SUMMON_RESPONSES[base.response];
    const summonBoard = base.summon.board;
    if (entry && summonBoard !== base.board) {
      const r = resolveSummonResponse({ entry, responder: boards[base.board], summoner: boards[summonBoard], pending: base.summon, names: { responder: base.by, summoner: base.summon.by } });
      boards[base.board] = r.responder;
      boards[summonBoard] = r.summoner;
      events.push({ by: base.by, kind: 'summonResponse', name: base.response, destroyed: r.destroyed, banish: !!entry.banish });
    }
  }
  if (!events.length) events.push({ by: next[BOARD_OF[other(p.board)]] || null, kind: 'noActivationResponse' });
  const ev = next.duel.event;
  const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  const answer = { at: links[0].at, by: links[1] ? links[1].by : null, negated: negated[0], ...(negated[0] ? { name: links[1].response } : {}) };
  const usedNow = used.length ? { used: [...(next.duel.used || []).filter((u) => u && (u.duel || u.turn === next.duel.turn)), ...used] } : {};
  return { ...next, ...boards, duel: { ...next.duel, ...usedNow, pendingActivation: null, activationAnswer: answer, event: [...before, ...events] } };
}
