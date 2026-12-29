import test from 'node:test';
import assert from 'node:assert/strict';
import { sameCopy, copyIndex, stampRoom, carryUids, copiesIn } from '../shared/copies.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applyRoomRules } from '../src/rules.js';

const tomato = (o = {}) => ({ id: 83011278, name: 'Mystic Tomato', type: 'Effect Monster', level: 4, atk: 1400, def: 1100, desc: '', exists: true, user: 'yugi', ...o });
const empty = () => ({ card: { exists: false } });
const board = (o = {}) => ({ m1: Array.from({ length: 6 }, empty), st: Array.from({ length: 7 }, empty), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...o });
const at = (n, cards) => Array.from({ length: n }, (_, i) => cards[i] || empty());
const room = (o = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board(), linkZones: [], duel: { startedAt: 1, turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [] }, ...o });

test('dealing gives every copy its own uid and leaves the passcode alone', () => {
  const saved = { mainDeck: [{ ...tomato(), quantity: 3 }, ...Array.from({ length: 13 }, (_, i) => ({ id: 1000 + i, name: `Card ${i}`, type: 'Normal Monster', desc: '', quantity: 3 }))], extraDeck: [] };
  const { stored, room: after } = applyDeckRequest({ room: room(), stored: null, username: 'yugi', request: { op: 'start', deck: 'Mine' }, loadDeck: () => saved, rules: () => [] });
  const cards = copiesIn(after, [stored]);
  assert.equal(cards.length, 42);
  assert.equal(new Set(cards.map((c) => c.uid)).size, 42);
  assert.ok(cards.every((c) => /^[a-z2-9]{10}$/.test(c.uid)));
  assert.equal(cards.filter((c) => c.id === 83011278).length, 3);
  assert.ok(!JSON.stringify(saved).includes('uid'), 'the saved deck is not touched');
});

test('taking a card takes the copy asked for, or any copy for an app that names none', () => {
  const list = [tomato({ uid: 'aaa' }), tomato({ uid: 'bbb' })];
  assert.equal(copyIndex(list, { id: 83011278, uid: 'bbb' }), 1);
  assert.equal(copyIndex(list, { id: 83011278 }), 0);
  assert.equal(copyIndex(list, { id: 83011278, uid: 'gone' }), -1);
  assert.equal(copyIndex([tomato()], { id: 83011278, uid: 'bbb' }), 0, 'a Deck dealt before cards had uids');
  assert.equal(sameCopy(list[0], list[1]), false);
  assert.equal(sameCopy(list[0], tomato()), true);
});

test('a card written without its uid gets it back, and never one that is still in use', () => {
  const before = room({ hostBoard: board({ m1: at(6, { 1: tomato({ uid: 'aaa' }), 2: tomato({ uid: 'bbb' }) }) }) });
  const moved = room({ hostBoard: board({ m1: at(6, { 2: tomato() }), graveyard: [tomato({ exists: false })] }) });
  const after = carryUids(before, moved);
  assert.equal(after.hostBoard.m1[2].uid, 'bbb');
  assert.equal(after.hostBoard.graveyard[0].uid, 'aaa');
  const third = stampRoom(carryUids(before, room({ hostBoard: board({ m1: before.hostBoard.m1, hand: [tomato()] }) })));
  assert.equal(new Set(copiesIn(third).map((c) => c.uid)).size, 3);
});

test('a copy sent to the graveyard is noticed when another copy is there already', () => {
  const old = tomato({ uid: 'old', exists: false });
  const before = room({ hostBoard: board({ m1: at(6, { 1: tomato({ uid: 'new' }) }), graveyard: [old] }) });
  const after = applyRoomRules(before, { ...before, hostBoard: board({ graveyard: [old, tomato({ uid: 'new', exists: false })] }) }, { writer: 'yugi' });
  const [first, second] = after.hostBoard.graveyard;
  assert.equal(first.left, undefined);
  assert.ok(second.left, 'stamped as having left the field');
});
