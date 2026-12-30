// Batch 80, and card texts that spell a name differently from the card itself.
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseActions, candidates, matchesFilter, withCount } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';

let id = 27950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };

test('A name spelled another way in a text still finds the card', () => {
  const chick = card("Black Dragon's Chick", { desc: 'You can send this face-up card you control to the Graveyard; Special Summon 1 "Red-Eyes B. Dragon" from your hand.' });
  const hand = [card('Red-Eyes Black Dragon', GONE), card('Red-Eyes Black Metal Dragon', GONE)], step = effectsOf(chick)[0].steps[1];
  assert.deepEqual(candidates({ mine: board({ m: [chick], hand }), theirs: board(), step }).map((o) => o.card.name), ['Red-Eyes Black Dragon']);
  assert.deepEqual(['Gamma the Magnet Warrior', 'Alpha The Magnet Warrior'].map((name) => matchesFilter(card(name), { kind: 'monster', names: ['Gamma The Magnet Warrior'] })), [true, false]);
});
const picked = (c) => [{ card: c, side: 'mine', zone: 'monsters', index: 1 }];
test('Battle Waltz and Star Siphon: the Token takes the current values', () => {
  const s = card('Syn', { type: 'Synchro Monster', frameType: 'synchro', race: 'Dragon', attribute: 'WIND', level: 8, levelNow: 6, atk: 2500, def: 2000, gained: { atk: 500, def: 0 } }), mine = board({ m: [s] });
  const tok = (name) => withCount(effectsOf(card(name, { type: 'Spell Card' }))[0].steps[1], mine, picked(s), 0, null, { theirs: board() }).token;
  const w = tok('Battle Waltz'), p = tok('Star Siphon');
  assert.deepEqual([w.race, w.attribute, w.level, w.atk, w.def, p.level, p.atk], ['Dragon', 'WIND', 6, 3000, 2000, 6, 0]);
});
test('Illusory Snatcher: prompts on your Tribute Summon and takes its Type and Attribute', () => {
  const c = card('Illusory Snatcher', GONE), t = card('Boss', { race: 'Dragon', attribute: 'WIND', level: 7, tributes: [{ name: 'A' }], summonedTurn: 3 }), before = room(board({ hand: [c, { ...t, exists: false }] }), board());
  const asks = (more) => findTriggers(before, room(board({ hand: [c], m: [{ ...t, ...more }] }), board()), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === c.name).length;
  assert.deepEqual([asks({}), asks({ tributes: undefined })], [1, 0]);
  assert.deepEqual(withCount(effectsOf(c)[0].steps[2], board({ m: [t] }), picked(t), 1, null, { theirs: board() }).set.kindNow, { race: 'Dragon', attribute: 'WIND' });
});
test('Broken Blocker: only a Defense Position monster with more DEF than ATK, destroyed by battle', () => {
  const trap = card('Broken Blocker', { type: 'Trap Card', race: 'Normal', set: true, setTurn: 1 }), foe = card('Foe', { user: 'kaiba' });
  const asks = (more) => { const w = card('Wall', { atk: 500, def: 2000, defensePosition: true, ...more }), at = { by: 'kaiba', status: 'declared', attackerId: foe.uid, attackerIndex: 1, targetId: w.uid, targetIndex: 1 };
    const before = room(board({ m: [w], s: [trap] }), board({ m: [foe] }), { turnPlayer: 'kaiba', phase: 'battle', pendingAttack: at });
    return findTriggers(before, { ...before, hostBoard: board({ s: [trap], graveyard: [{ ...w, exists: false }] }), duel: { ...before.duel, pendingAttack: null } }, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === trap.name).length; };
  assert.deepEqual([asks({}), asks({ defensePosition: false }), asks({ atk: 2400 })], [1, 0, 0]);
});
test('Flint Missile: only a monster equipped with Flint', () => {
  const a = card('A', { user: 'kaiba' }), b = card('B', { user: 'kaiba' }), eq = (name, to) => card(name, { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'guestBoard', index: 1, id: to.id, uid: to.uid } });
  const mine = board({ s: [eq('Flint', a), eq('Axe', b)] }), theirs = board({ m: [a, b] });
  assert.deepEqual(candidates({ mine, theirs, step: withCount(effectsOf(card('Flint Missile', { type: 'Spell Card' }))[0].steps[0], mine, [], 0, null, { theirs }) }).map((o) => o.card.name), ['A']);
});
