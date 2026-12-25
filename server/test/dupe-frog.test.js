import test from 'node:test';
import assert from 'node:assert/strict';
import { attackProblems } from '../shared/restrictions.js';

const DUPE = 'This card\'s name becomes "Des Frog" while it is on the field. Monsters your opponent controls cannot target monsters for attacks, except this one.';
const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = (cards) => [0, 1, 2, 3, 4, 5].map((i) => (cards[i] ? { card: cards[i] } : empty()));
const mon = (name, id, desc = '', extra = {}) => ({ id, name, desc, type: 'Effect Monster', race: 'Aqua', atk: 100, def: 2000, level: 2, exists: true, set: false, defensePosition: false, user: 'yugi', ...extra });
const attacker = { id: 9, name: 'Tiger Dragon', type: 'Effect Monster', atk: 2400, level: 6, exists: true, user: 'bot' };
const mine = { m1: row({ 1: attacker }), st: row({}) };
const tryAttack = (theirs, i) => attackProblems({ attacker, attackerIndex: 1, target: theirs.m1[i].card, mine, theirs, turn: 4 });

test('two Dupe Frogs: neither can be attacked, though copies share an id', () => {
  const theirs = { m1: row({ 3: mon('Dupe Frog', 46239604, DUPE), 4: mon('Dupe Frog', 46239604, DUPE), 2: mon('Swap Frog', 9126351) }), st: row({}) };
  assert.equal(tryAttack(theirs, 3).length, 1);
  assert.equal(tryAttack(theirs, 4).length, 1);
  assert.equal(tryAttack(theirs, 2).length, 1);
});

test('one Dupe Frog: only it can be attacked', () => {
  const theirs = { m1: row({ 3: mon('Dupe Frog', 46239604, DUPE), 2: mon('Swap Frog', 9126351) }), st: row({}) };
  assert.deepEqual(tryAttack(theirs, 3), []);
  assert.match(tryAttack(theirs, 2)[0], /Dupe Frog stops your monsters attacking any monster but itself/);
});
