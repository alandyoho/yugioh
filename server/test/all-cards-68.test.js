import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { simpleTwice } from '../shared/simple-rules.js';
import { xyzLevelFits } from '../shared/extra-summon.js';
import { grantedOnSummon } from '../shared/xyz-grants.js';
import { ownNeedsProblem, materialNeedsProblem, applyStep } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
import { withCount, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import fs from 'node:fs';
let id = 67950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const now = (mine, i, theirs = board()) => currentStats(room(mine, theirs), 'hostBoard', i);

const trapCard = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const go = (from, change, by = 'kaiba') => { const n = structuredClone(from); change(n); return applyRoomRules(from, n, { by, writer: by }); };
const steps = (name, i = 0) => read(name, i).steps;
const see = (step, mine, theirs, picks = [], last = 0) => withCount(step, mine, picks, last, null, { theirs, self: null, turn: 3 });
const used = (...list) => list.map((name, i) => ({ id: i + 1, name }));

test('Worm Zero gains 500 ATK and its effects by the different names it was Fusion Summoned with', () => {
  const zero = (...list) => real('Worm Zero', { atk: 0, materialsUsed: used(...list) });
  assert.equal(now(board({ m: [zero('Worm A', 'Worm B', 'Worm B')] }), 1).atk, 1000);
  const can = (n) => [0, 1, 2].map((i) => !ownNeedsProblem(read('Worm Zero', i), board(), zero(...Array.from({ length: n }, (_, k) => `Worm ${k}`)), { turn: 3 }));
  assert.deepEqual([can(1), can(2), can(4), can(6)], [[false, false, false], [true, false, false], [true, true, false], [true, true, true]]);
});

test('Star Drawing counts as Level 5 for an Xyz Summon, and gives its draw', () => {
  const star = real('Star Drawing');
  assert.deepEqual([xyzLevelFits(star, 5), xyzLevelFits(star, 4), xyzLevelFits(star, 6), xyzLevelFits({ ...star, negated: true }, 5), xyzLevelFits(card('Plain'), 5)], [true, true, false, false, false]);
  assert.deepEqual(grantedOnSummon(card('Xyz', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [star] })).map((g) => g.effect.steps[0].do), ['draw']);
});

test('Number C43: Tokens attack twice, and its Token has half the opponent LP', () => {
  const c43 = real('Number C43: High Manipulator of Chaos'), token = card('T', { isToken: true });
  assert.deepEqual([simpleTwice(token, board({ m: [c43, token] }), board()), simpleTwice(token, board({ m: [token] }), board({ m: [c43] })), simpleTwice(card('No'), board({ m: [c43] }), board())], [true, false, false]);
  const made = see(steps(c43.name)[1], board(), board({ lifePoints: 5001 }));
  assert.deepEqual([made.token.atk, made.token.def], [2501, 2501]);
  assert.ok(materialNeedsProblem(read(c43.name), c43));
  assert.equal(materialNeedsProblem(read(c43.name), { ...c43, xyzMaterials: [card('Number 43: Manipulator of Souls')] }), null);
});

test('Number C6: 1000 ATK per monster it holds, and LP 100 only with a "Number" held', () => {
  const name = 'Number C6: Chronomaly Chaos Atlandis', c6 = real(name, { xyzMaterials: [card('Number 6: Chronomaly Atlandis')] });
  const held = (n) => card(n, { equipMonster: true, equippedTo: { id: c6.id, uid: c6.uid } });
  const base = now(board({ m: [c6] }), 1).atk;
  assert.equal(now(board({ m: [c6], s: [held('Some Monster')] }), 1).atk, base + 1000);
  assert.ok(ownNeedsProblem(read(name, 1), board({ m: [c6], s: [held('Some Monster')] }), c6, { turn: 3 }));
  assert.equal(ownNeedsProblem(read(name, 1), board({ m: [c6], s: [held('Number 39: Utopia')] }), c6, { turn: 3 }), null);
});

test('Number C6: its own LP change still counts under "no further damage"; later damage does not', () => {
  const c6 = real('Number C6: Chronomaly Chaos Atlandis', { user: 'yugi', xyzMaterials: [] });
  const from = room(board({ m: [c6] }), board(), { locks: [{ by: 'kaiba', kind: 'noDamage', turn: 3, source: c6.name }] });
  assert.equal(go(from, (n) => { n.guestBoard.lifePoints = 100; }, 'yugi').guestBoard.lifePoints, 100);
  assert.equal(go(from, (n) => { n.guestBoard.lifePoints = 7000; }, 'yugi').guestBoard.lifePoints, 8000);
});

test('Number 7: the larger face x 700, and a choice only on a total of 7', () => {
  const seven = real('Number 7: Lucky Straight'), mine = board({ m: [seven] });
  const change = see(steps(seven.name)[2], mine, board(), [], [2, 5]);
  assert.equal(change.set.atk, 3500);
  const out = applyStep({ mine, theirs: board(), step: change, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3, self: { card: seven, zone: 'monsters', index: 1, row: 'm1', side: 'mine' } });
  assert.equal(now(out.mine, 1).atk, 3500);
  const choice = steps(seven.name)[3];
  assert.deepEqual([choice.ifTotal, choice.options.length, choice.steps.length], [7, 4, 4]);
});

test('Double Dragon Descent answers only a direct attack by an Xyz Monster, and matches its ATK', () => {
  const trap = real('Double Dragon Descent', { set: true, setTurn: 1 });
  const offers = (more, target = null) => {
    const foe = card('Foe', { user: 'kaiba', type: 'XYZ Monster', frameType: 'xyz', atk: 2300, ...more });
    const before = room(board({ s: [trap], m: target ? [target] : [] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' });
    const after = structuredClone(before);
    after.duel.pendingAttack = { by: 'kaiba', status: 'declared', at: 5, attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, attackerName: foe.name, targetIndex: target ? 1 : null, targetId: target ? target.id : null, targetUid: target ? target.uid : null };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name);
  };
  assert.deepEqual([offers({}), offers({ type: 'Effect Monster', frameType: 'effect' }), offers({}, card('Mine'))], [[trap.name], [], []]);
  const foe = card('Foe', { user: 'kaiba', atk: 2300 }), theirs = board({ m: [foe] });
  assert.equal(see(steps(trap.name)[3], board(), theirs, [{ side: 'theirs', zone: 'monsters', row: 'm1', index: 1, card: foe }]).set.atk, 2300);
  const dragon = card('Dragon', { type: 'XYZ Monster', frameType: 'xyz', attribute: 'LIGHT', race: 'Dragon' });
  assert.deepEqual(candidates({ mine: board({ extraDeck: [] }), theirs, extraDeck: [dragon, card('Other', { type: 'XYZ Monster', frameType: 'xyz' })], step: steps(trap.name)[0] }).map((o) => o.card.name), ['Dragon']);
});

test('a monster Summoned by the effect itself is found for the redirected attack', () => {
  const find = (name, summoned, zone) => {
    const [summon, redirect] = steps(name), foe = card('Foe', { user: 'kaiba' }), theirs = board({ m: [foe] });
    const mine = { ...board({ m: [card('Bystander', { ...summoned, uid: 'old', summonedTurn: 1, specialSummoned: true })] }), extraDeck: [], [zone]: [{ ...summoned, exists: false, summonedTurn: 1 }] };
    const first = withCount(summon, mine, [], 0, null, { theirs, self: null, turn: 3 });
    const picks = candidates({ mine, theirs, extraDeck: mine.extraDeck, step: first });
    const out = applyStep({ mine, theirs, step: first, picks, me: 'yugi', opponent: 'kaiba', turn: 3 });
    return candidates({ mine: out.mine, theirs, step: withCount(redirect, out.mine, picks, 1, null, { theirs, self: null, turn: 3 }) }).map((o) => [o.card.uid, o.index]);
  };
  const dragon = card('Dragon', { type: 'XYZ Monster', frameType: 'xyz', attribute: 'LIGHT', race: 'Dragon', level: 8 });
  const tile = card('Evoltile Test', { race: 'Reptile' });
  assert.deepEqual(find('Double Dragon Descent', dragon, 'extraDeck'), [[dragon.uid, 2]]);
  assert.deepEqual(find('Decoy Dragon', dragon, 'graveyard'), [[dragon.uid, 2]]);
  assert.deepEqual(find('Evolutionary Bridge', tile, 'graveyard'), [[tile.uid, 2]]);
});
