// Cards that cost Life Points to keep, each Standby Phase of their controller: Messenger of
// Peace ("pay 100 LP or destroy this card"), Imperial Order ("you must pay 700 LP (this is not
// optional), or this card is destroyed"), Mirror Wall, Fairy Box, Mask of Brutality...
// When the Standby Phase starts, the server (applyUpkeepRule) pays the ones that must be paid
// (or destroys the card when the player can't), and lists the others in duel.upkeep for the
// player (or the bot) to choose: pay, or let the card be destroyed (resolveUpkeep).
//
// The same for the End Phase (Grapple Blocker, Summoning Curse), and costs paid with cards:
// Koa'ki Meiru ("destroy this card unless you send 1 "Iron Core of Koa'ki Meiru" from your hand to
// the Graveyard or reveal 1 Rock monster in your hand"), Iron Core Specimen Lab, Yubel ("Tribute 1
// other monster or destroy this card").
//
//   duel.upkeep: [{ board, row, index, id, name, phase, pay?, costs?: [{ kind: 'send'|'reveal'|'tribute', filter? }] }]

const SLOTS = { m1: [1, 2, 3, 4, 5], st: [1, 2, 3, 4, 5, 6] };
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

import { sameCopy, uidOf, isIt } from './copies.js';
import { parseWhich, matchesFilter, notePaid } from './card-actions.js';
import { asWorn } from './worn.js';

const UPKEEP = /(?:Once per turn, )?during (?:each of )?(?:your|the) (Standby|End) Phases?, (you must )?pay (\d+) (?:LP|Life Points)( \(this is not optional\))?,? or (?:destroy this (?:card|Token)|this card is destroyed)/i;
// Koa'ki Meiru, Iron Core Specimen Lab: "destroy this card unless you send X from your hand to the
// Graveyard (or reveal Y in your hand)" / "unless you reveal Y in your hand".
const UNLESS = /During each of your (Standby|End) Phases?[,:] destroy this card unless you (?:send (.+?) from your hand to the (?:GY|Graveyard)(?: or reveal (.+?) in (?:your|you) hand)?|reveal (.+?) in (?:your|you) hand)\./i;
// Rocket Arrow Express: "During each of your Standby Phases, destroy this card unless you send your
// entire hand to the Graveyard (min.1)."
const WHOLE_HAND = /During each of your (Standby|End) Phases?, destroy this card unless you send your entire hand to the (?:GY|Graveyard)\s*\(min\.\s*1\)\./i;
// Yubel: "During your End Phase: Tribute 1 other monster or destroy this card."
// The Unfriendly Amazon: "Tribute 1 of your monsters on the field (excluding this monster) during each of
// your Standby Phases. If you do not, this card is destroyed."; The Regulation of Tribe.
export const TRIBUTE_OR_LOST = /Tribute 1 (?:of your monsters on the field(?: \(excluding this monster\))?|monster from your side of the field) during each of your Standby Phases\. If you do not, this card is destroyed\./i;
const TRIBUTE_OR = /During (?:each of )?your (Standby|End) Phases?:? Tribute 1 other monster or destroy this card\./i;
// Spirit's Invitation: "Pay 500 Life Points during each of your Standby Phases. If you do not, destroy this card."
const PAY_OR_LOST = /(?:^|\. )Pay (\d+) Life Points during each of your Standby Phases\. If you do not, destroy this card\./i;
const PHASE = { standby: 'standby', end: 'end' };
// { phase, pay, mandatory } for a card that costs LP to keep, { phase, costs } for one kept with
// cards, or null.
export function upkeepOf(card) {
  const text = ((card && card.desc) || '').replace(/\n/g, ' ');
  { const own = text.match(/The controller of this card pays (\d+) Life Points during each of (?:his\/her|their) Standby Phases \(this is not optional\)/i); if (own) return { phase: PHASE.standby, pay: Number(own[1]), mandatory: true }; }
  // Mind Protector.
  { const own = text.match(/This card's controller must pay (\d+) Life Points during each of their Standby Phases\. If they cannot, destroy this card\./i); if (own) return { phase: PHASE.standby, pay: Number(own[1]), mandatory: true }; }
  let m = text.match(UPKEEP);
  if (m) return { phase: PHASE[m[1].toLowerCase()], pay: Number(m[3]), mandatory: !!(m[2] || m[4]) };
  // Spiritual Energy Settle Machine.
  if (/Discard 1 card from your hand during each of your End Phases\. If you do not, destroy this card\./i.test(text)) return { phase: PHASE.end, costs: [{ kind: 'send', filter: { kind: 'card' } }] };
  if ((m = text.match(PAY_OR_LOST))) return { phase: PHASE.standby, pay: Number(m[1]), mandatory: false };
  if ((m = text.match(UNLESS))) {
    const costs = [];
    const send = m[2] && parseWhich(m[2]);
    if (m[2] && !send) return null;
    if (send) costs.push({ kind: 'send', filter: send.filter });
    const shown = m[3] || m[4];
    const reveal = shown && parseWhich(shown);
    if (shown && !reveal) return null;
    if (reveal) costs.push({ kind: 'reveal', filter: reveal.filter });
    return { phase: PHASE[m[1].toLowerCase()], mandatory: false, costs };
  }
  if ((m = text.match(WHOLE_HAND))) return { phase: PHASE[m[1].toLowerCase()], mandatory: false, costs: [{ kind: 'sendHand' }] };
  if (TRIBUTE_OR_LOST.test(text)) return { phase: PHASE.standby, mandatory: false, costs: [{ kind: 'tribute' }] };
  if ((m = text.match(TRIBUTE_OR))) return { phase: PHASE[m[1].toLowerCase()], mandatory: false, costs: [{ kind: 'tribute' }] };
  return null;
}

// The cards that would pay one of an entry's costs: [{ key, card, side, zone, index }] for the
// card picker (send, reveal: from the hand; tribute: another monster you control).
export function upkeepOptions(board, entry, cost) {
  if (!board || !cost) return [];
  // The whole hand, as one choice (none when the hand is empty).
  if (cost.kind === 'sendHand') return (board.hand || []).length ? [{ key: 'mine:hand:all', card: board.hand[0], side: 'mine', zone: 'hand', index: -1, all: true }] : [];
  if (cost.kind === 'tribute') {
    return SLOTS.m1.map((index) => ({ index, card: cardIn((board.m1 || [])[index]) }))
      .filter(({ index, card }) => exists(card) && !(index === entry.index && entry.row === 'm1'))
      .map(({ index, card }) => ({ key: `mine:monsters:${card.id}:${index}`, card, side: 'mine', zone: 'monsters', index }));
  }
  return (board.hand || []).map((card, index) => ({ key: `mine:hand:${card.id}:${index}`, card, side: 'mine', zone: 'hand', index }))
    .filter(({ card }) => card && matchesFilter(card, cost.filter || {}));
}

// The turn player's face-up cards that cost LP to keep now: [{ board, row, index, id, name, pay, mandatory }].
// off: the other player's cards that must be paid for in "the Standby Phase", whoever's it is (Imperial Order).
export function upkeepDue(room, off = false) {
  const duel = room && room.duel;
  if (!duel || !duel.turnPlayer) return [];
  const turns = room.host === duel.turnPlayer ? 'hostBoard' : room.opponent === duel.turnPlayer ? 'guestBoard' : null;
  const board = off && turns ? (turns === 'hostBoard' ? 'guestBoard' : 'hostBoard') : turns;
  const b = board && room[board];
  if (!b) return [];
  const out = [];
  // Pandemonium: nobody pays Life Points for "Archfiend" monsters in the Standby Phase.
  const free = duel.phase === 'standby' && [room.hostBoard, room.guestBoard].some((x) => ((x && x.st) || []).map(cardIn).some((c) => exists(c) && !c.set && !c.negated && c.name === 'Pandemonium'));
  for (const row of ['m1', 'st']) for (const i of SLOTS[row]) {
    const c = asWorn(cardIn((b[row] || [])[i]), row);
    if (!exists(c) || c.set || c.negated) continue;
    const u = upkeepOf(c);
    if (free && u && u.pay && row === 'm1' && /Archfiend/.test(c.name || '')) continue;
    if (u && u.phase === duel.phase && (!off || (u.mandatory && /during the Standby Phase, you must pay/i.test(c.desc || '')))) out.push({ board, row, index: i, id: c.id, ...uidOf(c), name: c.name, turn: duel.turn, ...u });
  }
  return out;
}

// Pays for one card (pay: true, or a cost paid with a card: { kind, index } from upkeepOptions)
// or destroys it: returns the new board and an event for the log.
export function resolveUpkeep(board, entry, pay, by) {
  const b = { ...board, [entry.row]: [...(board[entry.row] || [])], graveyard: [...(board.graveyard || [])], hand: [...(board.hand || [])], m1: [...(board.m1 || [])] };
  const c = cardIn(b[entry.row][entry.index]);
  if (!exists(c) || !sameCopy(c, entry)) return { board: b, event: null };
  const lp = Number(b.lifePoints) || 0;
  const cost = pay && typeof pay === 'object' && (entry.costs || []).find((x) => x.kind === pay.kind);
  if (cost) {
    const option = upkeepOptions(board, entry, cost).find((o) => o.index === pay.index);
    if (option && cost.kind === 'reveal') return { board: b, event: { by, kind: 'upkeepRevealed', name: entry.name, card: option.card.name } };
    if (option && cost.kind === 'sendHand') {
      const sent = b.hand.splice(0);
      b.graveyard.push(...sent);
      return { board: b, event: { by, kind: 'upkeepSentHand', name: entry.name, n: sent.length } };
    }
    if (option && cost.kind === 'send') {
      b.hand.splice(option.index, 1);
      b.graveyard.push(option.card);
      return { board: b, event: { by, kind: 'upkeepSent', name: entry.name, card: option.card.name } };
    }
    if (option && cost.kind === 'tribute') {
      b.m1[option.index] = emptySlot();
      if (!option.card.isToken) b.graveyard.push(leaving(option.card));
      return { board: b, event: { by, kind: 'upkeepTributed', name: entry.name, card: option.card.name } };
    }
  }
  if (pay === true && entry.pay && lp > entry.pay) {
    b.lifePoints = lp - entry.pay;
    return { board: notePaid(b, entry.pay, entry.turn), event: { by, kind: 'upkeepPaid', name: entry.name, pay: entry.pay, card: entry.uid ?? entry.id } };
  }
  b[entry.row][entry.index] = emptySlot();
  if (!c.isToken) b.graveyard.push(leaving(c));
  return { board: b, event: { by, kind: 'upkeepDestroyed', name: entry.name } };
}

// Battle-Scarred, tied to the monster just paid for: the other player pays the same Life Points.
function battleScarred(room, events) {
  let out = room;
  for (const e of events) {
    if (!e || e.kind !== 'upkeepPaid' || e.card == null || room.duel.phase !== 'standby') continue;
    const [mine, theirs] = room.host === e.by ? ['hostBoard', 'guestBoard'] : ['guestBoard', 'hostBoard'];
    const scars = ((out[mine] || {}).st || []).map(cardIn).filter((c) => exists(c) && !c.set && !c.negated && c.name === 'Battle-Scarred' && c.equippedTo && isIt(c.equippedTo, e.card));
    if (scars.length) out = { ...out, [theirs]: { ...out[theirs], lifePoints: Math.max(0, (Number(out[theirs].lifePoints) || 0) - e.pay * scars.length) } };
  }
  return out;
}

// The server rule: when a Standby Phase starts, the payments that must be made are made, and the
// others wait in duel.upkeep; it's cleared once the phase moves on.
export function applyUpkeepRule(previous, next) {
  if (!next || !next.duel || next.duel.result) return next;
  const duel = next.duel;
  const was = previous && previous.duel;
  if (duel.phase !== 'standby' && duel.phase !== 'end') return duel.upkeep ? { ...next, duel: { ...duel, upkeep: null } } : next;
  if (was && was.phase === duel.phase && was.turn === duel.turn) return duel.event ? battleScarred(next, [].concat(duel.event)) : next;
  for (const entry of upkeepDue(next, true)) {
    const r = resolveUpkeep(next[entry.board], entry, true, next[entry.board === 'hostBoard' ? 'host' : 'opponent']);
    next = { ...next, [entry.board]: r.board, duel: { ...next.duel, ...(r.event ? { event: [...[].concat(next.duel.event || []), r.event] } : {}) } };
  }
  const due = upkeepDue(next);
  if (!due.length) return next;
  const board = due[0].board;
  const by = next[board === 'hostBoard' ? 'host' : 'opponent'];
  let b = next[board];
  const events = [];
  for (const entry of due.filter((e) => e.mandatory)) {
    const r = resolveUpkeep(b, entry, true, by);
    b = r.board;
    if (r.event) events.push(r.event);
  }
  const ev = next.duel.event;
  const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  const waiting = due.filter((e) => !e.mandatory).map(({ mandatory: _, ...e }) => e);
  return battleScarred({ ...next, [board]: b, duel: { ...next.duel, upkeep: waiting.length ? waiting : null, ...(events.length ? { event: [...before, ...events] } : {}) } }, events);
}
