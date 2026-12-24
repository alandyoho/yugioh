import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { settleReturns } from '../src/duelDecks.js';
import { parseActions, applyStep } from '../shared/card-actions.js';
import { attackProblems } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { findActivationResponses } from '../shared/activation-responses.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
let nextId = 5000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', level: 4, atk: 1600, def: 1000, id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } });
const TER = '"Relinquished" + "Thousand-Eyes Idol" Other monsters on the field cannot change their battle positions or attack. Once per turn: You can target 1 monster your opponent controls; equip that target to this card (max. 1). This card\'s ATK/DEF become equal to that equipped monster\'s. If this card would be destroyed by battle, destroy that equipped monster instead.';

test('a monster that turns itself face-down (Stealth Bird)', () => {
  const bird = parseActions({ id: 1, name: 'Stealth Bird', type: 'Effect Monster', desc: 'Once per turn: You can change this card to face-down Defense Position. When this card is Flip Summoned: Inflict 1000 damage to your opponent.' });
  const step = bird.effects[0].steps[0];
  assert.deepEqual([step.do, step.to, step.pick.self], ['position', 'set', true]);
  const mine = board(); mine.m1[2] = mon('Stealth Bird', 'ann');
  const r = applyStep({ step, mine, theirs: board(), self: { side: 'mine', zone: 'monsters', index: 2, id: mine.m1[2].id, card: mine.m1[2] }, picks: [{ key: 'self', card: mine.m1[2], side: 'mine', zone: 'monsters', index: 2 }], me: 'ann', opponent: 'bob', turn: 3 });
  assert.deepEqual([r.mine.m1[2].set, r.mine.m1[2].defensePosition, r.mine.m1[2].setTurn], [true, true, 3]);
});

test('Thousand-Eyes Restrict equips a monster, takes its ATK/DEF, and stops other monsters attacking', () => {
  const effect = parseActions({ id: 2, name: 'Thousand-Eyes Restrict', type: 'Fusion Monster', desc: TER }).effects[0];
  assert.equal(effect.steps[0].do, 'equipTo');
  const r0 = room();
  const ter = mon('Thousand-Eyes Restrict', 'ann', { atk: 0, def: 0, desc: TER });
  const dragon = mon('Blue-Eyes White Dragon', 'bob', { atk: 3000, def: 2500 });
  r0.hostBoard.m1[1] = ter; r0.guestBoard.m1[3] = dragon;
  const self = { side: 'mine', zone: 'monsters', index: 1, id: ter.id, card: ter };
  const pick = { key: 'x', card: dragon, side: 'theirs', zone: 'monsters', index: 3 };
  const r = applyStep({ step: effect.steps[0], mine: r0.hostBoard, theirs: r0.guestBoard, self, picks: [pick], me: 'ann', opponent: 'bob', boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  const eq = r.mine.st[1];
  assert.deepEqual([eq.name, eq.equipMonster, eq.user, eq.equippedTo.board, eq.equippedTo.id], ['Blue-Eyes White Dragon', true, 'bob', 'hostBoard', ter.id]);
  assert.equal(r.theirs.m1[3].card.exists, false);
  const after = { ...r0, hostBoard: r.mine, guestBoard: r.theirs };
  assert.deepEqual([currentStats(after, 'hostBoard', 1).atk, currentStats(after, 'hostBoard', 1).def], [3000, 2500]);
  // A second one isn't allowed (max. 1).
  const r2 = applyStep({ step: effect.steps[0], mine: r.mine, theirs: { ...r.theirs, m1: r.theirs.m1.map((z, i) => (i === 4 ? mon('Other', 'bob') : z)) }, self, picks: [{ key: 'y', card: { id: -1 }, side: 'theirs', zone: 'monsters', index: 4 }], me: 'ann', opponent: 'bob', boardNames: { mine: 'hostBoard' } });
  assert.match(r2.blocked, /already has a monster equipped/);
  // Other monsters can't attack.
  const attacker = mon('Bob monster', 'bob');
  const theirs = board(); theirs.m1[2] = attacker;
  assert.match(attackProblems({ attacker, attackerIndex: 2, target: null, mine: theirs, theirs: after.hostBoard, turn: 3 }).join(' '), /Thousand-Eyes Restrict stops other monsters attacking/);
  assert.equal(attackProblems({ attacker: ter, attackerIndex: 1, target: null, mine: after.hostBoard, theirs, turn: 3 }).some((p) => /stops other/.test(p)), false);
  // When it leaves the field, the equipped monster goes to its owner's graveyard (the equip rule).
  const gone = structuredClone(after); gone.hostBoard.m1[1] = blank(); gone.hostBoard.graveyard = [{ ...ter, exists: false }];
  const settled = applyRoomRules(after, gone);
  assert.equal(settled.guestBoard.graveyard.some((c) => c.name === 'Blue-Eyes White Dragon'), true);
});

test('End Phase: Slifer leaves if Special Summoned, a Neos Fusion goes back to the Extra Deck', () => {
  const before = room();
  before.hostBoard.m1[1] = mon('Slifer the Sky Dragon', 'ann', { specialSummoned: true, desc: 'Once per turn, during the End Phase, if this card was Special Summoned: Send it to the GY.' });
  before.hostBoard.m1[2] = mon('Elemental HERO Air Neos', 'ann', { desc: '"Elemental HERO Neos" + "Neo-Spacian Air Hummingbird" ... Once per turn, during the End Phase: Shuffle this card into the Extra Deck.' });
  const next = structuredClone(before); next.duel.phase = 'end';
  const after = applyRoomRules(before, next);
  assert.equal(after.hostBoard.m1[1].card.exists, false);
  assert.equal(after.hostBoard.graveyard.at(-1).name, 'Slifer the Sky Dragon');
  assert.equal(after.hostBoard.m1[2].card.exists, false);
  assert.deepEqual(after.hostBoard.returning.map((x) => [x.pile, x.card.name]), [['extraDeck', 'Elemental HERO Air Neos']]);
  // The server then moves it into the stored Extra Deck.
  const stored = { ann: { mainDeck: [{ name: 'A' }], extraDeck: [{ name: 'Z' }] } };
  const settled = settleReturns(after, (u) => stored[u], (u, s) => { stored[u] = s; });
  assert.equal(settled.hostBoard.returning, undefined);
  assert.deepEqual(stored.ann.extraDeck.map((c) => c.name), ['Elemental HERO Air Neos', 'Z']);
  assert.equal(settled.hostBoard.extraDeckCount, 2);
});

test('Justice Bringer negates a Special Summoned monster\'s effect, not a Normal Summoned one\'s', () => {
  const r = room();
  r.guestBoard.m1[1] = mon('Justice Bringer', 'bob');
  r.hostBoard.m1[2] = mon('Activator', 'ann', { specialSummoned: true });
  const pending = { by: 'ann', board: 'hostBoard', kind: 'monster', name: 'Activator', zone: 'monsters', index: 2, at: 1, turn: 3 };
  assert.equal(findActivationResponses({ board: r.guestBoard, duel: r.duel, pending, room: r }).some((o) => o.card.name === 'Justice Bringer'), true);
  r.hostBoard.m1[2].specialSummoned = false;
  assert.equal(findActivationResponses({ board: r.guestBoard, duel: r.duel, pending, room: r }).some((o) => o.card.name === 'Justice Bringer'), false);
});
