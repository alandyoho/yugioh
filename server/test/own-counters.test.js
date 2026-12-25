import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCounterRule, ownCounterRules } from '../shared/counters.js';

const STONE = { name: 'Pitch-Black Power Stone', type: 'Trap Card', race: 'Continuous', desc: 'Activate this card by placing 3 Spell Counters on it. Once per turn, during your turn: You can target 1 other face-up card on the field that you can place a Spell Counter on; remove 1 Spell Counter from this card, and if you do, place 1 Spell Counter on that target. When the last Spell Counter(s) is removed from this card, destroy it.' };
const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (st2) => { const r = { host: 'yugi', opponent: 'kaiba-bot', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 3, log: [] } }; r.hostBoard.st[2] = st2; return r; };
const stone = (extra) => ({ ...STONE, id: 7, user: 'yugi', exists: true, set: false, ...extra });

test('Pitch-Black Power Stone reads both rules', () => {
  assert.deepEqual(ownCounterRules(STONE), { onActivate: 3, kind: 'Spell', destroyWhenEmpty: true });
});

test('activating it from being Set places 3 Spell Counters', () => {
  const out = applyCounterRule(room(stone({ set: true })), room(stone()));
  assert.equal(out.hostBoard.st[2].counters, 3);
  assert.match(out.duel.log.at(-1).text, /got 3 Spell Counters/);
});

test('activating it from the hand places 3 Spell Counters', () => {
  const before = room(blank()); before.hostBoard.hand = [{ ...STONE, id: 7 }];
  const out = applyCounterRule(before, room(stone()));
  assert.equal(out.hostBoard.st[2].counters, 3);
});

test('moving counters off it leaves it; removing the last one destroys it', () => {
  const two = applyCounterRule(room(stone({ counters: 3 })), room(stone({ counters: 2 })));
  assert.equal(two.hostBoard.st[2].counters, 2);
  const gone = applyCounterRule(room(stone({ counters: 1 })), room(stone({ counters: 0 })));
  assert.equal(gone.hostBoard.st[2].card.exists, false);
  assert.deepEqual(gone.hostBoard.graveyard.map((c) => c.name), ['Pitch-Black Power Stone']);
  assert.match(gone.duel.log.at(-1).text, /no counters left and was destroyed/);
});

test('a card that already has its counters, or stays Set, is left alone', () => {
  assert.equal(applyCounterRule(room(stone({ counters: 3 })), room(stone({ counters: 3 }))).hostBoard.st[2].counters, 3);
  assert.equal(applyCounterRule(room(blank()), room(stone({ set: true }))).hostBoard.st[2].counters, undefined);
});

const TOWER = { name: 'Tower of Babel', type: 'Spell Card', race: 'Field', desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card when that Spell Card resolves. If the 4th Spell Counter is placed on this card: Destroy this card, and if you do, the player who activated the Spell Card at that time takes 3000 damage.' };
const CITADEL = { name: 'Magical Citadel of Endymion', type: 'Spell Card', race: 'Field', desc: 'Each time a Spell Card is activated, place 1 Spell Counter on this card.' };

test('Tower of Babel: its 4th counter destroys it, and whoever activated that Spell takes 3000', () => {
  const tower = (n) => ({ ...TOWER, id: 9, user: 'yugi', exists: true, set: false, counters: n });
  const before = room(blank()); before.hostBoard.st[0] = tower(3); before.hostBoard.hand = [{ ...CITADEL, id: 10 }];
  const after = room({ ...CITADEL, id: 10, user: 'yugi', exists: true, set: false }); after.hostBoard.st[0] = tower(3);
  const out = applyCounterRule(before, after);
  assert.equal(out.hostBoard.st[0].card.exists, false);
  assert.ok(out.hostBoard.graveyard.some((c) => c.name === 'Tower of Babel'));
  assert.equal(out.hostBoard.lifePoints, 5000);
  assert.equal(out.guestBoard.lifePoints, 8000);
  assert.match(out.duel.log.map((l) => l.text).join(' | '), /got its 4th counter and was destroyed.*yugi activated the Spell Card that placed it and takes 3000 damage \(5000 LP\)/);
});

test('Tower of Babel: the opponent activating the 4th Spell takes the damage; a 3rd counter does nothing more', () => {
  const tower = (n) => ({ ...TOWER, id: 9, user: 'yugi', exists: true, set: false, counters: n });
  const before = room(blank()); before.hostBoard.st[0] = tower(3); before.guestBoard.hand = [{ ...CITADEL, id: 11 }];
  const after = room(blank()); after.hostBoard.st[0] = tower(3); after.guestBoard.st[1] = { ...CITADEL, id: 11, user: 'kaiba-bot', exists: true, set: false };
  const out = applyCounterRule(before, after);
  assert.equal(out.guestBoard.lifePoints, 5000);
  assert.equal(out.hostBoard.lifePoints, 8000);
  const b2 = room(blank()); b2.hostBoard.st[0] = tower(2); b2.guestBoard.hand = [{ ...CITADEL, id: 11 }];
  const a2 = room(blank()); a2.hostBoard.st[0] = tower(2); a2.guestBoard.st[1] = { ...CITADEL, id: 11, user: 'kaiba-bot', exists: true, set: false };
  const o2 = applyCounterRule(b2, a2);
  assert.equal(o2.hostBoard.st[0].counters, 3);
  assert.equal(o2.guestBoard.lifePoints, 8000);
});
