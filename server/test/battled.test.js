import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = (m1 = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m1[i]) || empty()), st: [null, 1, 2, 3, 4, 5, 6].map(() => empty()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const cerberus = { id: 11, name: 'Mythical Beast Cerberus', type: 'Effect Monster', exists: true, counters: 3, user: 'a',
  desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves. Gains 500 ATK for each Spell Counter on it. At the end of the Battle Phase, if this card battled, remove all Spell Counters on it.' };
const other = { id: 22, name: 'Kuriboh', type: 'Effect Monster', exists: true, user: 'b', desc: '' };
const room = (duel, m1a) => ({ host: 'a', opponent: 'b', hostBoard: board(m1a), guestBoard: board({ 1: other }), duel: { startedAt: 1, turn: 3, turnPlayer: 'a', log: [], ...duel } });

test('a monster that battled loses its counters at the end of the Battle Phase (Mythical Beast Cerberus)', () => {
  let prev = room({ phase: 'battle' }, { 1: cerberus });
  let next = room({ phase: 'battle', pendingAttack: { by: 'a', status: 'declared', attackerIndex: 1, attackerId: 11, targetIndex: 1, targetId: 22 }, attacks: [1] }, { 1: cerberus });
  const declared = applyRoomRules(prev, next, { trusted: true });
  assert.deepEqual(declared.duel.battled, { turn: 3, ids: [11, 22] });
  const after = { ...declared, duel: { ...declared.duel, pendingAttack: null, phase: 'main2' } };
  const ended = applyRoomRules(declared, after, { trusted: true });
  assert.equal(ended.hostBoard.m1[1].counters, 0);
  assert.match(ended.duel.log.at(-1).text, /counters were removed/);
});

test("a monster that didn't battle keeps its counters", () => {
  const prev = room({ phase: 'battle' }, { 1: cerberus });
  const next = room({ phase: 'main2' }, { 1: cerberus });
  assert.equal(applyRoomRules(prev, next, { trusted: true }).hostBoard.m1[1].counters, 3);
});

test("a phone can't write duel.battled", () => {
  const prev = room({ phase: 'battle' }, { 1: cerberus });
  const next = room({ phase: 'battle', battled: { turn: 3, ids: [11] } }, { 1: cerberus });
  assert.equal(applyRoomRules(prev, next, { writer: 'a' }).duel.battled, undefined);
});

test("Magical Citadel of Endymion takes the counters of a card destroyed with them", async () => {
  const { applyCounterRule } = await import('../shared/counters.js');
  const citadel = { id: 33, name: 'Magical Citadel of Endymion', type: 'Spell Card', race: 'Field', exists: true, counters: 1, user: 'a',
    desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell resolves. If a card with a Spell Counter(s) is destroyed, place its Spell Counters on this card.' };
  const prev = room({ phase: 'main1' }, { 1: cerberus });
  prev.hostBoard.st[6] = citadel;
  const next = structuredClone(prev);
  next.hostBoard.m1[1] = empty();
  next.hostBoard.graveyard = [{ ...cerberus, exists: false }];
  const out = applyCounterRule(prev, next);
  assert.equal(out.hostBoard.st[6].counters, 4);
  assert.match(out.duel.log.at(-1).text, /took the 3 Spell Counters of Mythical Beast Cerberus/);
});
