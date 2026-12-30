// Round 58: the Sarcophagus set, and cards whose rules the server keeps while they're face-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, boardNeedsProblem, candidates } from '../shared/card-actions.js';
import { attackProblems } from '../shared/restrictions.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 57950;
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

const pileNames = (list) => list.map((c) => c.name).sort();
const onST = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const tomb = (n) => st(`The ${n} Sarcophagus`, { type: 'Spell Card', desc: n === 'First' ? 'x' : 'This card can only be placed on the field by the effect of "The First Sarcophagus".' });

test('The Sarcophagus set: placed in order, only by the First, and gone together', () => {
  const [second, third] = parseActions(st('The First Sarcophagus')).effects, ok = (e, ...s) => !boardNeedsProblem(e, board({ s }), board(), s[0]);
  const [a, b] = [tomb('First'), tomb('Second')];
  assert.deepEqual([ok(second, a), ok(third, a), ok(second, a, b), ok(third, a, b)], [true, false, false, true]);
  assert.ok(topLockProblems(room(board(), board()), 'yugi', { kind: 'activate', card: off(b) }).length);
  const out = applyTopRules(room(board({ s: [a, b] }), board()), room(board({ s: [a], graveyard: [off(b)] }), board()), 'kaiba');
  assert.deepEqual([onST(out.hostBoard), pileNames(out.hostBoard.graveyard)], [[], ['The First Sarcophagus', 'The Second Sarcophagus']]);
});

test('Different Dimension Gate can banish face-down monsters', () => {
  const mine = board({ m: [card('Down', { set: true, defensePosition: true }), card('Up')] }), [step] = parseActions(st('Different Dimension Gate')).effects[0].steps;
  assert.deepEqual(candidates({ mine, theirs: board(), step }).map((c) => c.card.name), ['Down', 'Up']);
});

test('Different Dimension Gate: both monsters come back as they were once it is destroyed', () => {
  const gate = st('Different Dimension Gate', { type: 'Spell Card' }), away = (n, as, user) => off(card(n, { user, gatedBy: gate.uid, gatedAs: as }));
  const h = { banishedZone: [away('Mine', 'defense', 'yugi')] }, g = board({ banishedZone: [away('Foe', 'set', 'kaiba')] });
  const back = (more) => { const out = applyTopRules(room(board({ s: [gate], ...h }), g), room(board({ graveyard: [{ ...off(gate), ...more }], ...h }), g), 'kaiba'); return [mon(out, 1), mon(out, 1, 'guestBoard')].map((c) => (c.exists ? [c.name, c.set, c.defensePosition] : null)); };
  assert.deepEqual(back({ destroyedTurn: 3 }), [['Mine', false, true], ['Foe', true, true]]);
  assert.deepEqual(back({}), [null, null]);
});

test('Natural Disaster: 500 for a card destroyed by a "Cloudian" monster', () => {
  const nd = st('Natural Disaster'), foe = card('Foe', { user: 'kaiba' }), h = board({ s: [nd] });
  const hurt = (name, type = 'Effect Monster') => LP - lp(applyTopRules(room(h, board({ m: [foe] })), room(h, board({ graveyard: [{ ...off(foe), destroyedTurn: 3, sentBy: { name, type, turn: 3 } }] })), 'yugi'), 'guestBoard');
  assert.deepEqual([hurt('Cloudian - Turbulence'), hurt('Raigeki', 'Spell Card'), hurt('Cloudian Squall', 'Spell Card')], [500, 0, 0]);
});

test('Samsara: Ritual Tributes go back to the Deck', () => {
  const t = off(card('Offering')), other = off(card('Other')), s = [st('Samsara', { type: 'Spell Card' })], ritual = card('Ritual', { type: 'Ritual Monster', specialSummoned: true, ritualTributes: [t.uid] });
  const out = applyTopRules(room(board({ s, graveyard: [other] }), board()), room(board({ m: [ritual], s, graveyard: [other, t] }), board()), 'yugi');
  assert.deepEqual([pileNames(out.hostBoard.graveyard), out.hostBoard.returning.map((x) => [x.pile, x.card.name])], [['Other'], [['mainDeck', 'Offering']]]);
});

test('Spatial Collapse and Narrow Pass limit both players', () => {
  const sc = st('Spatial Collapse'), full = board({ m: [1, 2, 3, 4].map((n) => card(`M${n}`)), s: [sc] }), k = off(card('Kuriboh'));
  const n = (b, action) => topLockProblems(room(b, board()), 'yugi', action).length;
  assert.deepEqual([n(full, { kind: 'normal', card: k }), n(board({ m: [card('M')], s: [sc] }), { kind: 'normal', card: k })], [1, 0]);
  const np = st('Narrow Pass'), first = room(board({ s: [np] }), board()), play = (r, m) => applyTopRules(r, room(board({ m, s: [r.hostBoard.st[1].card || r.hostBoard.st[1]] }), board()), 'yugi');
  const a = card('A', { summonedTurn: 3 }), b = card('B', { summonedTurn: 3 }), one = play(first, [a]), two = play(one, [a, b]);
  assert.deepEqual([one, two].map((r) => topLockProblems(r, 'yugi', { kind: 'normal', card: k }).length), [0, 1]);
  assert.equal(topLockProblems(two, 'yugi', { kind: 'special', card: k }).length, 0);
});

test('Great Poseidon Beetle attacks the same monster again, twice each turn', () => {
  const foe = card('Foe', { user: 'kaiba' }), fight = (beetle, f = foe) => { const mine = card('Great Poseidon Beetle', { beetle }), m = board({ m: [mine] }); return mon(battle({ mine, foe: f, attacker: 'mine', after: { hostWas: m, host: m, guest: board({ m: [f] }) } }), 1).beetle; };
  assert.deepEqual([fight(undefined), fight({ turn: 3, n: 2, at: 'x' }), fight(undefined, { ...foe, defensePosition: true })], [{ turn: 3, n: 1, at: foe.uid }, { turn: 3, n: 2, at: null }, { turn: 3, n: 0, at: null }]);
  const me = card('Great Poseidon Beetle', { beetle: { turn: 3, n: 1, at: foe.uid } }), other = card('Other', { user: 'kaiba' });
  const ok = (target) => attackProblems({ attacker: me, attackerIndex: 1, target, mine: board({ m: [me] }), theirs: board({ m: [foe, other] }), turn: 3, duel: { turn: 3, attacks: [] } }).length === 0;
  assert.deepEqual([ok(foe), ok(other), ok(null)], [true, false, false]);
});
