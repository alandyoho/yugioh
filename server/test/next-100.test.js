// Single-card rules and handlers of the third hundred (late December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, targetShieldOf, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, isUnaffected, canBeTargeted, otherMaterialProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fewerTributes, setsFaceUp } from '../shared/lasting-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
import { applyLocks } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const theirs = { user: 'kaiba' };
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
const as = (r, writer) => ({ writer });
const step = (effect, i) => effect.steps[i];
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });


import { momentHolds } from '../shared/moments.js';
import { modernWords } from '../shared/old-wordings.js';
import { lastingRulesOf } from '../shared/lasting-rules.js';

// The app's own file: it isn't beside the server where only the server is deployed.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const phase = (host, guest, duel) => room(board(host), board(guest), duel);
const names = (b, row = 'm1') => b[row].map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);


const find = (b, name, row = 'm1') => b[row].map((s) => s.card || s).find((c) => c.exists && c.name === name);
const equipTo = (c, m, index, b) => ({ ...c, equippedTo: { id: m.id, index, board: b } });

test('Kotodama destroys the newcomer with the same name, or all of them when it arrives', () => {
  const k = mon('Kotodama'), a = mon('Twin'), b = mon('Twin', 1, 1, theirs);
  const before = room(board({ m: [k, a] }), board());
  const r = applyRoomRules(before, room(before.hostBoard, board({ m: [b] })), as(0, 'kaiba'));
  assert.ok(find(r.hostBoard, 'Twin')); assert.equal(find(r.guestBoard, 'Twin'), undefined);
  const b0 = room(board({ m: [a] }), board({ m: [b] }));
  const all = applyRoomRules(b0, room(board({ m: [a, k] }), b0.guestBoard), as(0, 'yugi'));
  assert.equal(find(all.hostBoard, 'Twin'), undefined); assert.equal(find(all.guestBoard, 'Twin'), undefined);
});

test('Stumbling turns a newly Summoned monster to Defense Position, not the ones already there', () => {
  const s = st('Stumbling'), old = mon('Old'), fresh = mon('New', 1, 1, theirs);
  const before = room(board({ m: [old], s: [s] }), board());
  const r = applyRoomRules(before, room(before.hostBoard, board({ m: [fresh] })), as(0, 'kaiba'));
  assert.equal(find(r.guestBoard, 'New').defensePosition, true);
  assert.ok(!find(r.hostBoard, 'Old').defensePosition);
});

test('Infinite Dismissal takes only Level 3 or lower monsters Normal Summoned this turn', () => {
  const t = trap('Infinite Dismissal'), low = mon('Low', 1, 1, { level: 3, summonedTurn: 3 }), sp = mon('Sp', 1, 1, { level: 3, summonedTurn: 3, specialSummoned: true }), old = mon('Old', 1, 1, { level: 3, summonedTurn: 1 });
  const before = room(board({ m: [low, sp, old], s: [t] }), board(), { phase: 'main2' });
  const r = applyRoomRules(before, { ...before, duel: { ...before.duel, phase: 'end' } }, as(0, 'yugi'));
  assert.deepEqual(['Low', 'Sp', 'Old'].map((n) => !!find(r.hostBoard, n)), [false, true, true]);
});

test('Great Shogun Shien: one Spell or Trap a turn for the opponent', () => {
  const shien = mon('Great Shogun Shien', 2500, 2400, { ...theirs, desc: 'Your opponent can only activate 1 Spell/Trap Card each turn.' });
  const one = st('One'), two = off(st('Two'));
  const before = room(board({ hand: [off(one), two] }), board({ m: [shien] }));
  assert.equal(lockProblems(before, 'yugi', { kind: 'activate', card: two }).length, 0);
  const after = applyRoomRules(before, room(board({ hand: [two], s: [one] }), before.guestBoard), as(0, 'yugi'));
  assert.ok(lockProblems(after, 'yugi', { kind: 'activate', card: two }).length);
  assert.equal(lockProblems(after, 'kaiba', { kind: 'activate', card: two }).length, 0);
  assert.equal(lockProblems({ ...after, duel: { ...after.duel, turn: 4 } }, 'yugi', { kind: 'activate', card: two }).length, 0);
});

test('Germ Infection wears a monster down; Cocoon of Evolution counts its turns', () => {
  const m = mon('Host', 2000, 1000, theirs), germ = equipTo(st('Germ Infection', { race: 'Equip', desc: 'The ATK of a non Machine-Type monster equipped with this card is decreased by 300 points at each of its Standby Phases.' }), m, 1, 'guestBoard');
  let r = room(board({ s: [germ] }), board({ m: [m] }), { turn: 4, phase: 'draw', turnPlayer: 'kaiba' });
  r = applyRoomRules(r, { ...r, duel: { ...r.duel, phase: 'standby' } }, as(0, 'kaiba'));
  assert.equal(currentStats(r, 'guestBoard', 1).atk, 1700);
  const p = mon('Petit Moth', 300, 200), c = equipTo(st('Cocoon of Evolution', { equipMonster: true }), p, 1, 'hostBoard');
  let q = room(board({ m: [p], s: [c] }), board(), { turn: 3, phase: 'end' });
  const next = (x, turn) => applyRoomRules(x, { ...x, duel: { ...x.duel, turn, turnPlayer: turn % 2 ? 'yugi' : 'kaiba', phase: 'draw' } }, as(0, 'yugi'));
  q = next(q, 4); q = next(q, 5); assert.equal(find(q.hostBoard, 'Petit Moth').cocoonTurns, 1);
  q = next(q, 6); q = next(q, 7); assert.equal(find(q.hostBoard, 'Petit Moth').cocoonTurns, 2);
  const larvae = off(mon('Larvae Moth', 500, 400, { desc: 'This card can only be Special Summoned by Tributing "Petit Moth" during your 2nd turn after "Petit Moth" has been equipped with "Cocoon of Evolution".' }));
  const cost = parseActions(larvae).effects[0].steps[0];
  assert.equal(candidates({ mine: q.hostBoard, theirs: q.guestBoard, step: cost }).length, 1);
});

test('Ekibyo Drakmord destroys the monster at the end of its controller\'s 2nd turn and comes back', () => {
  const m = mon('Host', 2000, 1000, theirs), e = equipTo(st('Ekibyo Drakmord', { race: 'Equip' }), m, 1, 'guestBoard');
  let r = room(board({ s: [e] }), board({ m: [m] }), { turn: 3, phase: 'main1' });
  const end = (x, turn) => { const y = { ...x, duel: { ...x.duel, turn, turnPlayer: turn % 2 ? 'yugi' : 'kaiba', phase: 'main1' } }; return applyRoomRules(y, { ...y, duel: { ...y.duel, phase: 'end' } }, as(0, 'yugi')); };
  r = end(r, 3); r = end(r, 4); assert.ok(find(r.guestBoard, 'Host'));
  r = end(r, 5); r = end(r, 6);
  assert.equal(find(r.guestBoard, 'Host'), undefined);
  assert.deepEqual(r.hostBoard.hand.map((c) => c.name), ['Ekibyo Drakmord']);
});

test('Ameba hurts whoever takes it, once', () => {
  const a = mon('Ameba');
  const before = room(board({ m: [a] }), board());
  const r = applyRoomRules(before, room(board(), board({ m: [{ ...a, controlTaken: true }] })), as(0, 'yugi'));
  assert.equal(r.guestBoard.lifePoints, 6000);
  assert.equal(applyRoomRules(r, { ...r, duel: { ...r.duel, note: 1 } }, as(0, 'yugi')).guestBoard.lifePoints, 6000);
});

test('Gellenduo goes when you take damage, but not when you pay', () => {
  const g = mon('Gellenduo', 1700, 0);
  const before = room(board({ m: [g] }), board()), hit = room(board({ m: [g], lifePoints: 7000 }), board());
  assert.equal(find(applyRoomRules(before, hit, as(0, 'kaiba')).hostBoard, 'Gellenduo'), undefined);
  assert.ok(find(applyRoomRules(before, hit, as(0, 'yugi')).hostBoard, 'Gellenduo'));
});

test('Draco-Equiste sends effect damage back', () => {
  const d = mon('Dragon Knight Draco-Equiste', 3200, 2000);
  const before = room(board({ m: [d] }), board());
  const r = applyRoomRules(before, room(board({ m: [d], lifePoints: 7000 }), board()), as(0, 'kaiba'));
  assert.deepEqual([r.hostBoard.lifePoints, r.guestBoard.lifePoints], [8000, 7000]);
});

test('Cestus of Dagla gives the battle damage it did as Life Points', () => {
  const a = mon('Fairy', 1500, 0), c = equipTo(st('Cestus of Dagla', { race: 'Equip' }), a, 1, 'hostBoard');
  const before = room(board({ m: [a], s: [c] }), board(), { phase: 'battle', pendingAttack: attack(a, 1, null, null) });
  const r = applyRoomRules(before, room(before.hostBoard, board({ lifePoints: 6000 }), { phase: 'battle' }), as(0, 'kaiba'));
  assert.equal(r.hostBoard.lifePoints, 10000);
});

test('Steel Scorpion and Electric Lizard mark the monster that attacked them', () => {
  const a = mon('A', 2000), go = (name, race = 'Warrior') => { const x = { ...a, race }, t = mon(name, 1, 1, theirs); const b = room(board({ m: [x] }), board({ m: [t] }), { phase: 'battle' }); return applyRoomRules(b, { ...b, duel: { ...b.duel, pendingAttack: attack(x, 1, t, 1) } }, as(0, 'yugi')); };
  assert.equal(go('Steel Scorpion').duel.later[0].turn, 7);
  assert.ok(!(go('Steel Scorpion', 'Machine').duel.later || []).length);
  assert.equal(find(go('Electric Lizard').hostBoard, 'A').noAttackTurn, 5);
});

test('Trap Stun and Xing Zhen Hu stop Traps', async () => {
  const { lockedOut } = await import('../shared/lockdown.js');
  const t = trap('Mirror Force', { set: true });
  const r = room(board({ s: [t] }), board(), { locks: [{ by: 'kaiba', turn: 3, kind: 'trapStun', source: 'Trap Stun' }] });
  assert.ok(lockedOut(r, t));
  assert.equal(lockedOut({ ...r, duel: { ...r.duel, turn: 4 } }, t), null);
  const x = { ...t, xingBy: true };
  assert.ok(lockedOut(room(board({ s: [x] }), board({ s: [trap('Xing Zhen Hu', theirs)] })), x));
  assert.equal(lockedOut(room(board({ s: [x] }), board()), x), null);
});

test('Graverobber: 2000 damage when the Spell is used, and back it goes if it is not', () => {
  const s = off(st('Dark Hole', { user: 'kaiba', graverobbed: true, exchanged: true }));
  const before = room(board({ hand: [s] }), board());
  const used = applyRoomRules(before, room(board({ s: [{ ...s, exists: true }] }), board()), as(0, 'yugi'));
  assert.equal(used.hostBoard.lifePoints, 6000);
  const back = applyRoomRules(before, { ...before, duel: { ...before.duel, turn: 4, turnPlayer: 'kaiba' } }, as(0, 'yugi'));
  assert.equal(back.hostBoard.hand.length, 0); assert.deepEqual(back.guestBoard.graveyard.map((c) => c.name), ['Dark Hole']);
});

test('picks that depend on the board: Transmodify, Vayu, Throwstone Unit, Junk Destroyer', () => {
  const look = (step, extra) => withCount(step, extra.mine, extra.last || [], 0, null, { theirs: extra.theirs || board(), self: extra.self, turn: 3 }).pick;
  const t = parseActions(st('Transmodify', { desc: 'x' })).effects[0].steps[1];
  assert.deepEqual((({ level, race, attribute }) => ({ level, race, attribute }))(look(t, { mine: board(), last: [{ card: mon('A', 1, 1, { level: 4, race: 'Fiend', attribute: 'DARK' }) }] }).filter), { level: 5, race: 'Fiend', attribute: 'DARK' });
  const vayu = off(mon('Blackwing - Vayu the Emblem of Honor', 800, 0, { level: 1, desc: 'x' }));
  const v = parseActions({ ...vayu, desc: 'If this card is in the Graveyard: You can target 1 non-Tuner "Blackwing" monster in your Graveyard; banish both.' }).effects.find((e) => e.steps.length === 3).steps[2];
  assert.equal(look(v, { mine: board(), last: [{ card: mon('B', 1, 1, { level: 6 }) }], self: { card: vayu, id: vayu.id, zone: 'graveyard', index: 0 } }).filter.level, 7);
  const j = mon('Junk Destroyer', 2600, 2500, { desc: 'x', materialsUsed: [{}, {}, {}] });
  assert.equal(look(parseActions(j).effects[0].steps[0], { mine: board({ m: [j] }), self: at(j, 'monsters', 1) }).n, 2);
});
