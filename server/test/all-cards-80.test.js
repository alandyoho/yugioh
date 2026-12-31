import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, effectsUsableFrom } from '../shared/card-actions.js';
import { lockProblems, effectActions } from '../shared/turn-locks.js';
import { applyRoomRules } from '../src/rules.js';
let id = 79950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
import { standIns, standInProblem, useStandIns } from '../shared/xyz.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { lockedOut } from '../shared/lockdown.js';
import { simpleAttackProblems } from '../shared/simple-rules.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { countersOf } from '../shared/counters.js';
import { spellTrapProof } from '../shared/restrictions.js';
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);

test('Clear World: FIRE burns, WATER and EARTH ask, on either side of the field', () => {
  const world = real('Clear World', { user: 'kaiba' });
  const end = room(board({ m: [card('Fire', { attribute: 'FIRE' }), card('Water', { attribute: 'WATER' })], hand: [card('A')] }), board({ s: [world] }), { phase: 'main2' });
  const after = go(end, (r) => { r.duel.phase = 'end'; });
  assert.equal(after.hostBoard.lifePoints, 7000);
  const [t] = findTriggers(end, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Clear World');
  assert.deepEqual(t.effect.steps[0].pick.from, ['hand']);
  assert.equal(findTriggers(end, after, { me: 'kaiba', board: 'guestBoard' }).filter((x) => x.effect.trigger === 'followUp').length, 0);
  const draw = room(board({ m: [card('Rock', { defensePosition: true }), card('Up')] }), board({ s: [world] }), { phase: 'draw' });
  const stand = go(draw, (r) => { r.duel.phase = 'standby'; });
  assert.deepEqual(findTriggers(draw, stand, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Clear World').map((x) => x.effect.steps[0].destroy), [true]);
});
test('Clear World: DARK stops attacks with 2 monsters, WIND charges for Spells, Clear Vice Dragon is spared', () => {
  const world = real('Clear World', { user: 'kaiba' }), dark = card('Dark', { attribute: 'DARK' }), theirs = board({ s: [world] });
  const why = (m) => simpleAttackProblems(m[0], { mine: board({ m }), theirs, attackerIndex: 1, turn: 3, duel: { turn: 3 } }).filter((x) => /Clear World/.test(x)).length;
  assert.deepEqual([why([dark]), why([dark, card('B')]), why([dark, real('Clear Vice Dragon')])], [0, 1, 0]);
  const pot = real('Pot of Greed'), before = room(board({ m: [card('Wind', { attribute: 'WIND' })], hand: [pot] }), theirs);
  const after = go(before, (r) => { r.hostBoard.hand = []; r.hostBoard.st[1] = pot; });
  assert.equal(after.hostBoard.lifePoints, 7500);
  // From being Set: announced, then turned face-up: paid for once.
  const set = room(board({ m: [card('Wind', { attribute: 'WIND' })], s: [{ ...pot, set: true, setTurn: 1 }] }), theirs);
  const announced = go(set, (r) => { r.duel.pendingActivation = { by: 'yugi', board: 'hostBoard', kind: 'spell', zone: 'spelltraps', index: 1, id: pot.id, uid: pot.uid, name: pot.name, at: 5 }; });
  const shown = go(announced, (r) => { r.hostBoard.st[1].set = false; });
  assert.deepEqual([announced.hostBoard.lifePoints, shown.hostBoard.lifePoints], [7500, 7500]);
  const poor = structuredClone(before); poor.hostBoard.lifePoints = 400;
  assert.match(lockedOut(poor, pot), /Clear World/);
  assert.equal(lockedOut(before, pot), null);
});
test("Clear Vice Dragon attacks with twice the target's ATK", () => {
  const vice = real('Clear Vice Dragon'), foe = K('Foe', { atk: 1500 });
  const battle = (by) => battleStats(room(board({ m: [vice] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: by }), by === 'yugi' ? { attackerBoard: 'hostBoard', defenderBoard: 'guestBoard', attackerIndex: 1, targetIndex: 1 } : { attackerBoard: 'guestBoard', defenderBoard: 'hostBoard', attackerIndex: 1, targetIndex: 1 });
  assert.equal(battle('yugi').attacker.atk, 3000);
  assert.equal(battle('kaiba').target.atk, 0);
});
test('Rising Sun Slash: a counter and 500 ATK for each negated attack', () => {
  const utopia = real('Number 39: Utopia'), slash = real('Rising Sun Slash', { equippedTo: { board: 'hostBoard', index: 1, id: utopia.id, uid: utopia.uid } }), foe = K('Foe');
  const before = room(board({ m: [utopia], s: [slash] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: utopia.id, targetUid: utopia.uid } });
  const after = go(before, (r) => { r.duel.pendingAttack = null; r.duel.event = { by: 'yugi', kind: 'stopped' }; });
  assert.equal(countersOf(S(after.hostBoard)[0], 'Rising Sun'), 1);
  assert.equal(currentStats(after, 'hostBoard', 1).atk, 3000);
  assert.equal(countersOf(S(go(before, (r) => { r.duel.pendingAttack = null; r.duel.event = { by: 'kaiba', kind: 'cancelled' }; }).hostBoard)[0], 'Rising Sun'), 0);
  assert.equal(spellTrapProof(slash, []), true);
});
test('Freezadon, Xyz Override and Rising Sun Slash each stand in for a material', () => {
  const xyz = real('Number 39: Utopia', { xyzMaterials: [card('Own')] }), ice = real('Number 19: Freezadon', { xyzMaterials: [card('Ice'), card('Ice 2')] });
  const slash = real('Rising Sun Slash', { equippedTo: { board: 'hostBoard', index: 1, id: xyz.id, uid: xyz.uid } }), field = real('Xyz Override', { user: 'kaiba' });
  const mine = board({ m: [xyz, ice], s: [slash], hand: [card('H1'), card('H2')] }), theirs = board({ s: [field] }), who = { index: 1, me: 'yugi', turn: 3 };
  const list = standIns({ mine, theirs, ...who });
  assert.deepEqual(list.map((x) => x.kind), ['equip', 'freezadon', 'freezadon', 'override', 'override']);
  assert.match(standInProblem(list.slice(1, 3)), /Freezadon/);
  assert.match(standInProblem(list.slice(3)), /Override/);
  const paid = useStandIns({ mine, theirs, used: [list[0], list[2], list[3]], me: 'yugi', turn: 3 });
  assert.deepEqual([paid.mine.graveyard.map((c) => c.name), paid.mine.hand.map((c) => c.name), paid.mine.banishedZone.map((c) => c.name)], [['Rising Sun Slash', 'Ice 2'], ['H2'], ['H1']]);
  assert.deepEqual(standIns({ ...paid, ...who }), []);
  assert.deepEqual(standIns({ ...paid, ...who, turn: 4 }).map((x) => x.kind), ['freezadon', 'override']);
});
test('Muko answers a draw, and the cards drawn are discarded once that effect is over', () => {
  const muko = K('Muko', { ...real('Muko'), user: 'kaiba', set: true, setTurn: 1 }), pot = real('Pot of Greed'), hole = real('Dark Hole');
  const pend = (c) => ({ by: 'yugi', board: 'hostBoard', kind: 'spell', zone: 'spelltraps', index: 1, id: c.id, uid: c.uid, name: c.name });
  const offered = (c) => { const r = room(board({ s: [c] }), board({ s: [muko] })); return findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: pend(c), room: r }).map((o) => o.card.name); };
  assert.deepEqual([offered(pot), offered(hole)], [['Muko'], []]);
  const [a, b, kept] = [card('A'), card('B'), card('Kept')];
  const before = room(board({ s: [pot], hand: [kept] }), board(), { locks: [{ by: 'kaiba', turn: 3, kind: 'muko', user: 'yugi', name: 'Pot of Greed', ids: [] }] });
  const drew = go(before, (r) => { r.hostBoard.hand.push(a, b); r.duel.drew = { n: 1, turn: 3, by: 'yugi', how: 'effect', ids: [a.id, b.id], uids: [a.uid, b.uid] }; });
  assert.equal(drew.hostBoard.hand.length, 3);
  const over = go(drew, (r) => { r.duel.event = { by: 'yugi', kind: 'effect', name: 'Pot of Greed', steps: ['Draw 2 cards'] }; });
  assert.deepEqual([over.hostBoard.hand.map((c) => c.name), over.hostBoard.graveyard.map((c) => c.name), over.duel.locks.length], [['Kept'], ['A', 'B'], 0]);
});
