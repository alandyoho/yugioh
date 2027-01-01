// "You can destroy 1 of those cards, instead" (shared/saving.js): the controller chooses.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { responseNotification } from '../src/push.js';
import { savingIn, choosingInstead, SAVING_MS } from '../shared/saving.js';
import { waitingFor } from '../shared/waiting.js';
import { applyStep } from '../shared/card-actions.js';

const LANCER = 'If this face-up card on the field would be destroyed, you can destroy 1 of those cards, instead. This card gains 1000 ATK while equipped with a monster(s) by this effect.';
const TOOL = 'If this card would be destroyed while equipped with an Equip Spell Card(s), you can send 1 of those cards to the Graveyard instead.';
const E = () => ({ card: { exists: false } });
const card = (name, more = {}) => ({ id: name, uid: `u-${name}`, name, type: 'Effect Monster', race: 'Aqua', atk: 1000, def: 1000, level: 4, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const board = (m = {}, s = {}) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m[i] || E()), st: [0, 1, 2, 3, 4, 5, 6].map((i) => s[i] || E()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 15 });
const to = (c, index) => ({ equippedTo: { board: 'hostBoard', index, id: c.id, uid: c.uid } });
const lancer = card('Sea Lancer', { desc: LANCER });
const frogs = { 1: card('Poison Draw Frog', { equipMonster: true, ...to(lancer, 2) }), 2: card('Dupe Frog', { equipMonster: true, ...to(lancer, 2) }) };
const room = (host, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: host, guestBoard: board(), duel: { startedAt: 1, turn: 4, turnPlayer: 'kaiba', phase: 'main1', result: null, log: [], ...duel } });
const names = (l) => l.map((z) => (z.card ? z.card : z)).filter((c) => c.exists !== false || c.destroyedTurn).map((c) => c.name);
// kaiba's card effect destroys the monsters in these zones.
const destroy = (r, ...zones) => {
  const picks = zones.map((i) => ({ key: `theirs:monsters:${i}`, side: 'theirs', zone: 'monsters', index: i, card: r.hostBoard.m1[i] }));
  const out = applyStep({ mine: r.guestBoard, theirs: r.hostBoard, step: { do: 'move', destroy: true, to: 'graveyard', pick: { from: ['monsters'], side: 'theirs', n: picks.length } }, picks, me: 'kaiba', opponent: 'yugi', turn: r.duel.turn, phase: 'main1' });
  return applyRoomRules(r, { ...r, guestBoard: out.mine, hostBoard: out.theirs }, { writer: 'kaiba' });
};
const answer = (r, uid, writer = 'yugi') => applyRoomRules(r, { ...r, duel: { ...r.duel, savingAnswer: { key: savingIn(r)[0].key, uid } } }, { writer });
const start = () => room(board({ 2: lancer }, frogs));

test('the monster stays until its controller has chosen, and the duel waits for them', () => {
  const r = destroy(start(), 2);
  const [s] = savingIn(r);
  assert.equal(s.chooser, 'yugi');
  assert.deepEqual(s.options.map((o) => o.card.name), ['Poison Draw Frog', 'Dupe Frog']);
  assert.deepEqual(r.hostBoard.graveyard, []);
  assert.deepEqual([waitingFor(r, 'yugi'), waitingFor(r, 'kaiba')], [true, false]);
  assert.ok(choosingInstead(r, 'yugi'));
  assert.equal(choosingInstead(r, 'yugi', Date.now() + SAVING_MS + 1), null, 'not for ever');
  assert.deepEqual([responseNotification(start(), r).to, responseNotification(r, r)], ['yugi', null]);
});

test('the card chosen goes; the others and the monster stay', () => {
  const r = answer(destroy(start(), 2), 'u-Dupe Frog');
  assert.deepEqual(names(r.hostBoard.m1), ['Sea Lancer']);
  assert.deepEqual(names(r.hostBoard.st), ['Poison Draw Frog']);
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['Dupe Frog']);
  assert.equal(r.hostBoard.graveyard[0].destroyedTurn, 4);
  assert.deepEqual([savingIn(r), r.duel.savingAnswer], [[], undefined]);
  assert.ok(r.duel.log.some((l) => l.text === 'Dupe Frog was destroyed instead of Sea Lancer.'));
});

test('or the monster itself goes, and the cards equipped to it with it', () => {
  const r = answer(destroy(start(), 2), null);
  assert.deepEqual([names(r.hostBoard.m1), names(r.hostBoard.st)], [[], []]);
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name).sort(), ['Dupe Frog', 'Poison Draw Frog', 'Sea Lancer']);
});

test('the other player can\'t answer for them', () => {
  const r = answer(destroy(start(), 2), null, 'kaiba');
  assert.equal(savingIn(r).length, 1);
  assert.equal(r.duel.savingAnswer, undefined);
});

test('no answer by the next turn: the first card goes', () => {
  const r = destroy(start(), 2);
  const next = applyRoomRules(r, { ...r, duel: { ...r.duel, turn: 5, turnPlayer: 'yugi', phase: 'draw' } }, { writer: 'kaiba' });
  assert.deepEqual(next.hostBoard.graveyard.map((c) => c.name), ['Poison Draw Frog']);
  assert.deepEqual(savingIn(next), []);
});

test('destroyed again before the choice: the first card goes for that one, and the choice is still open', () => {
  const r = destroy(destroy(start(), 2), 2);
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['Poison Draw Frog']);
  assert.deepEqual(savingIn(r)[0].options.map((o) => o.card.name), ['Dupe Frog']);
});

test('destroyed by battle too; letting an attacker go ends its attack', () => {
  const attack = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: 'Big', targetIndex: 2, targetId: lancer.id, targetUid: lancer.uid, at: 1 };
  const b = { ...start(), guestBoard: board({ 1: card('Big', { user: 'kaiba', atk: 3000 }) }) };
  const was = { ...b, duel: { ...b.duel, phase: 'battle', pendingAttack: attack } };
  const r = applyRoomRules(was, { ...was, hostBoard: { ...was.hostBoard, m1: board().m1, graveyard: [{ ...lancer, exists: false }] }, duel: { ...was.duel, pendingAttack: null } }, { writer: 'yugi' });
  assert.deepEqual([names(r.hostBoard.m1), r.hostBoard.graveyard.length, savingIn(r).length], [['Sea Lancer'], 0, 1]);
  const mine = { by: 'yugi', status: 'responding', attackerIndex: 2, attackerId: lancer.id, attackerUid: lancer.uid, targetIndex: null, targetId: null, at: 1 };
  const trap = destroy(room(board({ 2: lancer }, frogs), { phase: 'battle', turnPlayer: 'yugi', pendingAttack: mine }), 2);
  assert.ok(trap.duel.pendingAttack, 'the attack waits');
  assert.ok(answer(trap, 'u-Dupe Frog').duel.pendingAttack, 'and goes on');
  assert.equal(answer(trap, null).duel.pendingAttack, null);
});

test('Power Tool Dragon: one of its Equip Spells', () => {
  const tool = card('Power Tool Dragon', { desc: TOOL });
  const spell = (name) => card(name, { type: 'Spell Card', race: 'Equip', ...to(tool, 3) });
  const r = destroy(room(board({ 3: tool }, { 1: spell('Axe'), 4: spell('Shield') })), 3);
  assert.deepEqual(savingIn(r)[0].options.map((o) => o.card.name), ['Axe', 'Shield']);
  assert.deepEqual(answer(r, 'u-Shield').hostBoard.graveyard.map((c) => c.name), ['Shield']);
});
