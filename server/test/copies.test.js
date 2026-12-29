import test from 'node:test';
import assert from 'node:assert/strict';
import { sameCopy, copyIndex, stampRoom, carryUids, copiesIn } from '../shared/copies.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applyRoomRules } from '../src/rules.js';
import { findTriggers } from '../shared/triggers.js';
import { usedAlready, useEntry, parseActions, applyStep } from '../shared/card-actions.js';
import { responseUsed, responseUse } from '../shared/summon-responses.js';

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

const TOMATO_TEXT = 'When this card is destroyed by battle and sent to the Graveyard: You can Special Summon 1 DARK monster with 1500 or less ATK from your Deck, in face-up Attack Position.';
const attackOn = (index, o = {}) => ({ by: 'kaiba', status: 'declared', at: 5, attackerIndex: 1, attackerId: 7, attackerName: 'Skull', targetIndex: index, targetId: 83011278, targetName: 'Mystic Tomato', ...o });
const skull = (o = {}) => ({ id: 7, name: 'Skull', type: 'Normal Monster', atk: 2500, def: 1200, level: 6, desc: '', exists: true, user: 'kaiba', ...o });

test('battle: the attacked copy is the one marked, and the other copy did not battle', () => {
  const two = [tomato({ uid: 'one', desc: TOMATO_TEXT }), tomato({ uid: 'two', desc: TOMATO_TEXT })];
  const duel = { startedAt: 1, turn: 4, turnPlayer: 'kaiba', phase: 'battle', log: [] };
  const start = room({ duel, hostBoard: board({ m1: at(6, { 1: two[0], 2: two[1] }) }), guestBoard: board({ m1: at(6, { 1: skull({ uid: 'sk' }) }) }) });
  const declared = applyRoomRules(start, { ...start, duel: { ...duel, pendingAttack: attackOn(2) } }, { writer: 'kaiba' });
  assert.equal(declared.duel.pendingAttack.targetUid, 'two');
  assert.equal(declared.duel.pendingAttack.attackerUid, 'sk');
  assert.deepEqual(declared.duel.battled.uids, ['sk', 'two']);
  // The other copy is Tributed or sent by an effect in the same update: only the attacked one fell in battle.
  const { pendingAttack, ...after } = declared.duel;
  const done = applyRoomRules(declared, { ...declared, duel: after, hostBoard: board({ graveyard: [{ ...two[0], exists: false }, { ...two[1], exists: false }] }) }, { writer: 'kaiba' });
  const offered = findTriggers(declared, done, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Mystic Tomato');
  assert.deepEqual(offered.map((t) => t.card.uid), ['two']);
  assert.deepEqual(done.duel.battled.killUids, ['sk']);
});

test('battle: an attack moved to another copy marks that copy; a copy already destroyed stays the one attacked', () => {
  const duel = { startedAt: 1, turn: 4, turnPlayer: 'kaiba', phase: 'battle', log: [] };
  const start = room({ duel: { ...duel, pendingAttack: attackOn(1, { targetUid: 'one', attackerUid: 'sk' }) }, hostBoard: board({ m1: at(6, { 1: tomato({ uid: 'one' }), 2: tomato({ uid: 'two' }) }) }), guestBoard: board({ m1: at(6, { 1: skull({ uid: 'sk' }) }) }) });
  const moved = applyRoomRules(start, { ...start, duel: { ...start.duel, pendingAttack: { ...start.duel.pendingAttack, targetIndex: 2 } } }, { writer: 'kaiba' });
  assert.equal(moved.duel.pendingAttack.targetUid, 'two');
  const gone = applyRoomRules(start, { ...start, hostBoard: board({ m1: at(6, { 2: tomato({ uid: 'two' }) }), graveyard: [tomato({ uid: 'one', exists: false })] }) }, { writer: 'yugi' });
  assert.equal(gone.duel.pendingAttack.targetUid, 'one');
});

test('equips: the Equip Card goes with its own monster, not with another copy', () => {
  const axe = { id: 40619825, name: 'Axe of Despair', type: 'Spell Card', race: 'Equip', desc: 'The equipped monster gains 1000 ATK.', exists: true, user: 'yugi', uid: 'axe', equippedTo: { board: 'hostBoard', index: 1, id: 83011278, uid: 'one' } };
  const start = room({ hostBoard: board({ m1: at(6, { 1: tomato({ uid: 'one' }), 2: tomato({ uid: 'two' }) }), st: at(7, { 1: axe }) }) });
  const stays = applyRoomRules(start, { ...start, hostBoard: { ...start.hostBoard, m1: at(6, { 1: tomato({ uid: 'one' }) }), graveyard: [tomato({ uid: 'two', exists: false })] } }, { writer: 'yugi' });
  assert.equal(stays.hostBoard.st[1].name, 'Axe of Despair');
  // The equipped copy goes and another takes its zone in the same update.
  const swapped = applyRoomRules(start, { ...start, hostBoard: { ...start.hostBoard, m1: at(6, { 1: tomato({ uid: 'two' }) }), graveyard: [tomato({ uid: 'one', exists: false })] } }, { writer: 'yugi' });
  assert.ok(swapped.hostBoard.graveyard.some((c) => c.name === 'Axe of Despair'));
});

test('"once per turn" follows the copy that used it, wherever it moves; by name it counts them all', () => {
  const card = tomato({ id: 90, name: 'Tester', desc: 'Once per turn: You can draw 1 card.', uid: 'one' });
  const effect = parseActions(card).effects[0];
  const used = useEntry({ turn: 3 }, 'yugi', card, effect, { zone: 'monsters', index: 1 });
  const duel = { turn: 3, used: [used] };
  assert.equal(usedAlready(duel, 'yugi', card, effect, { zone: 'monsters', index: 4 }), true, 'moved to another zone');
  assert.equal(usedAlready(duel, 'yugi', { ...card, uid: 'two' }, effect, { zone: 'monsters', index: 1 }), false, 'another copy, now in that zone');
  assert.equal(usedAlready(duel, 'yugi', { ...card, uid: undefined }, effect, { zone: 'monsters', index: 1 }), true, 'an app that sends no uid: by zone, as before');
  // Leaving the field makes it a new card; moving within it doesn't.
  const start = room({ hostBoard: board({ m1: at(6, { 1: card }) }), duel: { startedAt: 1, turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [], used: [used] } });
  const moved = applyRoomRules(start, { ...start, hostBoard: board({ m1: at(6, { 4: card }) }) }, { writer: 'yugi' });
  assert.equal((moved.duel.used || []).length, 1);
  const back = applyRoomRules(start, { ...start, hostBoard: board({ hand: [{ ...card, exists: false }] }) }, { writer: 'yugi' });
  assert.equal((back.duel.used || []).length, 0);
});

test('"once per turn" on a negating monster is for that copy, and never the other player\'s', () => {
  const entry = { oncePerTurn: true }, pending = { by: 'kaiba' };
  const duel = { turn: 3, used: [responseUse({ by: 'yugi', id: 90, uid: 'one' }, 3)] };
  assert.equal(responseUsed(duel, entry, { id: 90, uid: 'one' }, pending), true);
  assert.equal(responseUsed(duel, entry, { id: 90, uid: 'two' }, pending), false);
  assert.equal(responseUsed(duel, { ...entry, oncePerTurnByName: true }, { id: 90, uid: 'two' }, pending), true);
  assert.equal(responseUsed(duel, entry, { id: 90 }, { by: 'yugi' }), false, "kaiba's own, answering yugi");
});

test('a monster that left the field and came back is not the one a delayed effect was about', () => {
  const duel = { startedAt: 1, turn: 4, turnPlayer: 'yugi', phase: 'main1', log: [], later: [{ user: 'yugi', turn: 4, at: 'end', kind: 'destroy', ids: ['one'], source: 'Test' }] };
  const m = (o = {}) => tomato({ uid: 'one', ...o });
  const empty = room({ duel: { ...duel, later: undefined }, hostBoard: board({ hand: [m({ exists: false })] }) });
  const there = applyRoomRules(empty, { ...empty, duel, hostBoard: board({ m1: at(6, { 1: m() }) }) }, { writer: 'yugi' });
  const stay = there.hostBoard.m1[1].stay ?? there.hostBoard.m1[1].card.stay;
  assert.equal(typeof stay, 'number');
  const end = (r) => applyRoomRules(r, { ...r, duel: { ...r.duel, phase: 'end' } }, { writer: 'yugi' });
  assert.ok(end(there).hostBoard.graveyard.some((c) => c.uid === 'one'), 'still there: destroyed');
  // Moved to another zone, or taken by the other player: still the same stay.
  const moved = applyRoomRules(there, { ...there, hostBoard: board({ m1: at(6, { 3: m() }) }) }, { writer: 'yugi' });
  assert.ok(end(moved).hostBoard.graveyard.some((c) => c.uid === 'one'));
  const gone = applyRoomRules(there, { ...there, hostBoard: board({ hand: [m({ exists: false })] }) }, { writer: 'yugi' });
  const back = applyRoomRules(gone, { ...gone, hostBoard: board({ m1: at(6, { 1: m() }) }) }, { writer: 'yugi' });
  assert.equal(end(back).hostBoard.graveyard.length, 0, 'it came back: left alone');
});

test('Tributes and targets: the copy picked goes, and the other stays where it is', () => {
  const boards = () => ({ mine: board({ m1: at(6, { 1: tomato({ uid: 'one' }), 2: tomato({ uid: 'two' }) }) }), theirs: board({ m1: at(6, { 1: tomato({ uid: 'three', user: 'kaiba' }), 3: tomato({ uid: 'four', user: 'kaiba' }) }) }) });
  const on = (b) => b.m1.map((z) => (z.card ? z.card : z)).filter((c) => c.exists).map((c) => c.uid);
  const base = { me: 'yugi', opponent: 'kaiba', turn: 3 };
  const a = boards();
  const tribute = applyStep({ ...a, ...base, step: { do: 'move', cost: true, tribute: true, pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 }, to: 'graveyard' }, picks: [{ side: 'mine', zone: 'monsters', index: 2, card: tomato({ uid: 'two' }) }] });
  assert.deepEqual(on(tribute.mine), ['one']);
  assert.deepEqual(tribute.mine.graveyard.map((c) => c.uid), ['two']);
  const b = boards();
  const destroy = applyStep({ ...b, ...base, step: { do: 'move', destroy: true, pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1, target: true }, to: 'graveyard' }, picks: [{ side: 'theirs', zone: 'monsters', index: 3, card: tomato({ uid: 'four', user: 'kaiba' }) }] });
  assert.deepEqual(on(destroy.theirs), ['three']);
  assert.deepEqual(destroy.theirs.graveyard.map((c) => c.uid), ['four']);
  assert.deepEqual(on(destroy.mine), ['one', 'two']);
});

test("the effect of a copy sent to the graveyard is offered for that copy, with others on the field and in the graveyard", () => {
  const frog = (uid, o = {}) => tomato({ id: 90, name: 'Tribute Tester', desc: 'If this card is sent from the field to the Graveyard: You can draw 1 card.', uid, ...o });
  const start = room({ hostBoard: board({ m1: at(6, { 1: frog('one'), 2: frog('two') }), graveyard: [frog('old', { exists: false })] }) });
  const next = applyRoomRules(start, { ...start, hostBoard: board({ m1: at(6, { 1: frog('one') }), graveyard: [frog('old', { exists: false }), frog('two', { exists: false, tributedTurn: 3 })] }) }, { writer: 'yugi' });
  const found = findTriggers(start, next, { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual(found.map((t) => t.card.uid), ['two']);
});

test('Swap Frog that returned itself can use its effect again once it is back on the field', () => {
  const frog = tomato({ id: 9126351, name: 'Swap Frog', desc: 'Once per turn: You can return 1 monster you control to the hand.', uid: 'frog' });
  const effect = parseActions(frog).effects[0], self = { zone: 'monsters', index: 3 };
  const go = (a, b) => applyRoomRules(a, { ...a, ...b, duel: { ...a.duel, ...(b.duel || {}) } }, { writer: 'yugi' });
  const cardAt = (r, i) => r.hostBoard.m1[i].card || r.hostBoard.m1[i];
  const empty0 = room({ hostBoard: board({ hand: [{ ...frog, exists: false }] }) });
  const up = go(empty0, { hostBoard: board({ m1: at(6, { 3: frog }) }) }), first = cardAt(up, 3);
  const use = useEntry(up.duel, 'yugi', first, effect, self);
  // The order the app writes in: it leaves, then the use is recorded, then it is Summoned again.
  const left = go(up, { hostBoard: board({ hand: [{ ...frog, exists: false }] }) });
  const noted = go(left, { duel: { used: [use] } });
  assert.equal((noted.duel.used || []).length, 0);
  const back = go(noted, { hostBoard: board({ m1: at(6, { 3: frog }) }) });
  assert.equal(usedAlready(back.duel, 'yugi', cardAt(back, 3), effect, self), false);
  // Recorded only after it is back: that use was in its earlier stay.
  const late = go(go(left, { hostBoard: board({ m1: at(6, { 3: frog }) }) }), { duel: { used: [use] } });
  assert.equal(usedAlready(late.duel, 'yugi', cardAt(late, 3), effect, self), false);
  // Returning another monster: Swap Frog stayed, so no second use.
  const stayed = go(up, { duel: { used: [use] } });
  assert.equal(usedAlready(stayed.duel, 'yugi', cardAt(stayed, 3), effect, self), true);
  assert.equal(usedAlready(stayed.duel, 'yugi', cardAt(stayed, 3), effect, { zone: 'monsters', index: 4 }), true);
});
