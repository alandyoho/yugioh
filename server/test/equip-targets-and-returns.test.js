import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { canEquip } from '../shared/equip-targets.js';
import { equipTargets, runEffect } from '../scripts/bot-brain.js';
import { applyRoomRules } from '../src/rules.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => ({ ...library.find((c) => c.name === name), exists: true, ...more });
const gone = () => ({ exists: false });
const board = (m1 = {}, more = {}) => ({ m1: [0, 1, 2, 3, 4, 5].map((i) => m1[i] || gone()), st: Array.from({ length: 7 }, gone), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...more });

test('an Equip Spell goes only on the monsters its text allows', { skip }, () => {
  const ok = (equip, monster, where) => canEquip(card(equip), typeof monster === 'string' ? card(monster) : monster, where);
  assert.ok(ok('Magic Formula', 'Dark Magician'));
  assert.ok(!ok('Magic Formula', 'Summoned Skull'));
  assert.ok(ok('Cyclon Laser', 'Gradius'));
  assert.ok(!ok('Cyclon Laser', 'Dark Magician'));
  assert.ok(ok('Amulet of Ambition', 'Summoned Skull'));
  assert.ok(!ok('Amulet of Ambition', 'Jinzo'));
  assert.ok(ok('Bubble Blaster', 'Elemental HERO Bubbleman')); // written "Elemental Hero Bubbleman"
  assert.ok(!ok('Dragonic Attack', 'Dark Magician'));
  assert.ok(ok('Buster Rancher', 'Kuriboh'));
  assert.ok(!ok('Buster Rancher', 'Summoned Skull'));
  // Harpie Queen's name is "Harpie Lady" on the field.
  assert.ok(ok('Cyber Shield', 'Harpie Queen'));
  // Whose monster it is, and never a face-down one.
  assert.ok(ok('Ring of Magnetism', 'Kuriboh', { sameSide: true }));
  assert.ok(!ok('Ring of Magnetism', 'Kuriboh', { sameSide: false }));
  assert.ok(!ok('Snatch Steal', 'Kuriboh', { sameSide: true }));
  assert.ok(!ok('Axe of Despair', card('Kuriboh', { set: true })));
  assert.ok(ok('Axe of Despair', 'Kuriboh', { sameSide: false }));
  // DNA Surgery writes the new Type on the monster.
  assert.ok(ok('Legendary Sword', card('Kuriboh', { race: 'Warrior' })));
});

test('the practice bot equips only a correct monster', { skip }, () => {
  const mine = board({ 1: card('Summoned Skull'), 2: card('Dark Magician'), 3: card('Dark Magician Girl', { set: true }) });
  assert.deepEqual(equipTargets(card('Magic Formula'), { mine, theirs: board() }).map((t) => t.index), [2]);
});

const room = (host, guest, more = {}) => ({ host: 'ann', opponent: 'kaibabot', hostBoard: host, guestBoard: guest, duel: { turn: 3, turnPlayer: 'kaibabot', phase: 'main1', ...more } });
const returned = (previous, next) => (applyRoomRules(previous, next, { writer: 'kaibabot' }).hostBoard.returning || []).map((x) => [x.pile, x.card.name, x.top ? 'top' : x.bottom ? 'bottom' : 'shuffle']);

test('a card the practice bot puts on your Deck goes back into it', { skip }, async () => {
  const self = { card: card('Phoenix Wing Wind Blast', { user: 'kaibabot' }), side: 'mine', zone: 'spelltraps', index: 2 };
  const theirs = board({ 2: card('Summoned Skull', { user: 'ann', uid: 'a1' }) });
  const mine = board({}, { hand: [{ ...card('Kuriboh'), user: 'kaibabot', uid: 'k1' }] });
  const { parseActions } = await import('../shared/card-actions.js');
  const r = await runEffect({ card: self.card, effect: parseActions(self.card).effects[0], mine, theirs, self, me: 'kaibabot', opponent: 'ann', io: { take: async () => null, draw: async () => null, put: async () => assert.fail('not into its own Deck') }, decks: { mainDeck: [], extraDeck: [] }, turn: 3 });
  assert.equal(r.toTheirDeck.length, 1);
  const [ask] = r.toTheirDeck;
  assert.deepEqual([ask.from, ask.ids, ask.top], ['field', ['a1'], true]);
  const next = room(r.theirs, r.mine, { toTheirDeck: { board: 'hostBoard', ...ask, at: 9 } });
  assert.deepEqual(returned(room(theirs, mine), next), [['mainDeck', 'Summoned Skull', 'top']]);
});

test('cards from two piles go back in one write, each only once and only if it left', { skip }, () => {
  const [a, b, c] = ['Kuriboh', 'Jinzo', 'Summoned Skull'].map((name, i) => ({ ...card(name), user: 'ann', uid: `u${i}` }));
  const before = room(board({}, { hand: [a, b], graveyard: [c] }), board());
  const ask = { board: 'hostBoard', from: 'hand', ids: ['u0', 'u0', 'u1'], at: 4, also: [{ from: 'graveyard', ids: ['u2'], bottom: true }, { from: 'hand', ids: ['u0'] }] };
  const after = room(board({}, { hand: [b] }), board(), { toTheirDeck: ask });
  assert.deepEqual(returned(before, after), [['mainDeck', 'Kuriboh', 'shuffle'], ['mainDeck', 'Summoned Skull', 'bottom']]);
});

test('a whole hand can go back (Photon Leo)', { skip }, () => {
  const hand = Array.from({ length: 8 }, (_, i) => ({ ...card('Kuriboh'), user: 'ann', uid: `h${i}` }));
  assert.equal(returned(room(board({}, { hand }), board()), room(board(), board(), { toTheirDeck: { board: 'hostBoard', from: 'hand', ids: hand.map((c) => c.uid), at: 4 } })).length, 8);
});

test('Fiber Jar: the other player\'s hand, field and graveyard all go back', { skip }, async () => {
  const { backToTheirDeck, theirDeckField } = await import('../shared/their-deck.js');
  const [h, f, g] = ['Kuriboh', 'Jinzo', 'Summoned Skull'].map((name, i) => ({ ...card(name), user: 'ann', uid: `u${i}` }));
  const mineThere = { ...card('Dark Magician'), user: 'kaibabot', uid: 'own' };
  const picks = [['hand', h], ['monsters', f], ['graveyard', g], ['monsters', mineThere]].map(([zone, c]) => ({ side: 'theirs', zone, card: c }));
  const asked = backToTheirDeck(picks, {}, 'kaibabot');
  assert.deepEqual(asked, [{ from: 'hand', ids: ['u0'] }, { from: 'field', ids: ['u1'] }, { from: 'graveyard', ids: ['u2'] }]);
  const out = returned(room(board({ 1: f }, { hand: [h], graveyard: [g] }), board()), room(board(), board(), { toTheirDeck: theirDeckField('hostBoard', asked, 8) }));
  assert.deepEqual(out.map((x) => x[1]), ['Kuriboh', 'Jinzo', 'Summoned Skull']);
});
