import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRematch, freshBoard } from '../src/rematch.js';
import { applyDeckRequest } from '../src/duelDecks.js';

const finished = () => ({
  host: 'yugi', opponent: 'kaiba', invited: '', lastSeen: 5,
  hostBoard: { ...freshBoard(), lifePoints: 1200, hand: [{ id: 1, name: 'Kuriboh' }], token: { key: 'ygo-1', file: 'token-ygo-1.jpg', small: 'token-ygo-1.jpg' } },
  guestBoard: { ...freshBoard(), lifePoints: 0, graveyard: [{ id: 2, name: 'Battle Ox' }] },
  duel: { startedAt: 100, turn: 7, turnPlayer: 'yugi', phase: 'battle', result: { winner: 'yugi', loser: 'kaiba', reason: "kaiba's Life Points reached 0" }, log: [] },
});

test('a rematch starts once both players ask, with fresh boards and a new coin toss', () => {
  const first = applyRematch(finished(), 'kaiba', { now: 200, random: () => 0.9 });
  assert.equal(first.started, false);
  assert.equal(first.waitingFor, 'yugi');
  assert.deepEqual(first.room.rematch, ['kaiba']);
  assert.deepEqual(applyRematch(first.room, 'kaiba').room.rematch, ['kaiba'], 'asking twice changes nothing');

  const second = applyRematch(first.room, 'yugi', { now: 200, random: () => 0.9 });
  assert.equal(second.started, true);
  const { room } = second;
  assert.equal(room.duel.startedAt, 200);
  assert.equal(room.duel.result, null);
  assert.equal(room.duel.turn, 1);
  assert.equal(room.duel.firstPlayer, 'kaiba', 'tails: the opponent goes first');
  assert.equal(room.duel.log[0].text, 'Rematch!');
  assert.deepEqual(room.rematch, []);
  for (const b of [room.hostBoard, room.guestBoard]) {
    assert.equal(b.lifePoints, 8000);
    assert.deepEqual([b.hand, b.graveyard, b.banishedZone], [[], [], []]);
    assert.ok(b.m1.every((z) => !z.card.exists) && b.st.every((z) => !z.card.exists));
  }
  assert.equal(room.host, 'yugi');
  assert.equal(room.opponent, 'kaiba');
});

test("only the duel's players, only once it's over", () => {
  assert.throws(() => applyRematch(finished(), 'joey'), /aren't in this duel/);
  const live = finished();
  live.duel.result = null;
  assert.throws(() => applyRematch(live, 'yugi'), /isn't over yet/);
  assert.throws(() => applyRematch(null, 'yugi'), /gone/);
});

test('after a rematch each player is dealt a new hand from their deck', () => {
  const deck = { mainDeck: [{ id: 3, name: 'Celtic Guardian', quantity: 3, desc: '' }, { id: 4, name: 'Battle Ox', quantity: 3, desc: '' }], extraDeck: [] };
  const stored = { startedAt: 100, deck: 'D', mainDeck: [], extraDeck: [] };
  const { room } = applyRematch(applyRematch(finished(), 'kaiba').room, 'yugi', { now: 200 });
  const out = applyDeckRequest({ room, stored, username: 'yugi', request: { op: 'start', deck: 'D' }, loadDeck: () => deck, rules: () => [] });
  assert.equal(out.room.hostBoard.hand.length, 5);
  assert.equal(out.stored.startedAt, 200);
  assert.equal(out.stored.mainDeck.length, 1);
});
