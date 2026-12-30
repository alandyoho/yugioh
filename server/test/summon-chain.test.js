// Super Polymerization after a Summon and in a Chain, and Extra Deck monsters returned to the hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { settleReturns } from '../src/duelDecks.js';
import { findSummonResponses } from '../shared/summon-responses.js';
import { findActivationResponses, linkFor } from '../shared/activation-responses.js';

const POLY = { name: 'Super Polymerization', type: 'Spell Card', race: 'Quick-Play', desc: "Discard 1 card; Fusion Summon 1 Fusion Monster from your Extra Deck, using monsters from either field as Fusion Material. Neither player can activate cards or effects in response to this card's activation." };
let n = 1;
const card = (name, user, more = {}) => ({ id: 7000 + n, uid: `c${n++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Aqua', attribute: 'WATER', level: 2, atk: 1000, def: 500, desc: '', user, exists: true, ...more });
const E = () => ({ card: { exists: false } });
const board = (o = {}) => ({ m1: Array.from({ length: 6 }, (_, i) => (o.m || {})[i] || E()), st: Array.from({ length: 7 }, (_, i) => (o.s || {})[i] || E()), hand: o.hand || [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const poly = (more = {}) => card(POLY.name, 'bob', { ...POLY, frameType: 'spell', set: true, setTurn: 1, ...more });
const summon = (guest) => {
  const before = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: guest, duel: { turn: 5, turnPlayer: 'ann', phase: 'main1', startedAt: 1, log: [] } };
  return applyRoomRules(before, { ...before, hostBoard: board({ m: { 1: card('Swap Frog', 'ann') } }), duel: { ...before.duel, normalSummon: { by: 'ann', turn: 5 } } });
};

test('Super Polymerization is offered after a Summon', () => {
  const room = summon(board({ s: { 1: poly() }, hand: [card('Voltic', 'bob', { exists: false })] }));
  assert.ok(room.duel.pendingSummon);
  const [o] = findSummonResponses({ board: room.guestBoard, duel: room.duel, pending: room.duel.pendingSummon, room });
  assert.deepEqual([o.card.name, o.generic], [POLY.name, true]);
  assert.equal(summon(board({ s: { 1: poly() } })).duel.pendingSummon, undefined, 'nothing to discard');
  assert.equal(summon(board({ s: { 1: poly({ setTurn: 5 }) }, hand: [card('Voltic', 'bob')] })).duel.pendingSummon, undefined, 'Set this turn');
});

test('Super Polymerization can be chained, and nothing can be chained to it', () => {
  const s = poly(), room = { host: 'ann', opponent: 'bob', hostBoard: board({ m: { 1: card('Swap Frog', 'ann') }, s: { 1: card('Magic Jammer', 'ann', { type: 'Trap Card', frameType: 'trap', race: 'Counter', set: true, setTurn: 1, desc: 'When a Spell Card is activated: Discard 1 card; negate the activation, and if you do, destroy it.' }) }, hand: [card('X', 'ann')] }), guestBoard: board({ s: { 1: s }, hand: [card('Voltic', 'bob')] }) };
  const duel = { turn: 5, turnPlayer: 'ann', phase: 'main1' };
  const pending = { by: 'ann', board: 'hostBoard', kind: 'monster', zone: 'monsters', name: 'Swap Frog', id: 1, index: 1, at: 5, turn: 5 };
  const o = findActivationResponses({ board: room.guestBoard, duel, pending, room }).find((x) => x.card.name === POLY.name);
  assert.ok(o && o.generic);
  const link = linkFor({ option: { ...o, from: 'st' }, by: 'bob', board: 'guestBoard', turn: 5, under: pending });
  assert.equal(findActivationResponses({ board: room.hostBoard, duel, pending: { ...link, sealed: undefined }, room }).length, 1, 'Magic Jammer would answer a Spell');
  assert.equal(findActivationResponses({ board: room.hostBoard, duel, pending: link, room }).length, 0);
});

test('An Xyz Monster returned to the hand goes to the Extra Deck, once', () => {
  const eye = card('Number 11: Big Eye', 'ann', { type: 'XYZ Monster', frameType: 'xyz', level: 7 });
  const before = { host: 'ann', opponent: 'bob', hostBoard: board({ m: { 1: eye } }), guestBoard: board(), duel: { turn: 5, turnPlayer: 'ann', phase: 'main1', startedAt: 1, log: [] } };
  const frog = card('Swap Frog', 'ann', { exists: false });
  const room = applyRoomRules(before, { ...before, hostBoard: board({ hand: [frog, { ...eye, exists: false }] }) });
  assert.deepEqual(room.hostBoard.hand.map((c) => c.name), ['Swap Frog']);
  assert.match(room.duel.log.at(-1).text, /Big Eye returned to ann's Extra Deck/);
  let deck = { mainDeck: [], extraDeck: [] };
  const settle = (r) => settleReturns(r, () => deck, (_, d) => { deck = d; });
  settle(room); settle(room);
  assert.deepEqual(deck.extraDeck.map((c) => c.name), ['Number 11: Big Eye']);
});
