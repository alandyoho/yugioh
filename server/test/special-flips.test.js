import test from 'node:test';
import assert from 'node:assert/strict';
import { applySpecial } from '../src/special-effects.js';
import { parseActions, describeStep } from '../shared/card-actions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const mon = (name, level, atk, def, user, extra = {}) => ({ name, type: 'Effect Monster', level, atk, def, id: Math.floor(Math.random() * 1e7), user, ...extra });
const spell = (name, user) => ({ name, type: 'Spell Card', race: 'Normal', id: Math.floor(Math.random() * 1e7), user });
const trap = (name, user) => ({ name, type: 'Trap Card', race: 'Normal', id: Math.floor(Math.random() * 1e7), user });
const board = () => ({ m1: [0, 1, 2, 3, 4].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
function setUp(name, extra = {}) {
  const room = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann' } };
  const jar = mon(name, 3, 700, 600, 'ann', { id: 5 });
  room.hostBoard.m1[0] = { ...jar, exists: true };
  const mine = { mainDeck: extra.mine || [], extraDeck: [] };
  const theirs = { mainDeck: extra.theirs || [], extraDeck: [] };
  return { room, mine, theirs };
}

test('special FLIP cards read as one step', () => {
  const r = parseActions({ id: 33508719, name: 'Morphing Jar', type: 'Flip Effect Monster', desc: 'FLIP: Both players discard as many cards as possible from their hands, then each player draws 5 cards.' });
  assert.equal(r.effects.length, 1);
  assert.equal(r.effects[0].trigger, 'flip');
  assert.match(describeStep(r.effects[0].steps[0]), /discard their hands/);
});

test('Morphing Jar: both discard their hands and draw 5', () => {
  const deck = (u) => Array.from({ length: 8 }, (_, i) => mon(`${u}${i}`, 4, 1000, 1000, u));
  const { room, mine, theirs } = setUp('Morphing Jar', { mine: deck('a'), theirs: deck('b') });
  room.hostBoard.hand = [spell('Pot of Greed', 'ann')];
  room.guestBoard.hand = [trap('Mirror Force', 'bob'), trap('Trap Hole', 'bob')];
  applySpecial({ room, mine, theirs, username: 'ann', request: { name: 'Morphing Jar', id: 5 } });
  assert.deepEqual(room.hostBoard.hand.map((c) => c.name), ['a0', 'a1', 'a2', 'a3', 'a4']);
  assert.equal(room.guestBoard.hand.length, 5);
  assert.deepEqual(room.guestBoard.graveyard.map((c) => c.name), ['Mirror Force', 'Trap Hole']);
  assert.equal(mine.mainDeck.length, 3);
  assert.equal(room.duel.event.kind, 'special');
});

test('Cyber Jar: monsters destroyed, Level 4 or lower revealed monsters summoned, the rest to the hand', () => {
  const { room, mine, theirs } = setUp('Cyber Jar', {
    mine: [mon('Ox', 4, 1700, 1000, 'ann'), spell('Pot', 'ann'), mon('Dragon', 8, 3000, 2500, 'ann'), mon('Wall', 4, 0, 2000, 'ann'), trap('Hole', 'ann'), mon('Late', 4, 1, 1, 'ann')],
    theirs: [mon('Elf', 4, 1400, 1200, 'bob'), spell('Raigeki', 'bob')],
  });
  room.guestBoard.m1[2] = { ...mon('Jinzo', 6, 2400, 1500, 'bob'), exists: true };
  applySpecial({ room, mine, theirs, username: 'ann', request: { name: 'Cyber Jar', id: 5 } });
  const field = (b) => b.m1.map((s) => (s.card ? s.card : s)).filter((c) => c.exists);
  assert.deepEqual(field(room.hostBoard).map((c) => [c.name, !!c.set]), [['Ox', false], ['Wall', true]]);
  assert.deepEqual(room.hostBoard.hand.map((c) => c.name), ['Pot', 'Dragon', 'Hole']);
  assert.deepEqual(room.hostBoard.graveyard.map((c) => c.name), ['Cyber Jar']);
  assert.deepEqual(field(room.guestBoard).map((c) => c.name), ['Elf']);
  assert.deepEqual(room.guestBoard.graveyard.map((c) => c.name), ['Jinzo']);
  assert.deepEqual(mine.mainDeck.map((c) => c.name), ['Late']);
});

test('Magical Merchant, Dekoichi, A Cat of Ill Omen, Big Eye, Dice Jar', () => {
  let s = setUp('Magical Merchant', { mine: [mon('A', 4, 1, 1, 'ann'), mon('B', 4, 1, 1, 'ann'), trap('T', 'ann'), spell('S', 'ann')] });
  applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Magical Merchant' } });
  assert.deepEqual(s.room.hostBoard.hand.map((c) => c.name), ['T']);
  assert.deepEqual(s.room.hostBoard.graveyard.map((c) => c.name), ['A', 'B']);

  s = setUp('Dekoichi the Battlechanted Locomotive', { mine: [spell('1', 'ann'), spell('2', 'ann'), spell('3', 'ann')] });
  s.room.hostBoard.m1[3] = { ...mon('Bokoichi the Freightening Car', 1, 500, 500, 'ann'), exists: true };
  applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Dekoichi the Battlechanted Locomotive' } });
  assert.equal(s.room.hostBoard.hand.length, 2);

  const hole = trap('Trap Hole', 'ann');
  s = setUp('A Cat of Ill Omen', { mine: [spell('1', 'ann'), hole, spell('2', 'ann')] });
  applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'A Cat of Ill Omen', choice: hole.id, toHand: true } });
  assert.equal(s.mine.mainDeck[0].name, 'Trap Hole');
  assert.equal(s.room.hostBoard.hand.length, 0);

  const five = Array.from({ length: 6 }, (_, i) => spell(`c${i}`, 'ann'));
  s = setUp('Big Eye', { mine: [...five] });
  const peek = applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Big Eye' } });
  assert.deepEqual(peek.result.top.map((c) => c.name), ['c0', 'c1', 'c2', 'c3', 'c4']);
  applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Big Eye', order: [4, 3, 2, 1, 0].map((i) => five[i].id) } });
  assert.deepEqual(s.mine.mainDeck.map((c) => c.name), ['c4', 'c3', 'c2', 'c1', 'c0', 'c5']);
  assert.throws(() => applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Big Eye', order: [five[5].id] } }));

  s = setUp('Dice Jar');
  const rolls = [0.1, 0.1, 0.1, 0.95]; // 1 and 1 (again), then 1 and 6
  applySpecial({ room: s.room, mine: s.mine, theirs: s.theirs, username: 'ann', request: { name: 'Dice Jar' }, random: () => rolls.shift() });
  assert.equal(s.room.hostBoard.lifePoints, 2000);
  assert.equal(s.room.guestBoard.lifePoints, 8000);
});

test('Morphing Jar #2 shuffles monsters in and excavates as many back', () => {
  const { room, mine, theirs } = setUp('Morphing Jar #2', { mine: [spell('S', 'ann'), mon('Big', 7, 2500, 2000, 'ann')], theirs: [mon('Elf', 4, 1400, 1200, 'bob')] });
  room.guestBoard.m1[1] = { ...mon('Jinzo', 6, 2400, 1500, 'bob'), exists: true };
  applySpecial({ room, mine, theirs, username: 'ann', request: { name: 'Morphing Jar #2' }, random: () => 0.5 });
  const field = (b) => b.m1.map((s) => (s.card ? s.card : s)).filter((c) => c.exists);
  // Each shuffled 1 monster in and excavates until 1 monster comes out.
  assert.equal(field(room.hostBoard).length + room.hostBoard.graveyard.length >= 1, true);
  assert.ok(field(room.hostBoard).every((c) => c.set && Number(c.level) <= 4));
  assert.ok(field(room.guestBoard).every((c) => c.set && Number(c.level) <= 4));
  assert.equal(mine.mainDeck.length + field(room.hostBoard).length + room.hostBoard.graveyard.length, 3);
});

test('the card has to be face-up on your field', () => {
  const { room, mine, theirs } = setUp('Morphing Jar');
  assert.throws(() => applySpecial({ room, mine, theirs, username: 'bob', request: { name: 'Morphing Jar' } }), /isn't face-up on your field/);
});
