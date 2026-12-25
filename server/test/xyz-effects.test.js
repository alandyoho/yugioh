import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { attacksAllowed } from '../shared/restrictions.js';

const GANTETSU = '2 Level 2 monsters\nIf this face-up card would be destroyed, you can detach 1 Xyz Material from this card instead. Face-up monsters you control gain 200 ATK and DEF for each Xyz Material attached to this card.';
const PHOENIX = '2 Level 2 monsters\nOnce per turn: You can detach 1 Xyz Material from this card to target 1 face-up WIND monster you control; this turn, it can attack twice during each Battle Phase.';
const empty = () => ({ card: { exists: false } });
const row = (cards) => [0, 1, 2, 3, 4, 5].map((i) => (cards[i] ? { card: cards[i] } : empty()));
const mon = (name, id, extra = {}) => ({ id, name, desc: '', type: 'Effect Monster', atk: 1000, def: 500, level: 2, exists: true, set: false, user: 'yugi', ...extra });

test('Gachi Gachi Gantetsu: monsters you control gain 200 ATK/DEF per material', () => {
  const gantetsu = mon('Gachi Gachi Gantetsu', 10002066, { type: 'XYZ Monster', desc: GANTETSU, atk: 500, def: 1800, xyzMaterials: [mon('Swap Frog', 1), mon('Swap Frog', 1)] });
  const room = { hostBoard: { m1: row({ 1: gantetsu, 2: mon('Dupe Frog', 46239604, { atk: 100, def: 2000 }) }), st: row({}) }, guestBoard: { m1: row({}), st: row({}) }, duel: { turn: 3 } };
  const frog = currentStats(room, 'hostBoard', 2);
  assert.equal(frog.atk, 500);
  assert.equal(frog.def, 2400);
  assert.equal(currentStats(room, 'hostBoard', 1).atk, 900);
});

test('Daigusto Phoenix: detach, and a WIND monster attacks twice this turn', () => {
  const p = parseActions({ id: 2766877, name: 'Daigusto Phoenix', type: 'XYZ Monster', desc: PHOENIX });
  assert.deepEqual(p.left, []);
  assert.equal(p.effects.length, 1);
  const [cost, twice] = p.effects[0].steps;
  assert.equal(cost.do, 'detach');
  assert.equal(twice.do, 'attackTwice');
  const wind = mon('Daigusto Phoenix', 2766877, { attribute: 'WIND', type: 'XYZ Monster' });
  const mine = { m1: row({ 1: wind }), st: row({}), hand: [], graveyard: [] };
  const out = applyStep({ mine, theirs: { m1: row({}), st: row({}), hand: [], graveyard: [] }, step: twice, picks: [{ side: 'mine', zone: 'monsters', index: 1 }], me: 'yugi', opponent: 'bot', turn: 5 });
  const card = out.mine.m1[1].card || out.mine.m1[1];
  assert.equal(attacksAllowed(card, { turn: 5 }), 2);
  assert.equal(attacksAllowed(card, { turn: 6 }), 1);
});

test('detach, then target; and negate "until the End Phase"', () => {
  const lancer = parseActions({ id: 25853045, name: 'Black Ray Lancer', type: 'XYZ Monster', desc: '2 Level 3 WATER monsters\nOnce per turn: You can detach 1 Xyz Material from this card to target 1 face-up monster on the field; negate that target\'s effects until the End Phase.' });
  assert.deepEqual(lancer.left, []);
  assert.deepEqual(lancer.effects[0].steps.map((s) => s.do), ['detach', 'negate']);
  const then = parseActions({ id: 1, name: 'Then Target Test', type: 'XYZ Monster', desc: '2 Level 4 monsters\nYou can detach 1 Xyz Material from this card, then target 1 face-up monster your opponent controls; negate its effects until the end of this turn.' });
  assert.deepEqual(then.left, []);
  assert.deepEqual(then.effects[0].steps.map((s) => s.do), ['detach', 'negate']);
});

test('a monster effect can target the monster itself; a Spell being used cannot', () => {
  const phoenix = mon('Daigusto Phoenix', 2766877, { attribute: 'WIND', type: 'XYZ Monster', desc: PHOENIX, xyzMaterials: [mon('Ronintoadin', 1)] });
  const mine = { m1: row({ 3: phoenix }), st: row({}), hand: [], graveyard: [] };
  const theirs = { m1: row({}), st: row({}), hand: [], graveyard: [] };
  const twice = parseActions(phoenix).effects[0].steps[1];
  const self = { side: 'mine', zone: 'monsters', index: 3, card: phoenix };
  assert.deepEqual(candidates({ mine, theirs, step: twice, self, source: phoenix }).map((o) => o.index), [3]);
  const mst = { id: 5318639, name: 'Mystical Space Typhoon', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 Spell/Trap on the field; destroy that target.', exists: true, user: 'yugi' };
  const withMst = { ...mine, st: row({ 2: mst }) };
  const destroy = parseActions(mst).effects[0].steps[0];
  assert.deepEqual(candidates({ mine: withMst, theirs, step: destroy, self: { side: 'mine', zone: 'spelltraps', index: 2, card: mst }, source: mst }), []);
});
