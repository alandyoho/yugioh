import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { parseActions } from '../shared/card-actions.js';
import { swapProblem, choiceFor } from '../shared/creature-swap.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const mon = (name, user, extra = {}) => ({ name, type: 'Normal Monster', race: 'Warrior', level: 4, atk: 1500, def: 1000, id: Math.floor(Math.random() * 1e8), exists: true, user, ...extra });
const swapCard = { name: 'Creature Swap', type: 'Spell Card', race: 'Normal', desc: 'Each player chooses 1 monster they control and switches control of those monsters with each other. Those monsters cannot change their battle positions for the rest of this turn.' };

test('Creature Swap: read as its own effect, and needs a monster on each side', () => {
  assert.equal(parseActions(swapCard).effects[0].steps[0].do, 'swap');
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3 } };
  r.hostBoard.m1[1] = mon('A', 'ann');
  assert.match(swapProblem(r, 'hostBoard'), /opponent doesn't control/);
  r.guestBoard.m1[4] = mon('B', 'bob');
  assert.equal(swapProblem(r, 'hostBoard'), null);
});

test('the server switches the two once the other player chooses', () => {
  const r = { host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  r.hostBoard.m1[1] = mon('Weak', 'ann', { atk: 300 });
  r.guestBoard.m1[4] = mon('Strong', 'bob', { atk: 2500, set: true, defensePosition: true });
  const asked = structuredClone(r);
  asked.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 100, turn: 3, name: 'Creature Swap', mine: { index: 1, id: r.hostBoard.m1[1].id } };
  const waiting = applyRoomRules(r, asked);
  assert.equal(choiceFor(waiting.duel), 'bob');
  // Someone else's answer doesn't count.
  const wrong = structuredClone(waiting);
  wrong.duel.choiceAnswer = { at: 100, by: 'ann', index: 4, id: r.guestBoard.m1[4].id };
  assert.ok(applyRoomRules(waiting, wrong).duel.pendingChoice);
  const answered = structuredClone(waiting);
  answered.duel.choiceAnswer = { at: 100, by: 'bob', index: 4, id: r.guestBoard.m1[4].id };
  const done = applyRoomRules(waiting, answered);
  assert.equal(done.duel.pendingChoice, null);
  assert.equal(done.hostBoard.m1[1].name, 'Strong');
  assert.equal(done.hostBoard.m1[1].user, 'bob');
  assert.equal(done.hostBoard.m1[1].controlTaken, true);
  assert.equal(done.hostBoard.m1[1].set, true); // it stays face-down
  assert.equal(done.hostBoard.m1[1].noPositionTurn, 3);
  assert.equal(done.guestBoard.m1[4].name, 'Weak');
  assert.equal(done.guestBoard.m1[4].controlTaken, true);
  // Switching back with a second Creature Swap returns each to its owner without controlTaken.
  const again = structuredClone(done);
  again.duel.pendingChoice = { kind: 'creatureSwap', by: 'ann', board: 'hostBoard', chooser: 'bob', at: 200, turn: 3, name: 'Creature Swap', mine: { index: 1, id: done.hostBoard.m1[1].id } };
  const w2 = applyRoomRules(done, again);
  const a2 = structuredClone(w2);
  a2.duel.choiceAnswer = { at: 200, by: 'bob', index: 4, id: done.guestBoard.m1[4].id };
  const back = applyRoomRules(w2, a2);
  assert.equal(back.hostBoard.m1[1].name, 'Weak');
  assert.ok(!back.hostBoard.m1[1].controlTaken);
  // A choice left open into the next turn closes.
  const late = structuredClone(waiting);
  late.duel.turn = 4;
  assert.equal(applyRoomRules(waiting, late).duel.pendingChoice, null);
});
