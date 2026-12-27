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
