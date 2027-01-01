import test from 'node:test';
import assert from 'node:assert/strict';
import { changedMeanwhile, sourceNow } from '../shared/left-while-choosing.js';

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
  assert.equal(changedMeanwhile({ before, now: detached, live: before }), null);
  assert.equal(name(changedMeanwhile({ before, now: detached, live: [board(), before[1]] })), 'Number 96: Dark Mist');
  assert.equal(name(changedMeanwhile({ before, now: detached, live: [board({ 2: { ...mist(3), set: true } }), before[1]] })), 'Number 96: Dark Mist');
});

test('a chosen card that left meanwhile is not moved from where it was', () => {
  const now = [before[0], board()]; // Nova Master destroyed
  assert.equal(changedMeanwhile({ before, now, live: before }), null);
  assert.equal(name(changedMeanwhile({ before, now, live: [before[0], board()] })), 'Elemental HERO Nova Master');
});

test('a card that changed zone or side is still there', () => {
  assert.equal(changedMeanwhile({ before, now: detached, live: [board({ 4: mist(3) }), before[1]] }), null);
  assert.equal(changedMeanwhile({ before, now: detached, live: [board({ 1: nova, 2: mist(3) }), board()] }), null);
});

// The same duel: while the player chose which Frog to banish for Ronintoadin, the opponent's Super
// Polymerization used Sea Lancer. The first save was the graveyard alone; the next put Sea Lancer back.
test('a monster used by Super Polymerization while Ronintoadin asks which Frog to banish', () => {
  const lancer = mon('Sea Lancer', 'lancer'), ronin = mon('Ronintoadin', 'ronin', { exists: false }), swap = mon('Swap Frog', 'swap', { exists: false });
  const was = [{ ...board({ 2: lancer }), graveyard: [swap, ronin], banishedZone: [] }, board()];
  const now = [{ ...was[0], graveyard: [ronin], banishedZone: [swap] }, was[1]];
  const live = [{ ...board(), graveyard: [swap, ronin, { ...lancer, exists: false }], banishedZone: [] }, board()];
  assert.equal(name(changedMeanwhile({ before: was, now, live })), 'Sea Lancer');
  assert.equal(changedMeanwhile({ before: was, now, live: was }), null);
  // A card that only arrived in the graveyard would be lost by the save too.
  assert.equal(name(changedMeanwhile({ before: was, now, live: [{ ...was[0], graveyard: [swap, ronin, mon('Frog', 'new')] }, board()] })), 'Frog');
  // Ronintoadin is still in the graveyard, so its player may choose again; Dark Mist, returned, may not.
  assert.equal(sourceNow({ side: 'mine', zone: 'graveyard', index: 0, card: ronin }, live).index, 1);
  assert.equal(sourceNow({ side: 'mine', zone: 'monsters', index: 2, card: mist(3) }, live), null);
  assert.equal(sourceNow({ side: 'mine', zone: 'monsters', index: 2, card: mist(3) }, [board({ 2: { ...mist(3), set: true } }), board()]), null);
});
