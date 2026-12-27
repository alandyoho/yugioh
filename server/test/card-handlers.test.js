import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, turnNeedsProblem, candidates, applyStep } from '../shared/card-actions.js';
import { HANDLERS, handlerOf } from '../shared/card-handlers/index.js';
import { applyRestrictions, typeGuard } from '../shared/restrictions.js';

const blank = () => ({ card: { exists: false } });
const mk = (m = {}, extra = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...extra });

test('every handler reads with nothing left over', () => {
  for (const [name, h] of Object.entries(HANDLERS)) {
    const card = { id: `t-${name}`, name, type: h.type || 'Effect Monster', race: '', desc: h.keepText ? (h.sample || h.text || '') : 'x' };
    const p = parseActions(card);
    assert.ok(p.handler, `${name}: handler used`);
    assert.ok(p.effects.length > 0, `${name}: has effects`);
    assert.deepEqual(p.left, [], `${name}: nothing left`);
  }
});

test('a handler stands in for the card text, and only for that card name', () => {
  assert.ok(handlerOf({ name: 'Kachi Kochi Dragon' }));
  assert.equal(handlerOf({ name: 'Kachi Kochi Dragon', handled: true }), null);
  assert.equal(handlerOf({ name: 'Blue-Eyes White Dragon' }), null);
});

test('Kachi Kochi Dragon: after a battle kill, detach to attack once more', () => {
  const [e] = parseActions({ id: 1, name: 'Kachi Kochi Dragon', type: 'XYZ Monster', race: 'Dragon', desc: 'whatever' }).effects;
  assert.equal(e.trigger, 'battleKill');
  assert.deepEqual(e.steps.map((s) => s.do), ['detach', 'attackTwice']);
  assert.ok(e.steps[1].pick.self);
});

test('Queen Dragun Djinn keeps your other Dragons safe in battle, not itself', () => {
  const queen = { id: 7, name: 'Queen Dragun Djinn', exists: true, type: 'XYZ Monster', race: 'Dragon', atk: 2200, def: 1200,
    desc: '2 Level 4 monsters\nDragon-Type monsters you control cannot be destroyed by battle, except "Queen Dragun Djinn". Once per turn: ...' };
  const blue = { id: 8, name: 'Blue-Eyes White Dragon', exists: true, type: 'Normal Monster', race: 'Dragon', atk: 3000, def: 2500, defensePosition: true };
  const defender = mk({ 1: queen, 2: blue });
  assert.ok(typeGuard(blue, defender));
  assert.equal(typeGuard(queen, defender), null);
  const attacker = { id: 9, name: 'Big', exists: true, type: 'Normal Monster', race: 'Warrior', atk: 3500, def: 0 };
  const result = applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 0, damageToAttacker: 0 }, attacker, blue,
    { attackerBoard: mk({ 1: attacker }), defenderBoard: defender, turn: 3 });
  assert.equal(result.targetDestroyed, false);
  const negated = mk({ 1: { ...queen, negated: true }, 2: blue });
  assert.equal(typeGuard(blue, negated), null);
});

test("Silent Swordsman LV3: its effect can't be used the turn it arrived", () => {
  const p = parseActions({ id: 3, name: 'Silent Swordsman LV3', type: 'Effect Monster', race: 'Warrior',
    desc: "Negate your opponent's Spell effects that target this card. During your Standby Phase: You can send this face-up card to the Graveyard; Special Summon 1 \"Silent Swordsman LV5\" from your hand or Deck. You cannot activate this effect the turn this card is Summoned or flipped face-up." });
  const e = p.effects.find((x) => x.turnNeeds);
  assert.ok(e && e.turnNeeds.notArrivedTurn);
  assert.ok(turnNeedsProblem(e, { turn: 5 }, 'a', { summonedTurn: 5 }));
  assert.ok(turnNeedsProblem(e, { turn: 5 }, 'a', { flippedTurn: 5 }));
  assert.equal(turnNeedsProblem(e, { turn: 6 }, 'a', { summonedTurn: 5 }), null);
});

test('Alchemic Magician Sets a Spell from the Deck', () => {
  const [e] = parseActions({ id: 4, name: 'Alchemic Magician', type: 'XYZ Monster', race: 'Spellcaster', desc: 'x' }).effects;
  const set = e.steps[e.steps.length - 1];
  assert.deepEqual(set.pick.from, ['deck']);
  assert.equal(set.to, 'spelltraps');
  const mine = mk();
  const deck = [{ id: 'd1', name: 'Pot of Greed', type: 'Spell Card', race: 'Normal' }, { id: 'd2', name: 'Kuriboh', type: 'Effect Monster' }];
  const found = candidates({ mine, theirs: mk(), mainDeck: deck, step: set });
  assert.deepEqual(found.map((c) => c.card.name), ['Pot of Greed']);
});
