import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limitOf, statusOf, deckProblems } from '../shared/banlist.js';

const c = (name, quantity = 1) => ({ name, quantity });
const fill = (n) => Array.from({ length: n }, (_, i) => c(`Filler ${i}`, 1));

test('the April 2014 list: Forbidden, Limited and Semi-Limited cards', () => {
  assert.equal(limitOf('Pot of Greed'), 0);
  assert.equal(limitOf(c('Monster Reborn')), 0);
  assert.equal(limitOf('Morphing Jar #2'), 0);
  assert.equal(limitOf('Dark Hole'), 1);
  assert.equal(limitOf('Mirror Force'), 2);
  assert.equal(limitOf('Dark Magician'), 3);
  assert.deepEqual(['Sangan', 'Heavy Storm', 'Torrential Tribute', 'Ojama Trio', 'Kuriboh'].map(statusOf), ['Forbidden', 'Forbidden', 'Limited', 'Semi-Limited', null]);
});

test('deck sizes: 40 to 60 in the Main Deck, up to 15 in the Extra Deck', () => {
  assert.deepEqual(deckProblems({ mainDeck: fill(40), extraDeck: fill(15) }), []);
  assert.deepEqual(deckProblems({ mainDeck: fill(60) }), []);
  assert.deepEqual(deckProblems({ mainDeck: fill(39) }), ['The Main Deck has 39 cards: it needs at least 40.']);
  assert.deepEqual(deckProblems({ mainDeck: fill(61) }), ['The Main Deck has 61 cards: it can have at most 60.']);
  assert.deepEqual(deckProblems({ mainDeck: fill(40), extraDeck: Array.from({ length: 16 }, (_, i) => c(`X${i}`)) }), ['The Extra Deck has 16 cards: it can have at most 15.']);
  assert.deepEqual(deckProblems({}), ['The Main Deck has 0 cards: it needs at least 40.']);
});

test('copies count by name across both decks', () => {
  const main = [...fill(37), c('Dark Magician', 3)];
  assert.deepEqual(deckProblems({ mainDeck: main }), []);
  assert.deepEqual(deckProblems({ mainDeck: [...main, c('Dark Magician', 1)] }), ['4 copies of Dark Magician: a deck can have at most 3.']);
  assert.deepEqual(deckProblems({ mainDeck: [...main, c('Pot of Greed'), c('Dark Hole', 2), c('Mirror Force', 3)] }), [
    'Pot of Greed is Forbidden.',
    '2 copies of Dark Hole: Limited cards can have at most 1.',
    '3 copies of Mirror Force: Semi-Limited cards can have at most 2.',
  ]);
});
