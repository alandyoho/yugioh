import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, timingProblem, describeStep } from '../shared/card-actions.js';

const mon = (name, desc, extra = {}) => ({ id: 7, name, type: 'Effect Monster', race: 'Dragon', attribute: 'WIND', level: 7, atk: 2400, def: 2200, desc, ...extra });

test('The Dragon Rulers: discard this card and 1 WIND monster', () => {
  const p = parseActions(mon('Tempest, Dragon Ruler of Storms', 'You can discard this card and 1 WIND monster to the GY; add 1 Dragon monster from your Deck to your hand.'));
  const e = p.effects[0];
  assert.deepEqual(e.from, ['hand']);
  assert.equal(e.steps[0].pick.self, true);
  assert.equal(e.steps[1].pick.from[0], 'hand');
  assert.equal(e.steps[1].pick.filter.attribute, 'WIND');
  assert.deepEqual(p.left, []);
});

test('Conditions about this turn: Cardcar D, Red-Eyes Wyvern', () => {
  const card = mon('Cardcar D', 'During your Main Phase 1, if this card was Normal Summoned this turn: You can Tribute this card; draw 2 cards, then it becomes the End Phase.');
  const e = parseActions(card).effects[0];
  assert.deepEqual(e.turnNeeds, { selfNormal: true });
  assert.equal(describeStep(e.steps.at(-1)), 'It becomes the End Phase');
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main1' };
  assert.match(timingProblem(e, duel, 'a', card), /Normal Summoned this turn/);
  assert.equal(timingProblem(e, { ...duel, normalSummon: { turn: 3, by: 'a', name: 'Cardcar D', id: 7 } }, 'a', card), null);
  assert.match(timingProblem(e, { ...duel, phase: 'main2', normalSummon: { turn: 3, by: 'a', name: 'Cardcar D', id: 7 } }, 'a', card), /Main Phase 1/);
  const wyvern = parseActions(mon('Red-Eyes Wyvern', 'During your End Phase, if you did not Normal Summon/Set a monster this turn: You can banish this card from your Graveyard; Special Summon 1 "Red-Eyes" monster from your Graveyard, except "Red-Eyes B. Chick".'));
  assert.deepEqual(wyvern.left, []);
  assert.equal(wyvern.effects[0].noNormal, true);
});

test('Protection: this turn (Cyber Dragon Drei) and lasting (Tiras, Red Nova Dragon)', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const blank = () => ({ card: { exists: false } });
  const b = (m) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
  const drei = parseActions(mon('Cyber Dragon Drei', 'If this card is banished: You can target 1 "Cyber Dragon" you control; it cannot be destroyed by battle or card effects this turn.'));
  const step = drei.effects[0].steps[0];
  assert.deepEqual([step.do, step.battle, step.effects], ['protect', true, true]);
  const cd = { id: 9, name: 'Cyber Dragon', type: 'Effect Monster', exists: true, desc: '' };
  const r = applyStep({ mine: b({ 1: cd }), theirs: b({}), step, picks: [{ side: 'mine', zone: 'monsters', index: 1 }], me: 'a', opponent: 'b', turn: 3 });
  assert.deepEqual(r.mine.m1[1].protectedTurn, { turn: 3, battle: true, effects: true });
  const raigeki = parseActions({ name: 'Raigeki', type: 'Spell Card', race: 'Normal', desc: 'Destroy all monsters your opponent controls.' }).effects[0].steps[0];
  const tiras = { id: 1, name: 'Tiras', type: 'XYZ Monster', exists: true, desc: 'This card cannot be destroyed by card effects.' };
  const nova = { id: 2, name: 'Red Nova Dragon', type: 'Synchro Monster', exists: true, desc: "Cannot be destroyed by an opponent's card effects." };
  const out = applyStep({ mine: b({}), theirs: b({ 1: tiras, 2: nova, 3: { ...r.mine.m1[1], id: 3 } }), step: raigeki, picks: [1, 2, 3].map((index) => ({ side: 'theirs', zone: 'monsters', index })), me: 'b', opponent: 'a', turn: 3, self: { card: { type: 'Spell Card' } } });
  assert.deepEqual(out.theirs.m1.slice(1, 4).map((s) => s.exists), [true, true, true]);
  const later = applyStep({ mine: b({}), theirs: b({ 3: { ...r.mine.m1[1], id: 3 } }), step: raigeki, picks: [{ side: 'theirs', zone: 'monsters', index: 3 }], me: 'b', opponent: 'a', turn: 4 });
  assert.equal(later.theirs.m1[3].card ? later.theirs.m1[3].card.exists : later.theirs.m1[3].exists, false);
});
