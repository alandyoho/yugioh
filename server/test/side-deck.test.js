import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';
import { applyRematch, freshBoard } from '../src/rematch.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { deckCopy } from '../src/deckSharing.js';
import { deckProblems } from '../shared/banlist.js';
import { arrangeDeck, isExtraDeckCard, layoutOf, moveCopy } from '../shared/side-deck.js';

const card = (id, name, quantity = 3, type = 'Normal Monster') => ({ id, name, quantity, type, desc: '' });
const saved = () => ({
  mainDeck: Array.from({ length: 14 }, (_, i) => card(100 + i, `Filler ${i}`)),
  extraDeck: [card(9, 'Utopia', 1, 'XYZ Monster')],
  sideDeck: [card(1, 'Kuriboh', 2), card(100, 'Filler 0', 1), card(8, 'Gaia Dragon', 1, 'XYZ Monster')].map((c) => (c.id === 100 ? card(2, 'Battle Ox', 1) : c)),
  token: 'x',
});
const names = (list) => list.flatMap((c) => Array.from({ length: c.quantity || 1 }, () => c.name)).sort();
const swap = (deck, out, into) => {
  const layout = layoutOf(deck);
  const move = (id, from, to) => { layout[from][id] -= 1; if (!layout[from][id]) delete layout[from][id]; layout[to][id] = (layout[to][id] || 0) + 1; };
  move(out[0], out[1], 'sideDeck'); move(into[0], 'sideDeck', into[1]);
  return layout;
};

test('a fair swap keeps every card, the Side Deck size, and Extra Deck monsters in their place', () => {
  const deck = saved();
  const layout = swap(deck, [100, 'mainDeck'], [1, 'mainDeck']);
  const next = arrangeDeck(deck, layout);
  assert.equal(names(next.mainDeck).filter((n) => n === 'Filler 0').length, 2);
  assert.ok(names(next.mainDeck).includes('Kuriboh'));
  assert.ok(names(next.sideDeck).includes('Filler 0'));
  assert.equal(next.token, 'x');
  assert.deepEqual(arrangeDeck(deck, layoutOf(deck)).mainDeck, deck.mainDeck);
  assert.ok(arrangeDeck(deck, swap(deck, [9, 'extraDeck'], [8, 'extraDeck'])));
  // Not fair: a monster in the wrong Deck, a card too many, one missing, one that isn't theirs.
  assert.equal(arrangeDeck(deck, swap(deck, [100, 'mainDeck'], [8, 'mainDeck'])), null);
  const more = layoutOf(deck); more.mainDeck[1] = 1;
  assert.equal(arrangeDeck(deck, more)?.sideDeck.length ?? null, null);
  const fewer = layoutOf(deck); delete fewer.mainDeck[100];
  assert.equal(arrangeDeck(deck, fewer), null);
  const odd = layoutOf(deck); odd.mainDeck[777] = 1;
  assert.equal(arrangeDeck(deck, odd), null);
  const out = layoutOf(deck); out.mainDeck[1] = 2; delete out.sideDeck[1];
  assert.equal(arrangeDeck(deck, out), null, 'the Side Deck would shrink');
  for (const bad of [null, 'x', {}, { mainDeck: { 100: 0.5 } }]) assert.equal(arrangeDeck(deck, bad), null);
});

test('the deck rules count the Side Deck: 15 cards, and copies across all three', () => {
  assert.deepEqual(deckProblems(saved()), []);
  assert.deepEqual(deckProblems({ ...saved(), sideDeck: Array.from({ length: 6 }, (_, i) => card(200 + i, `Side ${i}`)) }), ['The Side Deck has 18 cards: it can have at most 15.']);
  assert.deepEqual(deckProblems({ ...saved(), sideDeck: [card(100, 'Filler 0', 1)] }), ['4 copies of Filler 0: a deck can have at most 3.']);
  assert.deepEqual(deckProblems({ ...saved(), sideDeck: undefined }), []);
});

test('which cards belong in the Extra Deck, and sharing a deck brings its Side Deck', () => {
  assert.ok(isExtraDeckCard({ frameType: 'xyz_pendulum' }) && isExtraDeckCard({ type: 'Synchro Tuner Monster' }) && !isExtraDeckCard({ type: 'Effect Monster' }));
  assert.equal(deckCopy(saved()).sideDeck.length, 3);
  assert.ok(!('sideDeck' in deckCopy({ mainDeck: [], extraDeck: [] })));
});

test('swapping between the duels of a Match changes the next Deck, and a new Match starts from the saved one', () => {
  const deck = saved();
  const ask = (room, stored, request) => applyDeckRequest({ room, stored, username: 'yugi', request, loadDeck: () => deck });
  const lose = (room, who = 'kaiba') => applyDuelRules(room, { ...room, duel: { ...room.duel, surrender: who } }, { now: 2 });
  const next = (room) => ['yugi', 'kaiba'].reduce((r, p) => applyRematch(r, p, { now: r.duel.startedAt + 10, random: () => 0.1 }).room, room);
  const all = (out) => [...out.stored.mainDeck, ...out.room.hostBoard.hand].map((c) => c.name);
  const start = { op: 'start', deck: 'A' };
  const open = { host: 'yugi', opponent: '', format: 'match', hostBoard: freshBoard(), guestBoard: freshBoard() };
  const joined = applyDuelRules(open, { ...open, opponent: 'kaiba' }, { now: 1, random: () => 0.1 });

  const one = ask(joined, null, start);
  assert.equal(one.result.side, 4);
  const layout = swap(deck, [100, 'mainDeck'], [1, 'mainDeck']);
  assert.throws(() => ask(one.room, one.stored, { op: 'swap', layout }), /between the duels/);

  const over = lose(one.room);
  assert.deepEqual(names(ask(over, one.stored, { op: 'side' }).result.sideDeck), names(deck.sideDeck));
  assert.throws(() => ask(over, one.stored, { op: 'swap', layout: { mainDeck: {} } }), /one for one/);
  const swapped = ask(over, one.stored, { op: 'swap', layout });
  assert.deepEqual(swapped.room, over, 'the room says nothing about it');
  assert.ok(names(swapped.result.mainDeck).includes('Kuriboh'));
  assert.ok(!swapped.stored.played, 'the duel just played is recorded as it was');
  assert.throws(() => ask({ ...over, rematch: ['yugi'] }, swapped.stored, { op: 'swap', layout }), /already said/);

  const two = ask(next(over), swapped.stored, start);
  assert.ok(all(two).includes('Kuriboh'));
  assert.equal(all(two).length, 42);
  assert.deepEqual(two.stored.played, layout);
  // It stays swapped for the third duel, unless changed again.
  const three = ask(next(lose(two.room, 'yugi')), two.stored, start);
  assert.ok(all(three).includes('Kuriboh'));
  // The Match is decided: no more swapping, and the next Match has the saved Deck.
  const decided = lose(three.room);
  assert.throws(() => ask(decided, three.stored, { op: 'side' }), /between the duels/);
  assert.ok(!all(ask(next(decided), three.stored, start)).includes('Kuriboh'));
});

test('moving one copy between the Main and Side Decks', () => {
  const deck = saved();
  const out = moveCopy(deck, 100, 'mainDeck', 'sideDeck');
  assert.equal(out.mainDeck[0].quantity, 2);
  assert.equal(out.sideDeck.at(-1).name, 'Filler 0');
  const again = moveCopy({ ...deck, ...out }, '100', 'mainDeck', 'sideDeck');
  assert.equal(again.sideDeck.at(-1).quantity, 2);
  const back = moveCopy(deck, 2, 'sideDeck', 'mainDeck');
  assert.ok(!back.sideDeck.some((c) => c.id === 2) && back.mainDeck.at(-1).quantity === 1);
  assert.equal(moveCopy(deck, 555, 'mainDeck', 'sideDeck'), null);
  assert.equal(moveCopy({ ...deck, sideDeck: Array.from({ length: 5 }, (_, i) => card(200 + i, `S${i}`)) }, 100, 'mainDeck', 'sideDeck'), null, 'full');
  assert.equal(moveCopy({ mainDeck: deck.mainDeck, extraDeck: [] }, 100, 'mainDeck', 'sideDeck').sideDeck.length, 1, 'a deck saved before Side Decks');
});
