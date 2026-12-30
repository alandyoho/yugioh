// Round 59: effects that last while a monster stays, and ones that lend or take away a Summon.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, ownNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { applyLocks, lockedOut } from '../shared/lockdown.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { swapFor } from '../shared/shields.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 58950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const mon = (r, i, side = 'hostBoard') => { const c = r[side].m1[i]; return c.card || c; };
const names = (r, side = 'hostBoard') => r[side].m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const effectsOf = (name) => parseActions(card(name)).effects;
const inPile = (b, pile) => b[pile].map((c) => c.name);
const onST = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);

test('Arcana Force XXI - The World: tails gives the other player the top of their graveyard in their Draw Phase', () => {
  const pile = [off(card('Old')), off(card('Top'))], theirs = board({ graveyard: pile });
  const next = (arcana, turnPlayer = 'kaiba', g = theirs) => {
    const h = board({ m: [card('Arcana Force XXI - The World', { arcana })] });
    return applyTopRules(room(h, g, { turn: 2, phase: 'end', turnPlayer: turnPlayer === 'kaiba' ? 'yugi' : 'kaiba' }), room(h, g, { phase: 'draw', turnPlayer }), 'yugi').guestBoard;
  };
  assert.deepEqual([inPile(next('tails'), 'hand'), inPile(next('tails'), 'graveyard')], [['Top'], ['Old']]);
  assert.deepEqual([next('heads').hand, next('tails', 'yugi').hand], [[], []]);
  const synchro = next('tails', 'kaiba', board({ graveyard: [off(card('Star', { type: 'Synchro Monster' }))] }));
  assert.deepEqual([synchro.hand, synchro.returning.map((x) => [x.pile, x.card.name])], [[], [['extraDeck', 'Star']]]);
  const [, skip] = effectsOf('Arcana Force XXI - The World');
  assert.deepEqual([skip.steps[0].pick.n, skip.steps[1].kind, skip.steps[1].turns], [2, 'skipTurn', [1]]);
});

test('Moon Dance Ritual: negates monsters while its monster stays, then becomes its Xyz Material', () => {
  const xyz = card('Wind Xyz', { type: 'XYZ Monster', frameType: 'xyz', attribute: 'WIND', xyzMaterials: [] }), foe = card('Foe', { user: 'kaiba' });
  const ritual = st('Moon Dance Ritual', { danceWith: xyz.uid, danceTurn: 3 }), h = board({ m: [xyz], s: [ritual] }), g = board({ m: [foe] });
  assert.deepEqual(candidates({ mine: board({ m: [xyz, { ...xyz, uid: 'z', xyzMaterials: [foe] }, foe] }), theirs: g, step: effectsOf('Moon Dance Ritual')[0].steps[0] }).map((c) => c.card.uid), [xyz.uid]);
  assert.equal(mon(applyLocks(room(h, g)), 1, 'guestBoard').negated, 'Moon Dance Ritual');
  assert.ok(!mon(applyLocks(room(board({ s: [ritual] }), g)), 1, 'guestBoard').negated);
  const end = (turn) => applyTopRules(room(h, g, { turn, phase: 'main2' }), room(h, g, { turn, phase: 'end' }), 'yugi').hostBoard;
  assert.deepEqual([onST(end(3)).length, mon({ hostBoard: end(3) }, 1).xyzMaterials.map((c) => c.name)], [0, ['Moon Dance Ritual']]);
  assert.equal(onST(end(4)).length, 1);
  const quiet = board({ m: [{ ...foe, negated: 'Moon Dance Ritual' }] });
  assert.equal(mon(applyTopRules(room(h, quiet, { phase: 'main2' }), room(h, quiet, { phase: 'end' }), 'yugi'), 1, 'guestBoard').negated, undefined);
  const left = applyTopRules(room(h, g), room(board({ s: [ritual], graveyard: [off(xyz)] }), g), 'kaiba').hostBoard;
  assert.deepEqual([onST(left).length, inPile(left, 'graveyard')], [0, ['Wind Xyz', 'Moon Dance Ritual']]);
});

test('Xyz Encore: only what was attached comes back, 1 Level lower', () => {
  const a = off(card('A', { user: 'kaiba' })), other = off(card('Other', { user: 'kaiba' })), xyz = card('Xyz', { type: 'XYZ Monster', frameType: 'xyz', user: 'kaiba', xyzMaterials: [a] });
  const [back, raise] = effectsOf('Xyz Encore')[0].steps, mine = board(), g = board({ m: [xyz], graveyard: [other] });
  const pick = candidates({ mine, theirs: g, step: back })[0], one = run(back, mine, g, [pick]);
  assert.deepEqual([one.moved, inPile(one.theirs, 'graveyard').sort()], [1, ['A', 'Other']]);
  const step = withCount(raise, mine, [pick], 1, null, { theirs: one.theirs, turn: 3 }), picks = candidates({ mine, theirs: one.theirs, step });
  assert.deepEqual(picks.map((p) => p.card.name), ['A']);
  const c = mon({ hostBoard: run(step, mine, one.theirs, picks).theirs }, 1);
  assert.deepEqual([c.name, c.levelNow, c.defensePosition, c.set], ['A', 3, true, false]);
});

test('Bubble Crash: each player goes down to 5 cards', () => {
  const hand = (n) => Array.from({ length: n }, (_, i) => off(card(`H${i}`))), [e] = effectsOf('Bubble Crash');
  const full = board({ m: [card('M')], s: [st('T')], hand: hand(5) }), few = board({ hand: hand(3) }), self = st('Bubble Crash');
  const n = (step, mine, theirs) => withCount(step, mine, [], 0, null, { theirs, turn: 3 }).pick.n;
  assert.deepEqual([n(e.steps[0], full, few), n(e.steps[1], full, few), n(e.steps[1], few, full)], [2, 0, 2]);
  const own = withCount(e.steps[0], { ...full, st: board({ s: [st('T'), self] }).st }, [], 0, null, { theirs: few, turn: 3, self });
  assert.equal(own.pick.n, 2);
  assert.match(ownNeedsProblem(e, few, self, { turn: 3 }, few), /6 or more/);
  assert.equal(ownNeedsProblem(e, few, self, { turn: 3 }, full), null);
});

test('Force Resonator: no targeting monsters while the chosen monster attacks', () => {
  const m = card('Attacker', { forceTurn: 3 }), h = board({ m: [m] }), pa = { by: 'yugi', attackerIndex: 1, attackerUid: m.uid, attackerId: m.id };
  const trap = (desc) => st('T', { desc }), n = (user, desc, duel) => topLockProblems(room(h, board(), { phase: 'battle', ...duel }), user, { kind: 'activate', card: trap(desc) }).length;
  const aim = 'Target 1 face-up monster on the field; destroy it.';
  assert.deepEqual([n('kaiba', aim, { pendingAttack: pa }), n('kaiba', 'Destroy all monsters.', { pendingAttack: pa }), n('yugi', aim, { pendingAttack: pa }), n('kaiba', aim, {}), n('kaiba', aim, { pendingAttack: pa, turn: 4 })], [1, 0, 0, 0, 0]);
});

test('Sinister Yorishiro: 1 Fiend a turn without Tributing, and it goes in place of one', () => {
  const y = st('Sinister Yorishiro'), fiend = (more = {}) => card('Fiend', { race: 'Fiend', level: 7, ...more }), h = board({ s: [y] });
  const less = (c, b = h) => fewerTributes(room(b, board()), c, 'hostBoard');
  assert.deepEqual([less(fiend()), less(card('Warrior', { level: 7 })), less(fiend({ level: 4 })), less(fiend(), board({ s: [{ ...y, yoriTurn: 3 }] })), less(fiend(), board({ s: [{ ...y, yoriTurn: 2 }] }))], [3, 0, 0, 0, 3]);
  const after = (more) => onST(applyTopRules(room(h, board()), room(board({ m: [fiend({ summonedTurn: 3, ...more })], s: [y] }), board()), 'yugi').hostBoard)[0].yoriTurn;
  assert.deepEqual([after({}), after({ specialSummoned: true }), after({ tributes: [card('T')] })], [3, undefined, undefined]);
  const swap = (c, x) => swapFor({ hostBoard: board({ m: [c], s: [y] }), guestBoard: board() }, { board: 'hostBoard', zone: 'monsters', index: 1 }, c, 'effect', x);
  assert.deepEqual([!!swap(fiend(), { count: 1 }), !!swap(fiend(), { count: 2 }), !!swap(fiend({ specialSummoned: true }), { count: 1 })], [true, false, false]);
});

test('Amplifier: Jinzo leaves its own player\'s Traps alone', () => {
  const j = card('Jinzo'), amp = st('Amplifier', { type: 'Spell Card', race: 'Equip', equippedTo: { id: j.id, uid: j.uid } }), own = st('Own'), foe = st('Foe', { user: 'kaiba' });
  const look = (s) => { const r = applyLocks(room(board({ m: [j], s }), board({ s: [foe] }))); return [!!onST(r.hostBoard).find((c) => c.name === 'Own').negated, !!onST(r.guestBoard)[0].negated, !!lockedOut(r, own), !!lockedOut(r, foe)]; };
  assert.deepEqual([look([own, amp]), look([own])], [[false, true, false, true], [true, true, true, true]]);
});

test('Maiden of the Aqua is "Umi" until a Field Spell is face-up', () => {
  const m = card('Maiden of the Aqua'), is = (g, c = m) => { const h = board({ m: [c] }), r = applyTopRules(room(h, g), room(h, g), 'yugi'); return matchesFilter(mon(r, 1), { names: ['Umi'] }); };
  const field = st('Forest', { type: 'Spell Card', race: 'Field', user: 'kaiba' });
  assert.deepEqual([is(board()), is(board({ s: [field] }), { ...m, asUmi: true }), is(board(), { ...m, set: true })], [true, false, false]);
});
