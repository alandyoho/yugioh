import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';
import { applyStep } from '../shared/card-actions.js';

const row = (n) => Array.from({ length: n }, () => ({ exists: false }));
const board = () => ({ m1: row(6), st: row(7), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = () => {
  const r = { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() };
  const out = applyDuelRules(null, r, { now: 1, random: () => 0 });
  return { ...out, duel: { ...out.duel, turn: 3, phase: 'main1', turnPlayer: 'yugi', dealt: ['yugi', 'kaiba'] } };
};
const texts = (r) => r.duel.log.map((l) => l.text);
const elf = { id: 7, name: 'Mystical Elf', type: 'Normal Monster', level: 4, user: 'yugi' };
const search = (before, filter, cards = [elf]) => {
  const pick = { from: ['deck'], side: 'mine', filter, n: cards.length };
  const r = applyStep({ mine: before.hostBoard, theirs: before.guestBoard, step: { do: 'move', pick, to: 'hand' }, picks: cards.map((card, i) => ({ key: `k${i}`, card, side: 'mine', zone: 'taken' })), me: 'yugi', opponent: 'kaiba', turn: before.duel.turn });
  return applyDuelRules(before, { ...before, hostBoard: r.mine, guestBoard: r.theirs }, { now: 50 });
};

test('a card fetched by an effect that limits it is named and shown', () => {
  const after = search(room(), { kind: 'monster', levelMax: 4 });
  assert.equal(texts(after).at(-1), 'yugi added Mystical Elf from their Deck to their hand.');
  assert.deepEqual(after.duel.shown, [{ by: 'yugi', id: 7, name: 'Mystical Elf', at: 50 }]);
});

test('two at once are shown together, and a later write does not show them again', () => {
  const after = search(room(), { kind: 'monster' }, [elf, { ...elf, id: 8, name: 'Kuriboh' }]);
  assert.equal(after.duel.shown.length, 2);
  const later = applyDuelRules(after, { ...after, hostBoard: { ...after.hostBoard, lifePoints: 7000 } }, { now: 60 });
  assert.deepEqual(later.duel.shown, after.duel.shown);
  assert.equal(texts(later).filter((t) => /from their Deck/.test(t)).length, 1);
});

test('an unrestricted fetch and a draw stay hidden', () => {
  const any = search(room(), {});
  assert.equal(texts(any).at(-1), 'yugi added a card to their hand.');
  assert.equal(any.duel.shown, undefined);
  const before = room();
  const drew = applyDuelRules(before, { ...before, hostBoard: { ...before.hostBoard, hand: [elf] } }, { now: 50 });
  assert.equal(texts(drew).at(-1), 'yugi added a card to their hand.');
  assert.equal(drew.duel.shown, undefined);
});

test('a card banished face-down stays unknown when it comes to the hand', () => {
  const before = room();
  before.hostBoard.banishedZone = [{ ...elf, set: true }];
  const after = applyDuelRules(before, { ...before, hostBoard: { ...before.hostBoard, banishedZone: [], hand: [elf] } }, { now: 50 });
  assert.equal(texts(after).at(-1), 'yugi added a face-down banished card to their hand.');
});
