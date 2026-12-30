// Batch 74: Levels that change by another card's Level or a hand's size, equips, and hand effects.
import test from 'node:test';
import assert from 'node:assert/strict';

import { withCount, parseActions, candidates, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { attackProblems } from '../shared/restrictions.js';

let id = 21950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const steps = (c) => parseActions(c).effects[0].steps;
const effectsOf = (c) => parseActions(c).effects;
const last = (c) => [{ card: c, side: 'mine', zone: 'graveyard', index: 0 }];

test('Egotistical Ape: up or down by the Level of the monster sent', () => {
  const level = (e) => e.steps.find((s) => s.do === 'level');
  assert.equal(effectsOf(card('Egotistical Ape')).length, 3);
  const [up, down, same] = effectsOf(card('Egotistical Ape'));
  const by = (e) => withCount(level(e), board(), last(card('Beast', { level: 3, exists: false })), 1, null, { theirs: board() }).by;
  assert.deepEqual([by(up), by(down), level(same)], [3, -3, undefined]);
});
test('Symphonic Warrior Basses: by the cards in your hand', () => {
  const e = effectsOf(card('Symphonic Warrior Basses'))[0], hand = [1, 2, 3].map((n) => card(`H${n}`, { exists: false }));
  assert.equal(withCount(e.steps[0], board({ hand }), [], 1, null, { theirs: board() }).by, 3);
});
test('Reaper of Prophecy: exactly one of its three tiers fits', () => {
  const r = card('Reaper of Prophecy');
  const fits = (n) => effectsOf(r).filter((e) => !boardNeedsProblem(e, board({ m: [r], graveyard: Array.from({ length: n }, (_, i) => ({ ...card(`Spellbook ${i}`, { exists: false }), type: 'Spell Card', race: 'Normal' })) }), board(), r)).map((e) => e.steps.length);
  assert.deepEqual([fits(2), fits(3), fits(4), fits(6)], [[], [1], [2], [3]]);
});
test('Goblin Recon Squad sends the random card only if it is a Spell', () => {
  const e = effectsOf(card('Goblin Recon Squad')).find((x) => x.trigger === 'battleDamage');
  const go = (type) => { const c = { ...card('Seen', { exists: false }), type }; const theirs = board({ hand: [c] }); const step = withCount(e.steps[1], board(), [{ card: c, side: 'theirs', zone: 'hand', index: 0 }], 1, null, { theirs }); return !!step && !step.skip && candidates({ mine: board(), theirs, step }).length; };
  assert.equal(go('Spell Card'), 1);
});
test('Darkworld Shackles: ATK and DEF 100, and no attack', () => {
  const m = card('Big', { atk: 2500, def: 2100 });
  const shackles = { ...card('Darkworld Shackles'), type: 'Spell Card', race: 'Equip', desc: 'The equipped monster cannot attack, also its ATK and DEF become 100. During each of your Standby Phases: Inflict 500 damage to the controller of the equipped monster.', equippedTo: { id: m.id, uid: m.uid, board: 'hostBoard', index: 1 } };
  const r = { host: 'yugi', opponent: 'kaiba', duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi' }, hostBoard: board({ m: [m], s: [shackles] }), guestBoard: board() };
  const s = currentStats(r, 'hostBoard', 1);
  assert.deepEqual([s.atk, s.def], [100, 100]);
  const problems = attackProblems({ attacker: m, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: r.guestBoard, turn: 3, duel: r.duel });
  assert.ok(problems.some((p) => /attack/i.test(p)), JSON.stringify(problems));
});
