import test from 'node:test';
import assert from 'node:assert/strict';
import { leftMeanwhile } from '../shared/left-while-choosing.js';

const mon = (name, uid, extra = {}) => ({ id: 1, uid, name, type: 'Effect Monster', exists: true, set: false, ...extra });
const row = (cards = {}) => [0, 1, 2, 3, 4, 5].map((i) => cards[i] || { card: { exists: false } });
const board = (m = {}, st = {}) => ({ m1: row(m), st: row(st), graveyard: [] });
const mist = (n) => mon('Number 96: Dark Mist', 'mist', { xyzMaterials: ['a', 'b', 'c'].slice(0, n).map((uid) => mon('Frog', uid)) });
const nova = mon('Elemental HERO Nova Master', 'nova');

const before = [board({ 2: mist(3) }), board({ 3: nova })];
const detached = [board({ 2: mist(2) }), before[1]];
const name = (c) => c && c.name;

// A player's report: Dark Mist attacked, and while its player chose which material to detach, the
// opponent's Compulsory Evacuation Device returned it. Saving the detach put it back on the field.
test('a monster returned while its effect was asking a question is not put back', () => {
  assert.equal(leftMeanwhile({ before, now: detached, live: before }), null);
  assert.equal(name(leftMeanwhile({ before, now: detached, live: [board(), before[1]] })), 'Number 96: Dark Mist');
  assert.equal(name(leftMeanwhile({ before, now: detached, live: [board({ 2: { ...mist(3), set: true } }), before[1]] })), 'Number 96: Dark Mist');
});

test('a chosen card that left meanwhile is not moved from where it was', () => {
  const now = [before[0], board()]; // Nova Master destroyed
  assert.equal(leftMeanwhile({ before, now, live: before }), null);
  assert.equal(name(leftMeanwhile({ before, now, live: [before[0], board()] })), 'Elemental HERO Nova Master');
});

test('a card that changed zone or side is still there, and a row the effect leaves alone does not matter', () => {
  assert.equal(leftMeanwhile({ before, now: detached, live: [board({ 4: mist(3) }), before[1]] }), null);
  assert.equal(leftMeanwhile({ before, now: detached, live: [board({ 1: nova, 2: mist(3) }), board()] }), null);
  assert.equal(leftMeanwhile({ before, now: detached, live: [before[0], board()] }), null);
});
