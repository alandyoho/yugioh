// Round 50: monsters Set as Spells, equips that let a monster attack again, and locks that end with their card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, withCount, matchesFilter, ownNeedsProblem } from '../shared/card-actions.js';
import { shieldFor } from '../shared/shields.js';
import { attackProblems } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyLeftStamps } from '../shared/revivals.js';
import { applyTopRules } from '../shared/top-rules.js';
let id = 49950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const xyz = (name, n) => card(name, { frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: Array.from({ length: n }, () => card('M', { exists: false })) });

test('Silver Sentinel and Toy Magician: back in the End Phase only if the opponent destroyed it while Set', () => {
  const go = (name, left) => phaseOf(board({ graveyard: [card(name, { exists: false, destroyedTurn: 3, left: { turn: 3, to: 'graveyard', from: 'field', st: true, faceUp: false, side: 'hostBoard', by: 'kaiba', ...left } })] }), board(), name).length;
  for (const name of ['Silver Sentinel', 'Toy Magician']) assert.deepEqual([go(name, {}), go(name, { by: 'yugi' }), go(name, { st: undefined }), go(name, { turn: 2 })], [1, 0, 0, 0], name);
});

test('Spellbreaker of the Ice Barrier: the lock goes with it', () => {
  const b = card('Spellbreaker of the Ice Barrier'), locks = [{ both: true, by: 'yugi', turn: 4, kind: 'noSpells', source: b.name }, { by: 'yugi', turn: 4, kind: 'noTraps', source: 'Other' }];
  const before = room(board({ m: [b] }), board(), { locks });
  assert.equal(applyTopRules(before, { ...before }, 'yugi').duel.locks.length, 2);
  assert.deepEqual(applyTopRules(before, room(board({ graveyard: [off(b)] }), board(), { locks }), 'yugi').duel.locks.map((l) => l.source), ['Other']);
});

test('Star Seraph Sentry: half battle damage only after all its materials saved it', () => {
  const s = xyz('Number 102: Star Seraph Sentry', 3), before = room(board({ m: [s] }), board()), go = (n, writer) => ((applyTopRules(before, room(board({ m: [{ ...s, xyzMaterials: s.xyzMaterials.slice(0, n) }] }), board()), writer).duel.locks) || []).map((l) => [l.kind, l.by]);
  assert.deepEqual([go(0, 'kaiba'), go(2, 'yugi')], [[['halfBattle', 'kaiba']], []]);
});

test('Alien Hypno: an A-Counter off each monster it took, and the last one destroys it', () => {
  const h = card('Alien Hypno', { geminiActive: true }), a = card('A', { aCounter: true, counters: 2, controlTaken: true, controlWhile: h.uid, user: 'kaiba' }), b = card('B', { aCounter: true, counters: 1, controlTaken: true, controlWhile: h.uid, user: 'kaiba' });
  const go = (phase, turnPlayer) => { const before = room(board({ m: [h, a, b] }), board(), { phase: 'main2', turnPlayer }); const r = applyTopRules(before, { ...before, duel: { ...before.duel, phase } }, 'yugi'); return [at(r, 2).counters, at(r, 3).exists, r.guestBoard.graveyard.length]; };
  assert.deepEqual([go('end', 'yugi'), go('end', 'kaiba')], [[1, false, 1], [2, true, 0]]);
});

test('Train Connection: double the original ATK, and nothing else can attack', () => {
  const m = card('A', { atk: 1800 }), o = card('B'), foe = card('F', { user: 'kaiba' }), t = { ...card('Train Connection', { type: 'Spell Card', frameType: 'spell', race: 'Equip', atk: null }), equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid } };
  const mine = board({ m: [m, o], s: [t] }), theirs = board({ m: [foe] }), r = room(mine, theirs, { phase: 'battle' });
  assert.equal(currentStats(r, 'hostBoard', 1).atk, 3600);
  const stop = (a) => attackProblems({ attacker: a, target: foe, mine, theirs, duel: r.duel }).some((p) => /Train Connection/.test(p));
  assert.deepEqual([stop(m), stop(o)], [false, true]);
});

test('Number 43: safe while a Number is equipped to it, and gains what you gained', () => {
  const n = xyz('Number 43: Manipulator of Souls', 1), e = (name) => ({ ...card(name), equipMonster: true, equippedTo: { board: 'hostBoard', index: 1, id: n.id, uid: n.uid } });
  const go = (name) => !!shieldFor(n, { cause: 'battle', zone: 'monsters', own: board({ m: [n], s: [e(name)] }), other: board(), turn: 3 });
  assert.deepEqual([go('Number 39: Utopia'), go('Kuriboh')], [true, false]);
  const step = effectsOf(n.name).find((x) => /gain LP/.test(x.text)).steps[0];
  assert.equal(withCount(step, board(), [], 0, null, { theirs: board(), self: { damage: 1200 }, turn: 3 }).atk, 1200);
});

test('ZW - Leo Arms: only after the equipped monster attacked this turn', () => {
  const go = (attackedTurn) => { const m = card('A', { attackedTurn }), z = { ...xyz('ZW - Leo Arms', 0), equipMonster: true, equippedTo: { id: m.id, uid: m.uid } }; return ownNeedsProblem({ ownNeeds: { hostAttacked: true } }, board({ m: [m], s: [z] }), z, { turn: 3 }, board()); };
  assert.deepEqual([!go(3), !go(1)], [true, false]);
});

test('ZS - Vanish Sage: only the monster just banished', () => {
  const a = card('A', { exists: false }), b = card('B', { exists: false });
  const step = effectsOf('ZS - Vanish Sage').find((x) => /banished during/.test(x.text)).steps[1], f = withCount(step, board(), [], 0, null, { theirs: board(), self: { gained: [a.uid] }, turn: 3 }).pick.filter;
  assert.deepEqual([a, b].map((c) => matchesFilter(c, f)), [true, false]);
});

test('Ritual of Destruction: the destroyed monster goes on top of the Deck', () => {
  const r1 = card('R', { type: 'Ritual Effect Monster', frameType: 'ritual' }), foe = card('F', { user: 'kaiba' });
  const pendingAttack = { by: 'yugi', attackerId: r1.id, attackerIndex: 1, attackerName: 'R', targetId: foe.id, targetIndex: 1, status: 'damageStep' };
  const go = (locks) => { const r = applyTopRules(room(board({ m: [r1] }), board({ m: [foe] }), { phase: 'battle', pendingAttack, locks }), room(board({ m: [r1] }), board({ graveyard: [off(foe)] }), { phase: 'battle', locks }), 'yugi'); return [r.guestBoard.graveyard.length, (r.guestBoard.returning || []).map((x) => x.top)]; };
  assert.deepEqual([go([{ by: 'yugi', turn: 3, kind: 'ritualToDeck' }]), go([])], [[0, [true]], [1, []]]);
});

test('Gilford the Legend can equip itself', () => {
  const g = card('Gilford the Legend', { race: 'Warrior' }), step = effectsOf(g.name).find((x) => x.trigger === 'summoned').steps[0];
  const got = candidates({ mine: board({ m: [g, card('A', { race: 'Fiend' })] }), theirs: board(), step, self: { card: g, id: g.id, side: 'mine', zone: 'monsters', index: 1 }, source: g });
  assert.deepEqual(got.map((o) => o.card.name), [g.name]);
});

test('ZS - Vanish Sage: when a monster of yours is banished in the Battle Phase', () => {
  const v = card('ZS - Vanish Sage'), k = card('Kuriboh');
  const go = (phase) => findTriggers(room(board({ m: [v, k] }), board(), { phase }), room(board({ m: [v], banishedZone: [off(k)] }), board(), { phase }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === v.name).length;
  assert.deepEqual([go('battle'), go('main1')], [1, 0]);
});

test('Which row of the field a card left is noted, so Dark Necrofear and the monsters Set as Spells know', () => {
  const s = card('Silver Sentinel', { set: true }), d = card('Dark Necrofear');
  const r = applyLeftStamps(room(board({ m: [d], s: [s] }), board()), 'kaiba', room(board({ graveyard: [off(d, { destroyedTurn: 3 }), off(s, { destroyedTurn: 3 })] }), board()));
  assert.deepEqual(r.hostBoard.graveyard.map((c) => !!c.left.st), [false, true]);
  for (const name of [s.name, d.name]) assert.equal(phaseOf(r.hostBoard, board({ m: [card('F', { user: 'kaiba' })] }), name).length, 1, name);
});

test('A monster in the Spell & Trap Zone can be chosen as a Spell', () => {
  const s = card('Silver Sentinel', { set: true, user: 'kaiba' }), e = card('Kuriboh', { equipMonster: true, equippedTo: { index: 1 }, user: 'kaiba' }), theirs = board({ m: [card('F')], s: [s, e] });
  const go = (filter) => candidates({ mine: board(), theirs, step: { do: 'move', to: 'graveyard', pick: { from: ['spelltraps'], side: 'either', filter, n: 1 } } }).map((o) => o.card.name);
  assert.deepEqual([go({ kind: 'spelltrap' }), go({ kind: 'spell', sub: 'Equip' }), go({ kind: 'trap' }), go({ kind: 'monster' })], [['Silver Sentinel', 'Kuriboh'], ['Kuriboh'], [], ['Silver Sentinel', 'Kuriboh']]);
});
