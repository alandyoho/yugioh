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
    assert.ok(h.elsewhere ? p.effects.length === 0 : p.effects.length > 0, `${name}: has effects`);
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

test('Maiden with Eyes of Blue: negates the attack, changes position, then may Summon Blue-Eyes', () => {
  const effects = parseActions({ id: 11, name: 'Maiden with Eyes of Blue', type: 'Tuner Monster', race: 'Spellcaster', desc: 'x' }).effects;
  const e = effects.find((x) => x.trigger === 'attackTargeted');
  assert.deepEqual(e.steps.map((s) => (s.do === 'move' ? s.to : s.do)), ['negateAttack', 'position', 'field']);
  assert.equal(e.steps[1].to, 'other');
  assert.ok(e.steps[1].pick.self);
});

test('Number 96: Dark Mist halves the monster in the battle, either way round', () => {
  const effects = parseActions({ id: 12, name: 'Number 96: Dark Mist', type: 'XYZ Monster', race: 'Fiend', desc: 'x' }).effects;
  assert.deepEqual(effects.map((e) => e.trigger).sort(), ['attackTargeted', 'attacks']);
  for (const e of effects) {
    const st = e.steps[1];
    assert.equal(st.do, 'stats');
    assert.ok(st.pick.battled);
    assert.ok(st.selfGainsLost);
  }
  const mine = mk({ 1: { id: 'dm', name: 'Number 96: Dark Mist', exists: true, type: 'XYZ Monster', atk: 100, def: 0 } });
  const theirs = mk({ 2: { id: 'bw', name: 'Blue-Eyes White Dragon', exists: true, type: 'Normal Monster', atk: 3000, def: 2500 } });
  const step = effects[0].steps[1];
  const self = { zone: 'monsters', index: 1, battled: { side: 'theirs', zone: 'monsters', index: 2, id: 'bw' } };
  const picks = candidates({ mine, theirs, step, self });
  assert.deepEqual(picks.map((p) => p.card.name), ['Blue-Eyes White Dragon']);
  const r = applyStep({ mine, theirs, step, picks, me: 'a', opponent: 'b', turn: 4, self });
  assert.ok(JSON.stringify(r.theirs.m1[2]) !== JSON.stringify(theirs.m1[2]), 'Blue-Eyes is halved');
  assert.ok(JSON.stringify(r.mine.m1[1]) !== JSON.stringify(mine.m1[1]), 'Dark Mist gains ATK');
});

test('De-Fusion returns a Fusion Monster and brings back the materials it remembers', async () => {
  const { runEffect } = await import('../scripts/bot-brain.js');
  const [effect] = parseActions({ id: 21, name: 'De-Fusion', type: 'Spell Card', race: 'Quick-Play',
    desc: 'Target 1 Fusion Monster on the field; return that target to the Extra Deck, then, if all the Fusion Materials that were used for its Fusion Summon are in your GY, you can Special Summon all of them.' }).effects;
  assert.deepEqual(effect.steps.map((s) => s.do), ['move', 'summonMaterials']);
  const fusion = { id: 'f1', name: 'Elemental HERO Flame Wingman', exists: true, type: 'Fusion Monster', frameType: 'fusion', atk: 2100, def: 1200,
    materialsUsed: [{ id: 'a1', name: 'Elemental HERO Avian' }, { id: 'b1', name: 'Elemental HERO Burstinatrix' }] };
  const gy = [{ id: 'a1', name: 'Elemental HERO Avian', type: 'Normal Monster', usedAsMaterial: 'fusion' }, { id: 'b1', name: 'Elemental HERO Burstinatrix', type: 'Normal Monster', usedAsMaterial: 'fusion' }];
  const mine = mk({ 1: fusion }, { graveyard: gy });
  const put = [];
  const io = { take: async () => null, draw: async () => null, put: async (pile, card) => { put.push([pile, card.name]); } };
  const r = await runEffect({ card: { name: 'De-Fusion' }, effect, mine, theirs: mk(), self: null, me: 'bot', opponent: 'you', io, turn: 3 });
  assert.ok(r, 'carried out');
  assert.deepEqual(put, [['extraDeck', 'Elemental HERO Flame Wingman']]);
  const onField = r.mine.m1.map((z) => (z && z.card ? z.card : z)).filter((c) => c && c.exists).map((c) => c.name).sort();
  assert.deepEqual(onField, ['Elemental HERO Avian', 'Elemental HERO Burstinatrix']);
  assert.equal(r.mine.graveyard.length, 0);
});

test('Fusion Recovery only finds monsters used as Fusion Material', () => {
  const p = parseActions({ id: 22, name: 'Fusion Recovery', type: 'Spell Card', race: 'Normal', desc: 'x' });
  const step = p.effects[0].steps[1];
  assert.equal(step.pick.filter.usedAsMaterial, 'fusion');
  const mine = mk({}, { graveyard: [{ id: 'm1', name: 'Kuriboh', type: 'Effect Monster' }, { id: 'm2', name: 'Elemental HERO Avian', type: 'Normal Monster', usedAsMaterial: 'fusion' }] });
  assert.deepEqual(candidates({ mine, theirs: mk(), step }).map((c) => c.card.name), ['Elemental HERO Avian']);
});

test('"If you control ..." conditions are checked when the effect is used', async () => {
  const { boardNeedsProblem } = await import('../shared/card-actions.js');
  const [e] = parseActions({ id: 31, name: 'Dark Magic Attack', type: 'Spell Card', race: 'Normal', desc: 'If you control "Dark Magician": Destroy all Spells and Traps your opponent controls.' }).effects;
  assert.ok(e.boardNeeds);
  const dm = { id: 'dm', name: 'Dark Magician', exists: true, type: 'Normal Monster', atk: 2500 };
  assert.equal(boardNeedsProblem(e, mk({ 1: dm }), mk(), { id: 'dma' }), null);
  assert.ok(boardNeedsProblem(e, mk(), mk(), { id: 'dma' }));
  assert.ok(boardNeedsProblem(e, mk({ 1: { ...dm, set: true } }), mk(), { id: 'dma' }), 'a face-down Dark Magician does not count');
  const [g] = parseActions({ id: 32, name: 'Gale', type: 'Effect Monster', race: 'Winged Beast',
    desc: 'If you control a "Blackwing" monster other than "Blackwing - Gale the Whirlwind", you can Special Summon this card (from your hand).' }).effects;
  const gale = { id: 'g2', name: 'Blackwing - Gale the Whirlwind', exists: true, type: 'Tuner Monster' };
  assert.ok(boardNeedsProblem(g, mk({ 1: gale }), mk(), { id: 'g1' }), 'another Gale does not count');
  assert.equal(boardNeedsProblem(g, mk({ 1: { id: 'b', name: 'Blackwing - Bora the Spear', exists: true, type: 'Effect Monster' } }), mk(), { id: 'g1' }), null);
  // Two archetypes ("Photon" or "Galaxy") are read, and checked.
  const [x] = parseActions({ id: 33, name: 'X', type: 'Spell Card', race: 'Normal', desc: 'If you control a Level 5 or higher "Photon" or "Galaxy" monster: Draw 1 card.' }).effects;
  assert.ok(boardNeedsProblem(x, mk({ 1: { id: 'p', name: 'Photon Thrasher', exists: true, type: 'Effect Monster', level: 4 } }), mk(), { id: 'z' }), 'Level 4 does not count');
  assert.equal(boardNeedsProblem(x, mk({ 1: { id: 'p', name: 'Galaxy Knight', exists: true, type: 'Effect Monster', level: 8 } }), mk(), { id: 'z' }), null);
  const [y] = parseActions({ id: 34, name: 'Y', type: 'Spell Card', race: 'Normal', desc: 'If you control a monster that was Summoned by the effect of a Trap Card: Draw 1 card.' }).effects;
  assert.ok(!y || y.note, 'an unread condition is kept for the player');
});
