import test from 'node:test';
import assert from 'node:assert/strict';
import { lockProblems } from '../shared/turn-locks.js';
import { parseActions, applyStep, levelOf } from '../shared/card-actions.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = (m1 = {}, st = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m1[i]) || empty()), st: [null, 1, 2, 3, 4, 5, 6].map((i) => (i && st[i]) || empty()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const room = (a, b, duel = {}) => ({ host: 'a', opponent: 'b', hostBoard: a, guestBoard: b, duel: { turn: 3, turnPlayer: 'a', phase: 'main1', log: [], ...duel } });
const mon = (name, extra = {}) => ({ id: Math.floor(Math.random() * 1e9), name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, exists: true, user: 'a', desc: '', ...extra });

test('Summon limits on the field: Barrier Statue, Zombie World, the Monarch Spells', () => {
  const statue = mon('Barrier Statue of the Torrent', { user: 'b', attribute: 'WATER', desc: 'Neither player can Special Summon monsters, except WATER monsters.' });
  const r = room(board(), board({ 1: statue }));
  assert.match(lockProblems(r, 'a', { kind: 'special', card: mon('Fire Guy', { attribute: 'FIRE' }) }).join(' '), /except WATER monsters/);
  assert.equal(lockProblems(r, 'a', { kind: 'special', card: mon('Water Guy', { attribute: 'WATER' }) }).length, 0);
  assert.equal(lockProblems(r, 'a', { kind: 'normal', card: mon('Fire Guy', { attribute: 'FIRE' }) }).length, 0);
  const zw = { id: 5, name: 'Zombie World', type: 'Spell Card', race: 'Field', exists: true, user: 'a', desc: 'All monsters on the field and in the GYs become Zombie monsters. Neither player can Tribute Summon monsters, except Zombie monsters.' };
  const z = room(board({}, { 6: zw }), board());
  assert.match(lockProblems(z, 'b', { kind: 'normal', card: mon('Big', { level: 6 }) }).join(' '), /Tribute Summon monsters, except Zombie/);
  assert.equal(lockProblems(z, 'b', { kind: 'normal', card: mon('Small') }).length, 0);
  const march = { id: 6, name: 'March of the Monarchs', type: 'Spell Card', race: 'Continuous', exists: true, user: 'a', desc: 'Tribute Summoned monsters you control cannot be destroyed by card effects. You cannot Special Summon monsters from the Extra Deck.' };
  const m = room(board({}, { 1: march }), board());
  const synchro = mon('Synchro', { type: 'Synchro Monster', frameType: 'synchro' });
  assert.match(lockProblems(m, 'a', { kind: 'special', card: synchro, from: 'extraDeck' }).join(' '), /from the Extra Deck/);
  assert.equal(lockProblems(m, 'a', { kind: 'special', card: synchro, from: 'graveyard' }).length, 0);
  assert.equal(lockProblems(m, 'b', { kind: 'special', card: synchro, from: 'extraDeck' }).length, 0);
});

test('Activation limits: Field Barrier, Mirage Dragon', () => {
  const barrier = { id: 7, name: 'Field Barrier', type: 'Spell Card', race: 'Continuous', exists: true, user: 'a', desc: 'Field Spell Cards on the field cannot be destroyed. Neither player can activate a new Field Spell Card.' };
  const field = { id: 8, name: 'Yami', type: 'Spell Card', race: 'Field', user: 'b', desc: '' };
  assert.match(lockProblems(room(board({}, { 1: barrier }), board()), 'b', { kind: 'activate', card: field, from: 'hand' }).join(' '), /new Field Spell/);
  const mirage = mon('Mirage Dragon', { desc: 'Your opponent cannot activate Trap Cards during the Battle Phase.' });
  const trap = { id: 9, name: 'Sakuretsu Armor', type: 'Trap Card', race: 'Normal', user: 'b', desc: '' };
  assert.equal(lockProblems(room(board({ 1: mirage }), board()), 'b', { kind: 'activate', card: trap }).length, 0);
  assert.match(lockProblems(room(board({ 1: mirage }), board(), { phase: 'battle' }), 'b', { kind: 'activate', card: trap }).join(' '), /Trap Cards during the Battle Phase/);
  assert.equal(lockProblems(room(board({ 1: mirage }), board(), { phase: 'battle' }), 'a', { kind: 'activate', card: trap }).length, 0);
});

test('Levels: "it becomes Level 3", Shine Knight', () => {
  const feedback = parseActions(mon('Feedback Warrior', { desc: 'When this card is Normal or Special Summoned: You can target 1 face-up monster you control; it becomes Level 3.' }));
  const step = feedback.effects[0].steps.find((s) => s.do === 'level');
  assert.equal(step.set, 3);
  const target = mon('Target', { level: 4 });
  const out = applyStep({ mine: board({ 2: target }), theirs: board(), step, picks: [{ side: 'mine', zone: 'monsters', index: 2 }], me: 'a', opponent: 'b', turn: 3 });
  assert.equal(levelOf(out.mine.m1[2]), 3);
  const shine = mon('Shine Knight', { level: 3, desc: 'This card is Level 4 while in face-up Defense Position.' });
  assert.equal(levelOf(shine), 3);
  assert.equal(levelOf({ ...shine, defensePosition: true }), 4);
});

test('Xyz detach bodies: direct attacks, ATK to 0, damage equal to the destroyed ATK', async () => {
  const { attacksDirectly } = await import('../shared/restrictions.js');
  const dyson = parseActions(mon('Number 9: Dyson Sphere', { type: 'XYZ Monster', desc: 'During your Main Phase 1: You can detach 1 Xyz Material from this card; this card can attack your opponent directly this turn.' }));
  const steps = dyson.effects[0].steps;
  assert.deepEqual(steps.map((s) => s.do), ['detach', 'attackDirect']);
  const me = mon('Dyson', { type: 'XYZ Monster' });
  const out = applyStep({ mine: board({ 1: me }), theirs: board(), step: steps[1], picks: [{ side: 'mine', zone: 'monsters', index: 1 }], me: 'a', opponent: 'b', turn: 5 });
  assert.equal(out.mine.m1[1].directTurn, 5);
  assert.equal(attacksDirectly(out.mine.m1[1], { own: out.mine, other: board(), turn: 5 }), true);
  assert.equal(attacksDirectly(out.mine.m1[1], { own: out.mine, other: board(), turn: 6 }), false);
  const c102 = parseActions(mon('C102', { type: 'XYZ Monster', desc: "Once per turn: You can detach 1 Xyz Material from this card, then target 1 face-up monster your opponent controls; change that target's ATK to 0, and if you do, negate its effects." }));
  assert.deepEqual(c102.left, []);
  const ray = parseActions(mon('Utopia Ray', { type: 'XYZ Monster', desc: "Once per turn: You can detach 1 Xyz Material from this card, then target 1 monster your opponent controls; destroy that monster, and if you do, inflict damage to your opponent equal to the destroyed monster's ATK on the field." }));
  assert.deepEqual(ray.left, []);
});

test('Skull Meister answers only a graveyard effect; Magic Drain answers a Spell', async () => {
  const { findActivationResponses } = await import('../shared/activation-responses.js');
  const skull = { id: 41, name: 'Skull Meister', type: 'Effect Monster', race: 'Zombie', user: 'b', desc: '' };
  const b = { ...board(), hand: [skull] };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main1' };
  const gy = { by: 'a', board: 'hostBoard', kind: 'monster', name: 'Dupe Frog', zone: 'graveyard', index: 0 };
  assert.equal(findActivationResponses({ board: b, duel, pending: gy }).length, 1);
  assert.equal(findActivationResponses({ board: b, duel, pending: { ...gy, zone: 'monsters' } }).length, 0);
  const drain = { id: 42, name: 'Magic Drain', type: 'Trap Card', race: 'Normal', exists: true, set: true, setTurn: 1, user: 'b', desc: '' };
  const d = board({}, { 2: drain });
  assert.equal(findActivationResponses({ board: d, duel, pending: { ...gy, kind: 'spell', zone: 'spelltraps' } }).length, 1);
  assert.equal(findActivationResponses({ board: d, duel, pending: { ...gy, kind: 'trap', zone: 'spelltraps' } }).length, 0);
});

test('Coin tosses and dice gate the rest of the effect', async () => {
  const { tossFor, describeStep } = await import('../shared/card-actions.js');
  const barrel = parseActions(mon('Barrel Dragon', { desc: 'Once per turn: You can target 1 monster your opponent controls; toss a coin 3 times and destroy it if at least 2 of the results are heads.' }));
  const coin = barrel.effects[0].steps.find((s) => s.do === 'coin');
  assert.deepEqual([coin.times, coin.atLeast], [3, 2]);
  const seq = (xs) => { let i = 0; return () => xs[i++]; };
  assert.equal(tossFor(coin, seq([0.1, 0.9, 0.2])).ok, true);
  assert.equal(tossFor(coin, seq([0.1, 0.9, 0.8])).ok, false);
  assert.match(describeStep({ ...coin, result: '1 of 3 heads' }), /1 of 3 heads/);
  const snipe = parseActions(mon('Snipe Hunter', { desc: 'You can discard 1 card, then target 1 card on the field; roll a six-sided die, and destroy that target unless you roll a 1 or 6.' }));
  const die = snipe.effects[0].steps.find((s) => s.do === 'die');
  assert.equal(tossFor(die, () => 0).ok, false);
  assert.equal(tossFor(die, () => 0.4).ok, true);
});

test('Cards that come back later: Revival Jam, Drill Warrior, Shooting Star Dragon', async () => {
  const { applyComeBackRule } = await import('../shared/revivals.js');
  const jamText = "When this card is destroyed by battle and sent to the Graveyard: You can pay 1000 Life Points; Special Summon it in face-up Defense Position during your next turn's Standby Phase.";
  const jam = mon('Revival Jam', { exists: false, desc: jamText });
  const step = parseActions(jam).effects[0].steps.find((s) => s.do === 'comeBack');
  const mine = { ...board(), graveyard: [jam] };
  const r = applyStep({ mine, theirs: board(), step, picks: [], me: 'a', opponent: 'b', turn: 4, self: { zone: 'graveyard', id: jam.id } });
  assert.deepEqual(r.mine.graveyard[0].comesBack, { when: 'standby', afterTurn: 4, owner: 'a', position: 'defense' });
  // The opponent's turn 4 still: nothing. Turn 5 is b's, turn 6 is a's Standby Phase.
  const at = (turn, turnPlayer, phase) => applyComeBackRule(null, room(r.mine, board(), { turn, turnPlayer, phase }));
  assert.equal(at(5, 'b', 'standby').hostBoard.graveyard.length, 1);
  assert.equal(at(6, 'a', 'draw').hostBoard.graveyard.length, 1);
  const back = at(6, 'a', 'standby');
  assert.equal(back.hostBoard.graveyard.length, 0);
  assert.equal(back.hostBoard.m1[1].name, 'Revival Jam');
  assert.equal(back.hostBoard.m1[1].defensePosition, true);
  assert.match(back.duel.log.at(-1).text, /came back/);
  const star = parseActions(mon('Shooting Star Dragon', { type: 'Synchro Monster', desc: 'Once per turn, when an opponent\'s monster declares an attack: You can target the attacking monster; banish this card, and if you do, negate that attack. During the next End Phase: Special Summon this card banished by this effect.' }));
  const banish = star.effects.flatMap((e) => e.steps).find((s) => s.to === 'banished');
  assert.deepEqual(banish.comesBack, { when: 'end' });
  const drill = parseActions(mon('Drill Warrior', { type: 'Synchro Monster', desc: 'Once per turn: You can discard 1 card, and if you do, banish this card. During your next Standby Phase: Special Summon this card banished by this effect, then add 1 monster from your Graveyard to your hand.' }));
  assert.deepEqual(drill.effects.flatMap((e) => e.steps).find((s) => s.to === 'banished').comesBack, { when: 'standby' });
});

test('"When/If this card" bodies: Great Tornado halves, Dark World bonuses split off', () => {
  const tornado = parseActions(mon('Elemental HERO Great Tornado', { type: 'Fusion Monster', desc: 'If this card is Fusion Summoned: Halve the ATK and DEF of all face-up monsters your opponent currently controls.' }));
  const step = tornado.effects[0].steps[0];
  assert.deepEqual([step.do, step.set], ['stats', { atk: 'half', def: 'half' }]);
  const broww = parseActions(mon('A Dark World monster with no handler', { type: 'Effect Monster', desc: "If this card is discarded to the Graveyard by a card effect: Draw 1 card, plus another card if this card was discarded from your hand to your Graveyard by an opponent's card effect." }));
  assert.equal(broww.effects[0].steps[0].do, 'draw');
  assert.equal(broww.left.length, 1);
});
