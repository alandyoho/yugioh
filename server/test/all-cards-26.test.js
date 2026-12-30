// Batch 78: Levels of the cards moved before, Gotterdammerung's banish, and Rose Tentacles' extra attacks.
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseActions, candidates, withCount } from '../shared/card-actions.js';
import { attacksAllowed } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { findTriggers } from '../shared/triggers.js';
import { laterEntry } from '../shared/later.js';

let id = 25950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };
const at = (r, b, i) => r[b].m1[i].card || r[b].m1[i];
const picks = (...cs) => cs.map((c) => ({ card: c }));

test('Unibird and Psychic Feel Zone: a Synchro Monster by the Levels moved before', () => {
  const synchro = (name, level, more = {}) => card(name, { type: 'Synchro Monster', frameType: 'synchro', level, ...GONE, ...more });
  const u = card('Unibird', { level: 2 }), mine = board({ graveyard: [synchro('Six', 6), synchro('Seven', 7)] }), self = { card: u, side: 'mine', zone: 'monsters', index: 1 };
  const step = effectsOf(u)[0].steps[2];
  assert.deepEqual(candidates({ mine, theirs: board(), step: withCount(step, mine, picks(card('Four')), 1, null, { theirs: board(), self }) }).map((o) => o.card.name), ['Six']);
  const extraDeck = [synchro('Five', 5, { race: 'Psychic' }), synchro('Six', 6, { race: 'Psychic' })], z = effectsOf(card('Psychic Feel Zone', { type: 'Spell Card' }))[0].steps[2];
  assert.deepEqual(candidates({ mine, theirs: board(), extraDeck, step: withCount(z, mine, picks(card('T', { level: 2 }), card('N', { level: 4 })), 1, null, { theirs: board() }) }).map((o) => o.card.name), ['Six']);
});
test("Gotterdammerung: at the opponent's End Phase the monster is destroyed and their cards are banished", () => {
  const step = effectsOf(card('Gotterdammerung', { type: 'Spell Card' }))[0].steps[1], thor = card('Thor'), foe = card('Foe', { user: 'kaiba' }), trap = card('Trap', { type: 'Trap Card', set: true, user: 'kaiba' });
  const run = (withThor) => { const before = room(board({ m: [card('Mine')] }), board({ m: [foe, ...(withThor ? [thor] : [])], s: [trap] }), { turn: 4, turnPlayer: 'kaiba', phase: 'main2' });
    before.duel.later = [{ ...laterEntry({ turn: 3, turnPlayer: 'yugi' }, step, { me: 'yugi', ids: [thor.uid], source: 'Gotterdammerung' }), turn: 4 }];
    const out = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'end' } });
    return [out.hostBoard.graveyard.map((c) => c.name), out.guestBoard.banishedZone.map((c) => c.name).sort(), at(out, 'hostBoard', 1).exists]; };
  assert.deepEqual([run(true), run(false)], [[['Thor'], ['Foe', 'Trap'], true], [[], [], true]]);
});
test('Rose Tentacles: one more attack for each Plant they control when the Battle Phase starts', () => {
  const plant = () => card('P', { race: 'Plant', user: 'kaiba' }), rules = (r, duel) => { const next = { ...r, duel: { ...r.duel, ...duel } }; return applyRoomRules(r, next); };
  const r = rules(room(board({ m: [card('Rose Tentacles', { race: 'Plant' })] }), board({ m: [plant(), plant(), card('Foe', { user: 'kaiba' })] })), {});
  const battle = rules(r, { phase: 'battle' }), fewer = applyRoomRules(battle, { ...battle, guestBoard: board({ m: [plant()] }) });
  assert.deepEqual([r, battle, fewer].map((x) => attacksAllowed(at(x, 'hostBoard', 1))), [3, 3, 3]);
});
test('Dimension Gate: prompts on a direct attack only', () => {
  const foe = card('Foe', { user: 'kaiba' }), ally = card('Ally'), gate = card('Dimension Gate', { type: 'Trap Card', race: 'Continuous' });
  const before = room(board({ m: [ally], s: [gate] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle' });
  const asks = (target) => findTriggers(before, { ...before, duel: { ...before.duel, pendingAttack: { by: 'kaiba', status: 'declared', attackerId: foe.uid, attackerIndex: 1, attackerName: 'Foe', targetId: target, targetIndex: target == null ? null : 1 } } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Dimension Gate').length;
  assert.deepEqual([asks(null), asks(ally.uid)], [1, 0]);
});
test("Dark Diviner: a stronger attack target's ATK drops to this card's", () => {
  const d = card('Dark Diviner', { atk: 2000 }), step = effectsOf(d).find((e) => e.trigger === 'attacks').steps[0];
  const run = (atk) => { const mine = board({ m: [d] }), theirs = board({ m: [card('Foe', { atk, user: 'kaiba' })] }), self = { card: d, side: 'mine', zone: 'monsters', index: 1, battled: { side: 'theirs', zone: 'monsters', index: 1, id: theirs.m1[1].id, uid: theirs.m1[1].uid } };
    const now = withCount(step, mine, [], 0, null, { theirs, self }), found = candidates({ mine, theirs, step: now, self });
    return [found.length, now.set.atk]; };
  assert.deepEqual([run(2600), run(1800)], [[1, 2000], [0, 2000]]);
});
test('Unleash Your Power!: Gemini Monsters become Effect Monsters, and are Set at the End Phase', () => {
  const steps = effectsOf(card('Unleash Your Power!', { type: 'Spell Card' }))[0].steps, g = card('Gem', { geminiActive: true }), before = room(board({ m: [g, card('Other')] }), board(), { phase: 'main2' });
  before.duel.later = [laterEntry(before.duel, steps[1], { me: 'yugi', ids: [g.uid], source: 'Unleash Your Power!' })];
  const out = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'end' } });
  assert.deepEqual([at(out, 'hostBoard', 1).set, at(out, 'hostBoard', 1).geminiActive, at(out, 'hostBoard', 2).set, steps[0].set], [true, false, false, { geminiActive: true }]);
});
