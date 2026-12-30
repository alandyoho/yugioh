// Round 41: Seito, Crystal Chrononaut, Scramble!!, Extra Veiler, Soul Drain Dragon, Psychic Reactor, Crop Circles, Tribalrivals.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, boardNeedsProblem } from '../shared/card-actions.js';
import { applyTopRules } from '../shared/top-rules.js';
import { summonProblems } from '../shared/restrictions.js';
import { shieldFor } from '../shared/shields.js';
import { findTriggers } from '../shared/triggers.js';

let id = 40950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const clash = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });





const names = (list) => list.map((x) => x.card.name);
const hit = (r, b, n) => ({ ...r, [b]: { ...r[b], lifePoints: r[b].lifePoints - n } });
const duelOf = (a, d) => ({ by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: d.id, targetUid: d.uid, status: 'declared' });

test('Extra Veiler: their effect damage goes to them, not battle damage or your own', () => {
  const r = lpBoth(room(board(), board(), { locks: [{ by: 'yugi', turn: 3, kind: 'veiler', source: 'Extra Veiler' }] }));
  const lps = (x) => [x.hostBoard.lifePoints, x.guestBoard.lifePoints];
  assert.deepEqual(lps(applyTopRules(r, hit(r, 'hostBoard', 800), 'kaiba')), [8000, 7200]);
  assert.deepEqual(lps(applyTopRules(r, hit(r, 'hostBoard', 800), 'yugi')), [7200, 8000]);
});

test('Extra Veiler: offered from the hand when they Special Summon', () => {
  const v = card('Extra Veiler', { exists: false });
  const go = (specialSummoned) => {
    const x = card('New', { user: 'kaiba', specialSummoned, summonedTurn: 3 });
    const before = lpBoth(room(board({ hand: [v] }), board({ hand: [{ ...x, exists: false }] }), { turnPlayer: 'kaiba' }));
    const after = { ...before, guestBoard: { ...board({ m: [x] }), lifePoints: 8000 }, duel: { ...before.duel, ...(specialSummoned ? {} : { normalSummon: { by: 'kaiba', turn: 3, id: x.id, uid: x.uid, name: 'New' } }) } };
    return names(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }));
  };
  assert.deepEqual([go(true), go(false)], [['Extra Veiler'], []]);
});

test('Soul Drain Dragon: ATK from the LP difference, and who can Summon it', () => {
  const s = effectsOf('Soul Drain Dragon')[0].steps[0], low = { ...board(), lifePoints: 3000 }, high = { ...board(), lifePoints: 7500 };
  assert.equal(withCount(s, low, [], 0, null, { theirs: high, turn: 3 }).atk, 4500);
  const dragon = card('Soul Drain Dragon', { exists: false, desc: "Cannot be Normal Summoned/Set. Must be Special Summoned by a Dragon-Type Xyz Monster's effect in your possession, and cannot be Special Summoned by other ways." });
  const xyz = (race) => board({ m: [card('Host', { type: 'XYZ Monster', frameType: 'xyz', race })] });
  const why = (mine, by) => summonProblems(dragon, { how: 'special', from: 'deck', boards: [mine, board()], duel: { turn: 3 }, username: 'yugi', by }).length > 0;
  assert.deepEqual([why(xyz('Dragon'), 'Host'), why(xyz('Fiend'), 'Host'), why(xyz('Dragon'), 'Monster Reborn')], [false, true, true]);
});

test('Psychic Reactor: both monsters are banished after the battle', () => {
  const p = card('Psy', { reactorTurn: 3 }), foe = card('Foe', { user: 'kaiba' });
  const before = lpBoth(room(board({ m: [p] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: duelOf(p, foe) }));
  const after = applyTopRules(before, { ...before, hostBoard: { ...before.hostBoard, m1: board().m1, graveyard: [{ ...p, exists: false }] }, duel: { ...before.duel, pendingAttack: null } }, 'yugi');
  const piles = ['hostBoard', 'guestBoard'].map((b) => [(after[b].graveyard || []).length, (after[b].banishedZone || []).map((c) => c.name)]);
  assert.deepEqual(piles, [[0, ['Psy']], [0, ['Foe']]]);
});

test('Xyz Tribalrivals: needs 2 materials', () => {
  const go = (n) => {
    const x = card('X', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: Array.from({ length: n }, (_, i) => card(`m${i}`)) }), foe = card('Foe', { user: 'kaiba' });
    const before = lpBoth(room(board({ m: [x], s: [trap('Xyz Tribalrivals')] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: duelOf(x, foe) }));
    const after = applyTopRules(before, { ...before, duel: { ...before.duel, pendingAttack: null } }, 'yugi');
    const safe = !!shieldFor(x, { cause: 'effect', zone: 'monsters', own: before.hostBoard, other: before.guestBoard, turn: 3, by: { name: 'Raigeki', type: 'Spell Card' } });
    return [!!slotOf(after, 1, 'guestBoard').exists, safe];
  };
  assert.deepEqual([go(2), go(1)], [[false, true], [true, false]]);
});

test('Scramble!! Scramble!!, Crop Circles', () => {
  const e = effectsOf('Scramble!! Scramble!!')[0], token = () => card('Mecha Phantom Beast Token', { isToken: true });
  const why = (mine, n) => !!boardNeedsProblem(e, board({ m: mine }), board({ m: Array.from({ length: n }, () => card('F')) }), spellCard('Scramble!! Scramble!!'));
  assert.deepEqual([why([token(), token()], 1), why([token(), card('A')], 1), why([card('A')], 2)], [false, true, true]);
  const c = effectsOf('Crop Circles')[0], paid = [card('A', { level: 3 }), card('B', { level: 1 })].map((x, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: x }));
  const step = withCount(c.steps[1], board(), paid, 2, null, { theirs: board(), turn: 3 });
  assert.deepEqual(names(candidates({ mine: board(), theirs: board(), step, mainDeck: [card('Alien 4', { archetype: 'Alien', level: 4 }), card('Alien 3', { archetype: 'Alien', level: 3 })] })), ['Alien 4']);
});
