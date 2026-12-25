import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEndPhaseRule } from '../src/rules.js';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { materialBlock } from '../shared/restrictions.js';
import { FUTURE_FUSION } from '../shared/special-flips.js';
import { chooseRitual } from '../scripts/bot-brain.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 7000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc: '', id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });

const TOUR_GUIDE = 'When this card is Normal Summoned: You can Special Summon 1 Level 3 Fiend monster from your hand or Deck, but negate its effects, also it cannot be used as Synchro Material.';
test('Tour Guide From the Underworld: the monster it summons can\'t be a Synchro Material', () => {
  const p = parseActions({ name: 'Tour Guide From the Underworld', type: 'Effect Monster', race: 'Fiend', level: 3, desc: TOUR_GUIDE, id: nextId++ });
  assert.deepEqual(p.left, []);
  const step = p.effects[0].steps[0];
  assert.equal(step.noSynchroMaterial, true);
  const mine = board();
  mine.hand = [mon('Sangan', 'ann', { race: 'Fiend', level: 3 })];
  const r = applyStep({ mine, theirs: board(), step, picks: [{ key: 'k', card: mine.hand[0], side: 'mine', zone: 'hand', index: 0 }], me: 'ann', opponent: 'bob', turn: 3 });
  const placed = r.mine.m1.map((s) => (s && s.card ? s.card : s)).find((c) => c && c.name === 'Sangan');
  assert.equal(placed.negated, true);
  assert.equal(placed.noSynchroMaterial, true);
  assert.match(materialBlock(placed, 'synchro'), /Synchro Material/);
});

const POWER_BOND = 'Fusion Summon 1 Machine Fusion Monster from your Extra Deck, using monsters from your hand or field as Fusion Material, and it gains ATK equal to its original ATK. During the End Phase of the turn this card is activated, you take damage equal to the amount of ATK gained from this effect at the time of the Summon.';
test('Power Bond reads fully and its user takes the ATK it gave in the End Phase', () => {
  const p = parseActions({ name: 'Power Bond', type: 'Spell Card', race: 'Quick-Play', desc: POWER_BOND, id: nextId++ });
  assert.deepEqual(p.left, []);
  assert.equal(p.effects[0].steps[0].do, 'fusion');
  assert.equal(p.effects[0].steps[0].powerBond, true);
  const r = room();
  r.duel.phase = 'end';
  r.duel.powerBond = [{ user: 'ann', turn: 3, damage: 2800 }];
  const prev = structuredClone(r);
  prev.duel.phase = 'main2';
  const out = applyEndPhaseRule(prev, r);
  assert.equal(out.hostBoard.lifePoints, 5200);
  assert.deepEqual(out.duel.powerBond, []);
  // Not again on a later End Phase.
  const later = applyEndPhaseRule({ ...out, duel: { ...out.duel, phase: 'main2' } }, out);
  assert.equal(later.hostBoard.lifePoints, 5200);
});

test('Future Fusion is recognized for the Standby Phase steps', () => {
  assert.ok(FUTURE_FUSION.test('During your 1st Standby Phase after this card\'s activation: Show 1 Fusion Monster in your Extra Deck and send the Fusion Materials listed on it from your Main Deck to the GY. During your 2nd Standby Phase ...'));
});

const SWAP_FROG = 'You can Special Summon this card (from your hand) by discarding 1 other WATER monster. When this card is Summoned: You can send 1 Level 2 or lower WATER Aqua monster from your Deck or face-up field to the GY.';
test('Swap Frog: "When this card is Summoned" is offered after its own Special Summon', () => {
  const frog = mon('Swap Frog', 'ann', { race: 'Aqua', attribute: 'WATER', level: 2, desc: SWAP_FROG });
  const p = parseActions(frog);
  const effect = p.effects.find((e) => e.trigger === 'summoned');
  assert.equal(effect.how, 'all');
  assert.deepEqual(effect.steps[0].pick.from, ['deck', 'monsters']);
  const before = room();
  before.hostBoard.hand = [frog, mon('Fish', 'ann', { attribute: 'WATER' })];
  const after = structuredClone(before);
  after.hostBoard.hand = [];
  after.hostBoard.graveyard = [{ ...before.hostBoard.hand[1], exists: false }];
  after.hostBoard.m1[1] = { ...frog, specialSummoned: true };
  const found = findTriggers(before, after, { me: 'ann', board: 'hostBoard' });
  assert.ok(found.some((t) => t.card.name === 'Swap Frog' && t.effect === effect || (t.card.name === 'Swap Frog' && t.effect.trigger === 'summoned')));
  // Its field choice is face-up monsters only.
  const mine = board();
  mine.m1[1] = mon('Up Frog', 'ann', { race: 'Aqua', attribute: 'WATER', level: 2 });
  mine.m1[2] = mon('Down Frog', 'ann', { race: 'Aqua', attribute: 'WATER', level: 2, set: true, defensePosition: true });
  const names = candidates({ mine, theirs: board(), step: effect.steps[0] }).map((o) => o.card.name);
  assert.ok(names.includes('Up Frog'));
  assert.ok(!names.includes('Down Frog'));
});

test('The bot plans a Ritual Summon with its weakest hand cards', () => {
  const me = board();
  const ritual = { name: 'Black Luster Soldier', type: 'Ritual Monster', frameType: 'ritual', race: 'Warrior', level: 8, atk: 3000, def: 2500, id: nextId++, desc: '' };
  const spell = { name: 'Black Luster Ritual', type: 'Spell Card', race: 'Ritual', id: nextId++, desc: 'This card is used to Ritual Summon "Black Luster Soldier". You must also Tribute monsters from your hand or field whose total Levels equal 8 or more.' };
  me.hand = [ritual, spell, mon('A', 'bob', { level: 4, atk: 1000, exists: false }), mon('B', 'bob', { level: 4, atk: 1200, exists: false }), mon('C', 'bob', { level: 4, atk: 1900, exists: false })];
  const plan = chooseRitual({ me });
  assert.equal(plan.monster.name, 'Black Luster Soldier');
  assert.deepEqual(plan.tributes.map((t) => t.card.name).sort(), ['A', 'B']);
  // Not when its only Tributes are a stronger field.
  const field = board();
  field.hand = [ritual, spell];
  field.m1[1] = mon('Big', 'bob', { level: 4, atk: 2000 });
  field.m1[2] = mon('Bigger', 'bob', { level: 4, atk: 2100 });
  assert.equal(chooseRitual({ me: field }), null);
});
