import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, turnNeedsProblem } from '../shared/card-actions.js';
import { xyzOnXyz, xyzOnXyzProblem } from '../shared/extra-summon.js';

const DOWNERD = '2 Level 4 Spellcaster-Type monsters\nDuring your Main Phase 2, you can also Xyz Summon this card by using a Rank 3 or lower Xyz Monster you control as the Xyz Material. (Xyz Materials attached to that monster also become Xyz Materials on this card.) This card gains 200 ATK for each Xyz Material attached to it.';
const PTOLEMY = '2 Level 6 monsters\nYou can also Xyz Summon this card by using a "Constellar" Xyz Monster you control as the Xyz Material, other than "Constellar Ptolemy M7". (Xyz Materials attached to that monster also become Xyz Materials on this card.) If Summoned this way, the following effect cannot be activated this turn. Once per turn: You can detach 1 Xyz Material from this card, then target 1 monster on the field or in either player\'s Graveyard; return that target to the hand.';
const xyz = (name, rank, extra = {}) => ({ name, frameType: 'xyz', type: 'XYZ Monster', level: rank, exists: true, ...extra });

test('Xyz Summons on top of another Xyz Monster: which monster fits, and when', () => {
  const d = xyzOnXyz({ desc: DOWNERD });
  assert.deepEqual(d, { main2: true, rankMin: null, rankMax: 3, archetype: null, name: null, except: null });
  assert.equal(xyzOnXyzProblem(xyz('Gagaga Cowboy', 4), d, { phase: 'main2' }), 'is not Rank 3 or lower');
  assert.equal(xyzOnXyzProblem(xyz('Leviair', 3), d, { phase: 'main2' }), null);
  assert.match(xyzOnXyzProblem(xyz('Leviair', 3), d, { phase: 'main1' }), /Main Phase 2/);
  assert.equal(xyzOnXyzProblem({ name: 'Leviair', type: 'Effect Monster', level: 3, exists: true }, d), 'is not an Xyz Monster');
  const p = xyzOnXyz({ desc: PTOLEMY });
  assert.equal(xyzOnXyzProblem(xyz('Constellar Pleiades', 5), p), null);
  assert.match(xyzOnXyzProblem(xyz('Constellar Ptolemy M7', 6), p), /can't be/);
  assert.match(xyzOnXyzProblem(xyz('Gagaga Cowboy', 4), p), /Constellar/);
});

test('Constellar Ptolemy M7: its effect waits a turn when Summoned on top of another', () => {
  const card = { name: 'Constellar Ptolemy M7', type: 'XYZ Monster', frameType: 'xyz', desc: PTOLEMY };
  const pa = parseActions(card);
  assert.deepEqual(pa.left, []);
  const e = pa.effects[0];
  assert.equal(e.turnNeeds.notOverlayTurn, true);
  const duel = { turn: 4, turnPlayer: 'ann', phase: 'main1' };
  assert.ok(turnNeedsProblem(e, duel, 'ann', { ...card, overlaySummonedTurn: 4 }));
  assert.equal(turnNeedsProblem(e, duel, 'ann', { ...card, overlaySummonedTurn: 3 }), null);
});

import { applyStep } from '../shared/card-actions.js';
import { applyTrapMonsterRule } from '../src/rules.js';
const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
const SLIME = 'Special Summon this card in Defense Position as an Effect Monster (Aqua/WATER/Level 10/ATK 0/DEF 3000). (This card is also still a Trap.) This card cannot attack.';

test('a Trap monster moves to a Monster Zone with its printed stats, and is a Trap again in the graveyard', () => {
  const slime = { id: 77, name: 'Metal Reflect Slime', type: 'Trap Card', race: 'Continuous', frameType: 'trap', desc: SLIME, exists: true, user: 'ann' };
  const e = parseActions(slime).effects[0];
  assert.deepEqual(e.from, ['spelltraps']);
  const step = e.steps[0];
  assert.equal(step.do, 'trapMonster');
  const mine = board();
  mine.st[2] = slime;
  mine.m1[1] = { id: 5, name: 'Other', type: 'Effect Monster', exists: true };
  const r = applyStep({ mine, theirs: board(), step, picks: [], me: 'ann', opponent: 'bob', turn: 4, self: { side: 'mine', zone: 'spelltraps', index: 2, id: 77, card: slime } });
  assert.equal(r.mine.st[2].card.exists, false);
  const m = r.mine.m1[2];
  assert.equal(m.id, 77);
  assert.deepEqual([m.type, m.race, m.attribute, m.level, m.atk, m.def, m.defensePosition, m.summonedTurn], ['Effect Monster', 'Aqua', 'WATER', 10, 0, 3000, true, 4]);
  // Destroyed: in the graveyard it's the Trap again.
  const room = { hostBoard: { ...board(), graveyard: [{ ...m, exists: false }] }, guestBoard: board() };
  const back = applyTrapMonsterRule(room).hostBoard.graveyard[0];
  assert.equal(back.type, 'Trap Card');
  assert.equal(back.trapMonster, undefined);
  assert.equal(back.level, undefined);
  // With no free Monster Zone it stays put.
  const full = board();
  full.st[2] = slime;
  for (const i of [1, 2, 3, 4, 5]) full.m1[i] = { id: 100 + i, name: 'M', type: 'Effect Monster', exists: true };
  const r2 = applyStep({ mine: full, theirs: board(), step, picks: [], me: 'ann', opponent: 'bob', turn: 4, self: { side: 'mine', zone: 'spelltraps', index: 2, id: 77, card: slime } });
  assert.equal(r2.mine.st[2].id, 77);
  assert.ok(r2.blocked);
});

import { effectProof, materialBlock, restrictionsOf } from '../shared/restrictions.js';
test('"cannot" rules: while it has Xyz Material, Xyz Material only for a DARK monster, no change to Defense Position', () => {
  const solda = { name: 'Evolzar Solda', type: 'XYZ Monster', frameType: 'xyz', exists: true, desc: '2 Level 6 Dinosaur-Type monsters\nThis card cannot be destroyed by card effects while it has Xyz Material. When your opponent Special Summons a monster(s): You can detach 1 Xyz Material from this card; destroy that monster(s).' };
  assert.equal(effectProof({ ...solda, xyzMaterials: [{ name: 'a' }] }), true);
  assert.equal(effectProof({ ...solda, xyzMaterials: [] }), false);
  const duke = { name: 'Vampire Duke', type: 'Effect Monster', exists: true, desc: 'This card cannot be used as an Xyz Material for an Xyz Summon, except for the Xyz Summon of a DARK monster.' };
  assert.equal(materialBlock(duke, 'xyz', { attribute: 'DARK' }), null);
  assert.match(materialBlock(duke, 'xyz', { attribute: 'LIGHT' }), /only be an Xyz Material for a DARK monster/);
  const fool = { name: 'Arcana Force 0 - The Fool', type: 'Effect Monster', exists: true, desc: 'This card cannot be destroyed by battle. This card cannot be changed to Defense Position, except with a card effect.' };
  assert.equal(restrictionsOf(fool).noDefenseChange, true);
  assert.equal(restrictionsOf(fool).indestructibleByBattle, true);
});

import { findTriggers } from '../shared/triggers.js';
test('End and Standby Phase effects written with a comma, and "if you control no ... monsters"', () => {
  const curran = parseActions({ name: 'Ebon Magician Curran', type: 'Effect Monster', desc: 'During your Standby Phase, inflict 300 damage to your opponent for each monster they control.' });
  assert.deepEqual(curran.left, []);
  assert.equal(curran.effects[0].phase, 'standby');
  const gaia = parseActions({ name: 'g', type: 'Effect Monster', desc: 'During the End Phase: Destroy this card.' });
  assert.equal(gaia.effects[0].steps[0].destroy, true);
  const ERUPT = 'During your End Phase, if you control no Tribute Summoned monsters, send this card to the Graveyard.';
  const run = (tributeSummoned) => {
    const mk = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
    const before = { host: 'ann', opponent: 'bob', hostBoard: mk(), guestBoard: mk(), duel: { turn: 5, turnPlayer: 'ann', phase: 'main2', log: [] } };
    before.hostBoard.st[1] = { id: 501, name: 'The Monarchs Erupt', type: 'Trap Card', race: 'Continuous', desc: ERUPT, exists: true, user: 'ann' };
    before.hostBoard.m1[1] = { id: 502, name: 'Zaborg', type: 'Effect Monster', level: 5, exists: true, user: 'ann', ...(tributeSummoned ? { tributeSummoned: true } : {}) };
    const after = structuredClone(before);
    after.duel.phase = 'end';
    return findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.id === 501).length;
  };
  assert.equal(run(false), 1);
  assert.equal(run(true), 0);
});
