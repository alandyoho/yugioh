import test from 'node:test';
import assert from 'node:assert/strict';
import { boardNeedsOf, boardNeedsProblem, parseActions } from '../shared/card-actions.js';

const monster = (name, race = 'Fairy') => ({ id: name, name, type: 'Effect Monster', race });
const check = (head, mine) => boardNeedsProblem({ boardNeeds: boardNeedsOf(head) }, mine, {}, null);

test('"If you have exactly 4 Fairy monsters in your GY" counts the graveyard', () => {
  const head = 'If you have exactly 4 Fairy monsters in your GY';
  assert.match(check(head, { graveyard: ['a', 'b', 'c'].map((n) => monster(n)) }), /exactly 4 Fairy monsters in your graveyard to use this effect \(you have 3\)/);
  assert.equal(check(head, { graveyard: ['a', 'b', 'c', 'd'].map((n) => monster(n)) }), null);
  assert.match(check(head, { graveyard: ['a', 'b', 'c', 'd', 'e'].map((n) => monster(n)) }), /you have 5/);
  // Other Types don't count.
  assert.match(check(head, { graveyard: [...['a', 'b', 'c'].map((n) => monster(n)), monster('d', 'Dragon')] }), /you have 3/);
});

test('"N or more ... with different names", "no monsters", banished and LP conditions', () => {
  const laval = (n) => ({ id: n + Math.random(), name: n, type: 'Effect Monster', race: 'Pyro' });
  const head = 'If you have 3 or more "Laval" monsters with different names in your Graveyard';
  assert.match(check(head, { graveyard: [laval('Laval A'), laval('Laval A'), laval('Laval B')] }), /you have 2/);
  assert.equal(check(head, { graveyard: [laval('Laval A'), laval('Laval B'), laval('Laval C')] }), null);
  assert.match(check('If you have no monsters in your Graveyard', { graveyard: [monster('a')] }), /no monsters in your graveyard/);
  assert.equal(check('If you have no monsters in your Graveyard', { graveyard: [] }), null);
  const fish = 'If you have 3 or more banished Fish, Sea Serpent, or Aqua-Type monsters';
  assert.match(check(fish, { banishedZone: [monster('x', 'Fish')] }), /banished/);
  assert.equal(check(fish, { banishedZone: [monster('x', 'Fish'), monster('y', 'Aqua'), monster('z', 'Sea Serpent')] }), null);
  assert.match(check('If you have 2000 LP or less', { lifePoints: 2500 }), /2000 or less/);
  assert.equal(check('If you have 2000 LP or less', { lifePoints: 2000 }), null);
});

test('Archlord Kristya keeps its condition on its Summon from the hand', () => {
  const kristya = { name: 'Archlord Kristya', type: 'Effect Monster', race: 'Fairy', desc: 'If you have exactly 4 Fairy monsters in your GY, you can Special Summon this card (from your hand). If Summoned this way: Target 1 Fairy monster in your GY; add that target to your hand. Neither player can Special Summon monsters. If this face-up card would be sent from the field to the GY, place it on top of the Deck, instead.' };
  const p = parseActions(kristya);
  const own = p.effects.find((e) => (e.from || []).includes('hand'));
  assert.ok(own && own.boardNeeds, 'the Summon from the hand has its condition');
  assert.ok(!p.effects.some((e) => e.note), 'nothing kept back as a note');
});

import { attackCosts, attackCostProblem } from '../shared/lasting-rules.js';
test('a Toon pays its own 500 LP to declare an attack', () => {
  const toon = { name: 'Toon Mermaid', desc: 'Cannot attack the turn it is Summoned. You must pay 500 LP to declare an attack with this monster.' };
  const costs = attackCosts({ mine: { m1: [] }, theirs: { m1: [] }, attacker: toon });
  assert.deepEqual(costs, [{ lp: 500, source: 'Toon Mermaid' }]);
  assert.match(attackCostProblem(costs, { lifePoints: 400 }), /500 LP/);
  assert.deepEqual(attackCosts({ mine: { m1: [] }, theirs: { m1: [] }, attacker: { name: 'Plain', desc: 'A dragon.' } }), []);
});

import { lastingExtraNormal } from '../shared/lasting-rules.js';
test('Constellar Leonis gives one more Normal Summon, for a "Constellar" monster, while face-up', () => {
  const leonis = { name: 'Constellar Leonis', type: 'Effect Monster', exists: true, desc: 'During your Main Phase, you can Normal Summon 1 "Constellar" monster in addition to your Normal Summon/Set.' };
  const room = { hostBoard: { m1: [null, leonis], st: [] }, guestBoard: { m1: [], st: [] } };
  const pollux = { name: 'Constellar Pollux', type: 'Effect Monster' };
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux), true);
  assert.equal(lastingExtraNormal(room, 'hostBoard', { name: 'Other', type: 'Effect Monster' }), false);
  assert.equal(lastingExtraNormal(room, 'guestBoard', pollux), false, "not for the opponent");
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux, true), false, 'a Summon, not a Set');
  room.hostBoard.m1[1] = { ...leonis, set: true };
  assert.equal(lastingExtraNormal(room, 'hostBoard', pollux), false, 'only while face-up');
});
