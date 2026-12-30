// Round 57: cards that hold monsters in place, and a few that swap one monster for another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, ownNeedsProblem, candidates, withCount } from '../shared/card-actions.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { attackProblems, isUnaffected } from '../shared/restrictions.js';
import { activeLocks, lockOn } from '../shared/lockdown.js';
import { shieldFor } from '../shared/shields.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 56950;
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

const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const mon = (r, i, side = 'hostBoard') => { const c = r[side].m1[i]; return c.card || c; };
const lp = (r, side = 'hostBoard') => r[side].lifePoints;
// The attacker (theirs unless mine) battled the target; `after` is the field once damage was dealt.
const battle = ({ mine, foe, after, attacker = 'foe', lose = 0 }) => {
  const [one, two] = attacker === 'foe' ? [foe, mine] : [mine, foe], by = attacker === 'foe' ? 'kaiba' : 'yugi';
  const pa = { by, at: 5, attackerId: one.id, attackerUid: one.uid, attackerIndex: 1, attackerName: one.name, targetId: two.id, targetUid: two.uid, targetIndex: 1, status: 'damageStep' };
  const duel = { turnPlayer: by, phase: 'battle' }, before = room(after.hostWas || board({ m: [mine] }), board({ m: [foe] }), { ...duel, pendingAttack: pa });
  const host = { ...after.host, lifePoints: before.hostBoard.lifePoints - lose };
  return applyTopRules(before, room(host, after.guest, { ...duel, pendingAttack: null }), by);
};

const names = (r, side = 'hostBoard') => r[side].m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const LP = board().lifePoints;

const SPELL = { type: 'Spell Card', user: 'kaiba' };

test('Simorgh, Bird of Ancestry: 1 less Tribute for WIND, and only WIND Tributes return cards', () => {
  const desc = 'Both players Tribute Summon WIND monsters with 1 less Tribute than required.', r = room(board({ m: [card('Simorgh, Bird of Ancestry', { desc })] }), board());
  const less = (attribute, b) => fewerTributes(r, card('X', { level: 7, attribute }), b);
  assert.deepEqual([less('WIND', 'hostBoard'), less('WIND', 'guestBoard'), less('FIRE', 'hostBoard')], [1, 1, 0]);
  const [e] = parseActions(card('Simorgh, Bird of Ancestry')).effects, ok = (...attrs) => ownNeedsProblem(e, board(), card('Simorgh, Bird of Ancestry', { tributes: attrs.map((attribute) => ({ name: 'T', type: 'Effect Monster', attribute })) }), { turn: 3 }, board()) === null;
  assert.deepEqual([ok('WIND', 'WIND'), ok('WIND', 'FIRE'), ok()], [true, false, false]);
});

test('Level Down!? finds the same name with a lower LV, of the same owner', () => {
  const gy = ['Armed Dragon LV3', 'Armed Dragon LV7', 'Mystic Swordsman LV2'].map((n) => off(card(n))), mine = board({ graveyard: gy }), last = card('Armed Dragon LV5');
  const step = withCount(parseActions(st('Level Down!?')).effects[0].steps[1], mine, [{ side: 'mine', card: last }], 1, null, { theirs: board(), turn: 3, myTurn: true });
  assert.deepEqual(candidates({ mine, theirs: board(), step }).map((c) => c.card.name), ['Armed Dragon LV3']);
  const across = withCount(parseActions(st('Level Down!?')).effects[0].steps[1], mine, [{ side: 'theirs', card: { ...last, user: 'kaiba' } }], 1, null, { theirs: board(), turn: 3, myTurn: true });
  assert.deepEqual([across.toTheirs, candidates({ mine, theirs: board(), step: across }).length], [true, 0]);
});

test('Brainwashing Beam: a counter each End Phase, then the monster goes back', () => {
  const beam = st('Brainwashing Beam'), held = (counters) => card('Foe', { user: 'kaiba', aCounter: true, counters, controlTaken: true, controlWhile: beam.uid });
  const end = (counters) => { const b = board({ m: [held(counters)], s: [beam] }); return applyTopRules(room(b, board(), { phase: 'main2' }), room(b, board(), { phase: 'end' }), 'yugi'); };
  assert.equal(mon(end(2), 1).counters, 1);
  const gone = end(1);
  assert.deepEqual([gone.hostBoard.graveyard.map((c) => c.name), mon(gone, 1, 'guestBoard').name], [['Brainwashing Beam'], 'Foe']);
});

test('Stand-Off: held in Attack Position, not destroyed by battle, unaffected by others', () => {
  const x = card('X', { standoff: true, chainedNoAttack: 'Stand-Off' }), own = board({ m: [x] }), at3 = applyTopRules(room(own, board()), room(own, board()), 'yugi');
  assert.equal(mon(at3, 1).noPositionTurn, 3);
  assert.ok(shieldFor(x, { cause: 'battle', zone: 'monsters', own, other: board(), turn: 3 }));
  assert.equal(isUnaffected(x, { by: st('Spell', SPELL), own, other: board() }), true);
  assert.equal(isUnaffected({ ...x, defensePosition: true }, { by: st('Spell', SPELL), own, other: board() }), false);
  assert.ok(attackProblems({ attacker: x, attackerIndex: 1, target: null, mine: own, theirs: board(), turn: 3, duel: { turn: 3 } }).length);
});

test('Lone Wolf: battle and the opponent\'s monster effects, for its three monsters', () => {
  const wolf = st('Lone Wolf'), monk = card('Master Monk'), own = board({ m: [monk], s: [wolf] }), foe = card('Foe', { user: 'kaiba' }), other = board({ m: [foe] });
  assert.ok(shieldFor(monk, { cause: 'battle', zone: 'monsters', own, other, turn: 3 }));
  assert.deepEqual([isUnaffected(monk, { by: foe, own, other }), isUnaffected(monk, { by: st('S', SPELL), own, other }), isUnaffected(card('Other'), { by: foe, own, other })], [true, false, false]);
  const can = (...m) => topLockProblems(room(board({ m }), board()), 'yugi', { kind: 'activate', card: off(wolf) }).length === 0;
  assert.deepEqual([can(monk), can(monk, card('Other')), can(card('Other'))], [true, false, false]);
});

test('Pole Position: the highest ATK is unaffected by Spells, and goes when it leaves', () => {
  const pole = st('Pole Position'), big = card('Big', { atk: 2500 }), small = card('Small', { atk: 1000, user: 'kaiba' }), own = board({ m: [big], s: [pole] }), other = board({ m: [small] });
  assert.deepEqual([isUnaffected(big, { by: st('S', SPELL), own, other }), isUnaffected(small, { by: st('S', SPELL), own: other, other: own })], [true, false]);
  const out = applyTopRules(room(own, other), room(board({ m: [big], graveyard: [off(pole)] }), other), 'kaiba');
  assert.deepEqual([out.hostBoard.graveyard.map((c) => c.name).sort(), mon(out, 1, 'guestBoard').name], [['Big', 'Pole Position'], 'Small']);
});

test('Armor Ninjitsu Art of Freezing: the opponent\'s monsters keep their position while there is a Ninja', () => {
  const trap = st('Armor Ninjitsu Art of Freezing'), foe = card('Foe', { user: 'kaiba' }), cold = (name, f = foe) => { const h = board({ m: [card(name)], s: [trap] }), g = board({ m: [f] }); return mon(applyTopRules(room(h, g), room(h, g), 'yugi'), 1, 'guestBoard'); };
  const held = cold('Ninja Grandmaster Sasuke');
  assert.deepEqual([held.noPositionTurn, cold('Kuriboh', held).noPositionTurn], [3, null]);
});

test('Sinister Seeds counts the damage of the battle that beat the monster', () => {
  const lose = (more, points, s = [st('Sinister Seeds', { set: true })]) => { const mine = card('Mine', more), foe = card('Foe', { user: 'kaiba' }); return battle({ mine, foe, lose: points, after: { hostWas: board({ m: [mine], s }), host: board({ graveyard: [off(mine)], s }), guest: board({ m: [foe] }) } }).hostBoard.graveyard[0].seedLoss; };
  assert.deepEqual([lose({}, 1300), lose({}, 300), lose({ defensePosition: true }, 1300), lose({}, 1300, [])], [{ turn: 3, n: 1300 }, undefined, undefined, undefined]);
  const step = withCount(parseActions(st('Sinister Seeds')).effects[0].steps[0], board({ graveyard: [off(card('Mine', { seedLoss: { turn: 3, n: 1300 } }))] }), [], 0, null, { theirs: board(), turn: 3, myTurn: true });
  assert.equal(step.n, 2);
});

test('Grisaille Prison: no Synchro or Xyz Summons, attacks or effects', () => {
  const syn = card('Syn', { type: 'Synchro Effect Monster', frameType: 'synchro' }), r = room(board({ m: [syn] }), board(), { turn: 3, turnPlayer: 'yugi', locks: [{ kind: 'grisaille', by: 'yugi', turn: 3 }] });
  assert.equal(topLockProblems(r, 'kaiba', { kind: 'special', card: off(syn) }).length, 1);
  assert.equal(topLockProblems(r, 'kaiba', { kind: 'special', card: off(card('Plain')) }).length, 0);
  assert.deepEqual([lockOn(activeLocks(r), syn, 'm1', 'hostBoard'), lockOn(activeLocks(r), card('Plain'), 'm1', 'hostBoard')], ['Grisaille Prison', null]);
  assert.ok(attackProblems({ attacker: syn, attackerIndex: 1, target: null, mine: r.hostBoard, theirs: board(), turn: 3, duel: r.duel }).length);
});

test('Oh Tokenbaum!: the Tributed Tokens are not offered from the graveyard', () => {
  const mine = board({ graveyard: [off(card('Sheep Token', { isToken: true, level: 1 })), off(card('Kuriboh', { level: 1 })), off(card('Big', { level: 4 }))] });
  const step = withCount(parseActions(st('Oh Tokenbaum!')).effects[0].steps[1], mine, [{ side: 'mine', card: card('Sheep Token', { level: 1 }) }], 2, null, { theirs: board(), turn: 3, myTurn: true });
  assert.deepEqual([step.pick.n, candidates({ mine, theirs: board(), step }).map((c) => c.card.name)], [2, ['Kuriboh']]);
});
