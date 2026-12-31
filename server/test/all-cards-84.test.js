import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 83950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });

import { clashBattle } from '../shared/attack-responses.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { swapFor, applySwap } from '../shared/shields.js';
import { topLockProblems, picksArcana } from '../shared/top-rules.js';
import { copyKey } from '../shared/copies.js';

const toss = (n, run1) => { const was = Math.random; Math.random = () => n; try { return run1(); } finally { Math.random = was; } };
const spellAt = (c, index = 1) => ({ ...c, zone: 'spelltraps', side: 'mine', index, card: c });
const attack = (a, t, by = 'kaiba') => ({ by, status: 'declared', attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, attackerName: a.name, targetIndex: 1, targetId: t.id, targetUid: t.uid, targetName: t.name });

test('Ancient Lamp, attacked face-down: the attacker battles another monster of its own side', () => {
  const lamp = real('Ancient Lamp', { set: true, defensePosition: true }), a = K('Attacker', { atk: 2000 }), b = K('Bystander', { atk: 1500 });
  const r = (l, foes) => room(board({ m: [l] }), board({ m: foes }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: attack(a, l) });
  const [o] = damageStepOptions(r(lamp, [a, b]), 'defender');
  assert.equal(o.trick.effect.steps[0].do, 'clash');
  assert.deepEqual([damageStepOptions(r({ ...lamp, set: false }, [a, b]), 'defender').length, damageStepOptions(r(lamp, [a]), 'defender').length], [0, 0]);
  const fight = (foe) => { const x = r(lamp, [a, foe]); return clashBattle({ mine: x.hostBoard, theirs: x.guestBoard, duel: x.duel, stat: (i) => x.guestBoard.m1[i], me: 'yugi', chosen: 2 }); };
  const won = fight(b), wall = fight(K('Wall', { def: 2500, set: true, defensePosition: true }));
  assert.deepEqual([won.names, won.hurt, won.theirs.lifePoints, won.theirs.graveyard.length], [['Bystander'], 500, 7500, 1]);
  assert.deepEqual([M(won.mine)[0].set, M(won.mine)[0].defensePosition], [false, true]);
  assert.deepEqual([wall.names, wall.hurt, wall.theirs.m1[2].set, wall.theirs.lifePoints], [[], 500, false, 7500]);
});
test('Spell Chronicle: the hand and 5 Spells/Traps, the opponent chooses, and 500 for each left', () => {
  const sc = real('Spell Chronicle'), S1 = (n) => card(n, { type: 'Spell Card', race: 'Normal', exists: false });
  const [first, second] = parseActions(sc).effects, self = spellAt(sc);
  let mine = board({ s: [sc], hand: [card('H1'), card('H2')] });
  const hand = candidates({ mine, theirs: board(), step: first.steps[0], self });
  mine = run(first.steps[0], { mine, picks: hand, self }).mine;
  assert.deepEqual([mine.hand.length, mine.graveyard.length], [0, 2]);
  const deck = [1, 2, 3, 4, 5, 6].map((n) => S1(`D${n}`));
  const found = candidates({ mine, theirs: board(), mainDeck: [...deck, card('Mon')], step: first.steps[1], self });
  assert.deepEqual([found.length, first.steps[1].pick.n], [6, 5]);
  mine = run(first.steps[1], { mine, picks: found.slice(0, 5).map((o) => ({ ...o, zone: 'taken' })), self }).mine;
  assert.deepEqual(mine.banishedZone.map((c) => c.banishedFor), Array(5).fill(copyKey(sc)));
  // The other player picks: from their side, the banished cards are "theirs".
  const asked = withCount(second.steps[1], mine, [], 0, null, { theirs: board(), self, turn: 3 }).step;
  const other = { ...mine, banishedZone: [...mine.banishedZone, S1('Unrelated')] };
  const theirs = candidates({ mine: board(), theirs: other, step: asked, self: null });
  assert.equal(theirs.length, 5);
  const given = applyStep({ mine: board(), theirs: other, step: asked, picks: [theirs[0]], self: null, me: 'kaiba', opponent: 'yugi', turn: 3, boardNames: { mine: 'guestBoard', theirs: 'hostBoard' } });
  assert.deepEqual([given.theirs.hand.map((c) => c.name), given.mine.hand.length, given.theirs.banishedZone.length], [['D1'], 0, 5]);
  const after = go(room(given.theirs, board()), (x) => { x.hostBoard.st[1] = { exists: false }; x.hostBoard.graveyard.push({ ...sc, exists: false }); }, 'kaiba');
  assert.equal(after.hostBoard.lifePoints, 6000);
});
test('Brain Research Lab: a counter for the extra Normal Summon, 1000 for each when it leaves', () => {
  const lab = real('Brain Research Lab'), first = card('First'), psy = card('Psy', { race: 'Psychic' }), plain = card('Other');
  const before = (more = {}) => room(board({ m: [first], s: [{ ...lab, ...more }], hand: [psy, plain] }), board(), { normalSummon: { turn: 3, by: 'yugi', name: 'First', count: 1 } });
  const summon2 = (c) => S(go(before(), (r) => { r.hostBoard.m1[2] = c; r.hostBoard.hand = r.hostBoard.hand.filter((x) => x.id !== c.id); r.duel.normalSummon = { turn: 3, by: 'yugi', name: c.name, count: 2 }; }).hostBoard)[0];
  assert.deepEqual([summon2(psy).counters, summon2(plain).counters || 0], [1, 0]);
  // As the phone does: the monster in one write, the record of the Summon in the next.
  const placed = go(before(), (r) => { r.hostBoard.m1[2] = psy; r.hostBoard.hand = [plain]; });
  assert.equal(S(placed.hostBoard)[0].counters || 0, 0);
  assert.equal(S(go(placed, (r) => { r.duel.normalSummon = { turn: 3, by: 'yugi', name: 'Psy', count: 2 }; }).hostBoard)[0].counters, 1);
  const leave = (c) => go(before(c), (r) => { r.hostBoard.st[1] = { exists: false }; r.hostBoard.graveyard.push({ ...lab, exists: false }); }).hostBoard.lifePoints;
  assert.deepEqual([leave(summon2(psy)), leave({ ...summon2(psy), counters: 3 }), leave({})], [7000, 5000, 8000]);
});
test('Light Barrier: its coin, the choice for "Arcana Force" monsters and the LP for a kill', () => {
  const lb = real('Light Barrier'), af = real('Arcana Force EX - The Dark Ruler', { arcana: 'heads' }), foe = K('Foe', { atk: 1800 });
  const standby = (n, turnPlayer = 'yugi') => toss(n, () => S(go(room(board({ s: [lb] }), board(), { phase: 'draw', turnPlayer }), (r) => { r.duel.phase = 'standby'; }).hostBoard)[0].barrierOff);
  assert.deepEqual([standby(0.1), standby(0.9), standby(0.1, 'kaiba')], [true, false, undefined]);
  const b = (more) => board({ s: [{ ...lb, ...more }] });
  assert.deepEqual([picksArcana(af, b()), picksArcana(af, b({ barrierOff: true })), picksArcana(card('X'), b()), picksArcana(af, board())], [true, false, false, false]);
  const kill = (more) => go(room({ ...b(more), m1: board({ m: [af] }).m1 }, board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(af, foe, 'yugi') }), (r) => { r.duel.pendingAttack = null; r.guestBoard.m1[1] = { exists: false }; r.guestBoard.graveyard = [{ ...foe, exists: false }]; }).hostBoard.lifePoints;
  assert.deepEqual([kill(), kill({ barrierOff: true })], [9800, 8000]);
});
test('Vicious Claw goes back to the hand, then destroys, burns and leaves an Evil Token', () => {
  const host = card('Host', { atk: 1000 }), foe = K('Foe', { atk: 2000 }), third = K('Third');
  const claw = real('Vicious Claw', { equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } });
  const before = room(board({ m: [host], s: [claw] }), board({ m: [foe, third] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: attack(foe, host) });
  assert.equal(currentStats(before, 'hostBoard', 1).atk, 1300);
  const where = { board: 'hostBoard', zone: 'monsters', index: 1 };
  assert.equal(swapFor(before, where, host, 'effect'), null);
  const sub = swapFor({ hostBoard: before.hostBoard, guestBoard: before.guestBoard }, where, host, 'battle');
  const boards = { hostBoard: before.hostBoard, guestBoard: before.guestBoard };
  applySwap(boards, sub.ops, { owners: () => 'hostBoard', leaving: ({ equippedTo, ...c }) => ({ ...c, exists: false }), turn: 3 });
  assert.deepEqual([boards.hostBoard.hand.map((c) => c.name), S(boards.hostBoard).length, boards.hostBoard.graveyard.length], [['Vicious Claw'], 0, 0]);
  const after = go(before, (r) => { Object.assign(r, boards); r.duel.pendingAttack = null; }, 'kaiba');
  const [t] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Vicious Claw');
  assert.deepEqual(t.effect.steps.map((x) => x.do), ['move', 'lp', 'token']);
  const can = candidates({ mine: after.hostBoard, theirs: after.guestBoard, step: t.effect.steps[0], self: null }).map((o) => o.card.name);
  assert.deepEqual(can.sort(), ['Host', 'Third']);
  const tok = run(t.effect.steps[2], { mine: after.hostBoard, theirs: after.guestBoard });
  assert.deepEqual([N(tok.theirs), N(tok.mine)], [['Foe', 'Third', 'Evil Token'], ['Host']]);
  const held = after.hostBoard.hand[0], stops = (x) => topLockProblems(x, 'yugi', { kind: 'activate', card: held }).length;
  assert.deepEqual([stops(after), stops({ ...after, duel: { ...after.duel, turn: 4 } })], [1, 0]);
});
test('Xyz Xtreme !! asks when your Xyz Monster falls in battle, up to its Rank', () => {
  const xx = real('Xyz Xtreme !!', { set: true }), xyz = (n, level, more) => card(n, { type: 'XYZ Monster', frameType: 'xyz', level, ...more });
  const lost = xyz('Lost', 4), foe = K('Foe', { atk: 3000 });
  const before = room(board({ m: [lost], s: [xx] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: attack(foe, lost) });
  const after = go(before, (r) => { r.duel.pendingAttack = null; r.hostBoard.m1[1] = { exists: false }; r.hostBoard.graveyard = [{ ...lost, exists: false }]; }, 'kaiba');
  const [t] = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === xx.name);
  assert.deepEqual(t.effect.steps.map((x) => x.do), ['lp', 'xyzDuel']);
  const extraDeck = [xyz('R3', 3), xyz('R4', 4), xyz('R5', 5), card('Fusion', { type: 'Fusion Monster', frameType: 'fusion' })];
  assert.deepEqual(candidates({ mine: after.hostBoard, theirs: after.guestBoard, extraDeck, step: t.effect.steps[1], self: t.self }).map((o) => o.card.name), ['R3', 'R4']);
});
