import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, describeStep, candidates } from '../shared/card-actions.js';
import { extraNormalSummon } from '../shared/special-flips.js';

const SWAP_FROG = { name: 'Swap Frog', type: 'Effect Monster', desc: 'You can Special Summon this card (from your hand) by discarding 1 other WATER monster. When this card is Summoned: You can send 1 Level 2 or lower WATER Aqua monster from your Deck or face-up field to the GY. Once per turn: You can return 1 monster you control to the hand; you can Normal Summon 1 "Frog" monster during your Main Phase this turn, except "Swap Frog", in addition to your Normal Summon/Set. (You can only gain this effect once per turn.)' };

test('Swap Frog: every effect is read, the last one once per turn', () => {
  const p = parseActions(SWAP_FROG);
  assert.deepEqual(p.left, []);
  const last = p.effects[2];
  assert.equal(last.limit.per, 'turn');
  assert.deepEqual(last.steps.map((s) => s.do), ['move', 'bonusNormal']);
  assert.deepEqual({ name: last.steps[1].name, except: last.steps[1].except }, { name: 'Frog', except: 'Swap Frog' });
  assert.match(describeStep(last.steps[1]), /1 more Normal Summon this turn, for a "Frog" monster other than "Swap Frog"/);
});

test('the extra Normal Summon is for a "Frog" monster other than Swap Frog, this turn, for that player', () => {
  const duel = { turn: 5, bonusNormal: { user: 'yugi', turn: 5, name: 'Frog', except: 'Swap Frog' } };
  assert.equal(extraNormalSummon(duel, 'yugi', { name: 'Dupe Frog' }), true);
  assert.equal(extraNormalSummon(duel, 'yugi', { name: 'Swap Frog' }), false);
  assert.equal(extraNormalSummon(duel, 'yugi', { name: 'Blue-Eyes White Dragon' }), false);
  assert.equal(extraNormalSummon(duel, 'kaiba', { name: 'Dupe Frog' }), false);
  assert.equal(extraNormalSummon({ ...duel, turn: 6 }, 'yugi', { name: 'Dupe Frog' }), false);
  // Double Summon still allows any monster.
  assert.equal(extraNormalSummon({ turn: 5, extraNormal: { user: 'yugi', turn: 5 } }, 'yugi', { name: 'Blue-Eyes White Dragon' }), true);
});

test('Swap Frog can return itself as the cost; a cost that says "other" can\'t', () => {
  const blank = () => ({ card: { exists: false } });
  const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [] });
  const mine = board();
  const frog = { ...SWAP_FROG, id: 1, user: 'yugi', exists: true, attribute: 'WATER', race: 'Aqua', level: 2 };
  mine.m1[1] = frog;
  mine.m1[3] = { name: 'Celtic Guardian', type: 'Normal Monster', id: 2, user: 'yugi', exists: true };
  const self = { side: 'mine', zone: 'monsters', index: 1, id: 1, card: frog };
  const cost = parseActions(SWAP_FROG).effects[2].steps[0];
  assert.deepEqual(candidates({ mine, theirs: board(), step: cost, self }).map((o) => o.card.name).sort(), ['Celtic Guardian', 'Swap Frog']);
  const other = { ...cost, pick: { ...cost.pick, notSelf: true } };
  assert.deepEqual(candidates({ mine, theirs: board(), step: other, self }).map((o) => o.card.name), ['Celtic Guardian']);
});
