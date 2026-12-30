// Batch 79: effects that wait for a battle after the card that made them has left.
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseActions, ownNeedsProblem, candidates, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
import { laterEntry } from '../shared/later.js';

let id = 26950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const effectsOf = (c) => parseActions(c).effects;
const GONE = { exists: false };
const names = (b) => b.m1.map((s) => s.card || s).filter((c) => c && c.exists).map((c) => c.name);

test('The Secret of the Bandit: prompts from the graveyard when the chosen monster does battle damage this turn', () => {
  const spell = card('The Secret of the Bandit', { type: 'Spell Card', race: 'Normal', ...GONE });
  const asks = (mark, turn) => {
    const a = card('Attacker', mark ? { watchedBy: spell.uid, watchedTurn: turn } : {});
    const before = room(board({ m: [a], graveyard: [spell] }), board(), { phase: 'battle', pendingAttack: { by: 'yugi', status: 'declared', attackerId: a.uid, attackerIndex: 1, attackerName: 'Attacker', targetId: null, targetIndex: null } });
    const after = { ...before, guestBoard: { ...before.guestBoard, lifePoints: 6500 }, duel: { ...before.duel, pendingAttack: null } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === spell.name).length;
  };
  assert.deepEqual([asks(true, 3), asks(true, 1), asks(false)], [1, 0, 0]);
});
test('Battle Teleportation: the monster changes sides when the Battle Phase ends', () => {
  const step = effectsOf(card('Battle Teleportation', { type: 'Trap Card' }))[0].steps[1], p = card('Psychic'), before = room(board({ m: [p, card('Ally')] }), board({ m: [card('Foe', { user: 'kaiba' })] }), { phase: 'battle' });
  before.duel.later = [laterEntry(before.duel, step, { me: 'yugi', ids: [p.uid], source: 'Battle Teleportation' })];
  const out = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'main2' } });
  assert.deepEqual([names(out.hostBoard), names(out.guestBoard).sort()], [['Ally'], ['Foe', 'Psychic']]);
});
test('Dark Voltanis: offered from the hand after your own Counter Trap resolves', () => {
  const v = card('Dark Voltanis', GONE), t = (user) => card('Solemn', { type: 'Trap Card', race: 'Counter', user });
  const asks = (user) => { const c = t(user), mineB = user === 'yugi', st = board({ s: [c] }), gy = board({ graveyard: [{ ...c, ...GONE }] }), dark = card('D', { attribute: 'DARK' });
    const mk = (b) => (mineB ? room({ ...b, hand: [v], m1: board({ m: [dark] }).m1 }, board()) : room(board({ m: [dark], hand: [v] }), b));
    return findTriggers(mk(st), mk(gy), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Dark Voltanis').length; };
  assert.deepEqual([asks('yugi'), asks('kaiba')], [1, 0]);
});
test('Gladiator Beast Torax: only when a "Gladiator Beast" card Summoned it', () => {
  const e = effectsOf(card('Gladiator Beast Torax'))[0], ok = (by) => !ownNeedsProblem(e, board(), card('Gladiator Beast Torax', by ? { summonedBy: { name: by } } : {}), { turn: 3 });
  assert.deepEqual([ok('Gladiator Beast Darius'), ok('Monster Reborn'), ok(null)], [true, false, false]);
});
test('"Not a Field Spell": Tornado, Straight Flush, Abrolhos and Counter Gem reach the other Spell & Trap Cards', () => {
  const st = (name, race, type = 'Spell Card') => card(name, { type, race, user: 'kaiba' }), four = [st('Trap', 'Normal', 'Trap Card'), st('Equip', 'Equip'), st('Cont', 'Continuous'), card('Crystal', { user: 'kaiba' })], field = st('Field', 'Field');
  const row = board({ s: [...four, st('Fifth', 'Normal'), field] });
  const reach = (name, own) => { const step = effectsOf(card(name, { type: 'Spell Card' })).flatMap((e) => e.steps).find((x) => x.pick && x.pick.filter.notAnyOf); return candidates({ mine: own ? row : board(), theirs: own ? board() : row, step }).map((o) => o.card.name); };
  const all = ['Trap', 'Equip', 'Cont', 'Crystal', 'Fifth'];
  assert.deepEqual([reach('Tornado'), reach('Straight Flush'), reach('Blackwing - Abrolhos the Megaquake'), reach('Counter Gem', true)], [all, all, all, all]);
  assert.deepEqual([row, board({ s: [four[0], field] })].map((b) => !boardNeedsProblem(effectsOf(card('Tornado', { type: 'Spell Card' }))[0], board(), b, card('Tornado'))), [true, false]);
});
test('Z-ONE: only a Continuous or Field Spell comes back', () => {
  const g = [['C', 'Continuous'], ['F', 'Field'], ['N', 'Normal'], ['Q', 'Quick-Play']].map(([n, race]) => card(n, { type: 'Spell Card', race, ...GONE }));
  assert.deepEqual(candidates({ mine: board({ graveyard: g }), theirs: board(), step: effectsOf(card('Z-ONE', { type: 'Spell Card' }))[0].steps[0] }).map((o) => o.card.name), ['C', 'F']);
});
