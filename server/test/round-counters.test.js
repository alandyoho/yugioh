import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterWinAt, counterWinners, counterRules } from '../shared/counters.js';
import { countOf, parseActions } from '../shared/card-actions.js';

const venom = { id: 1, name: 'Vennominaga', type: 'Effect Monster', desc: 'When 3 Hyper-Venom Counters are on this card, you win the Duel.' };

test('counter wins: 3 Hyper-Venom Counters win the Duel', () => {
  assert.equal(counterWinAt(venom), 3);
  const room = (n) => ({ host: 'a', opponent: 'b', hostBoard: { m1: [{ ...venom, exists: true, counters: n }, null], st: [] }, guestBoard: { m1: [], st: [] } });
  assert.deepEqual(counterWinners(room(2)), []);
  assert.deepEqual(counterWinners(room(3)), ['a']);
});

test('"put 1 Spell Counter" each time either player activates a Spell', () => {
  const rules = counterRules({ id: 2, name: 'Flame Lord', desc: 'Each time you or your opponent activates 1 Spell Card, put 1 Spell Counter on this card.' });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].on, 'spell');
});

test('counters on this card count from where the card is', () => {
  assert.equal(countOf({ self: 'counters' }, { self: { zone: 'spelltraps', index: 0, card: { counters: 4 } } }), 4);
  assert.equal(countOf({ self: 'counters' }, { self: { counters: 2, desc: 'x' } }), 2);
});

test('remove counters to destroy: the cost, then the effect', () => {
  const p = parseActions({ id: 3, name: 'Flame Lord', type: 'Effect Monster', desc: 'Remove 3 Spell Counters from this card to destroy all monsters on the field except this card.' });
  const steps = p.effects[0].steps;
  assert.equal(steps[0].do, 'uncounter');
  assert.equal(steps[0].n, 3);
});
