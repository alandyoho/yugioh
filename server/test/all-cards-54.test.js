// Round 54: cards that were one sentence short.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, ownNeedsProblem, candidates } from '../shared/card-actions.js';
import { equipStopsAttack } from '../shared/restrictions.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { currentStats } from '../shared/stats.js';
import { applyLocks } from '../shared/lockdown.js';
import { swapFor } from '../shared/shields.js';
import { applyTopRules, topLockProblems } from '../shared/top-rules.js';
let id = 53950;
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
const names = (list) => list.map((c) => c.name);
const slots = (list) => list.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);
const trapMon = (name, more = {}) => card(name, { trapMonster: { type: 'Trap Card', race: 'Continuous', frameType: 'trap' }, ...more });

test('Planet Pollutant Virus: A-Counters until the end of the opponent\'s 3rd turn', () => {
  const after = (from, turn, who) => {
    const host = board({ graveyard: [off(st('Planet Pollutant Virus', { virusTurn: from }))] }), duel = { turn, turnPlayer: who }, m = card('New', { user: 'kaiba', summonedTurn: turn });
    const c = applyTopRules(room(host, board(), duel), room(host, board({ m: [m] }), duel), 'kaiba').guestBoard.m1[1];
    return !!(c.card || c).aCounter;
  };
  assert.deepEqual([after(3, 3, 'yugi'), after(3, 8, 'kaiba'), after(3, 10, 'kaiba')], [true, true, false]);
  assert.deepEqual([after(4, 10, 'kaiba'), after(4, 12, 'kaiba')], [true, false]);
});

test('Galaxy Zero: no attack, no effects, a shield in battle, and 0 ATK once it leaves', () => {
  const m = card('Photon Thrasher'), zero = st('Galaxy Zero', { type: 'Spell Card', race: 'Equip', desc: 'Special Summon it in face-up Attack Position and equip it with this card. It cannot attack or activate its effects.', equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid } });
  const b = board({ m: [m], s: [zero] }), r = room(b, board(), { phase: 'battle' });
  assert.ok(equipStopsAttack(m, [b, board()]));
  assert.equal(topLockProblems(r, 'yugi', { kind: 'activate', card: m }).length, 1);
  const swap = (phase) => swapFor({ hostBoard: b, guestBoard: board() }, { board: 'hostBoard', zone: 'monsters', index: 1 }, m, 'battle', { phase });
  assert.ok(swap('battle'));
  assert.ok(!swap('main1'));
  const out = applyTopRules(r, room(board({ m: [m], graveyard: [off(zero)] }), board(), { phase: 'battle' }), 'kaiba');
  assert.equal(currentStats(out, 'hostBoard', 1).atk, 0);
});

test('Tiki Curse destroys what another Trap monster battled', () => {
  const metal = trapMon('Metal Reflect Slime'), foe = card('Foe', { user: 'kaiba' });
  const pa = { by: 'kaiba', at: 5, attackerId: foe.id, attackerUid: foe.uid, attackerIndex: 1, attackerName: 'Foe', targetId: metal.id, targetUid: metal.uid, targetIndex: 1, status: 'damageStep' };
  const fight = (s) => { const host = board({ m: [metal, s] }), guest = board({ m: [foe] }), duel = { turnPlayer: 'kaiba', phase: 'battle' }; return slots(applyTopRules(room(host, guest, { ...duel, pendingAttack: pa }), room({ ...host, lifePoints: host.lifePoints - 100 }, guest, { ...duel, pendingAttack: null }), 'kaiba').guestBoard.m1); };
  assert.deepEqual(fight(trapMon('Tiki Curse')), []);
  assert.deepEqual(fight(card('Kuriboh')), ['Foe']);
});

test('Tiki Soul sets a Trap monster the opponent destroyed; Pumprincess stays as a Spell', () => {
  const slime = trapMon('Metal Reflect Slime'), soul = trapMon('Tiki Soul'), before = room(board({ m: [slime, soul] }), board());
  const gy = { ...off(slime), destroyedTurn: 3 }, after = room(board({ m: [gone, soul], graveyard: [gy] }), board());
  const out = applyTopRules(before, after, 'kaiba');
  assert.deepEqual([slots(out.hostBoard.st), out.hostBoard.graveyard.length], [['Metal Reflect Slime'], 0]);
  assert.equal(applyTopRules(before, after, 'yugi').hostBoard.graveyard.length, 1);
  const p = card('Pumprincess the Princess of Ghosts'), foe = card('Foe', { user: 'kaiba' });
  const r = applyTopRules(room(board({ m: [p] }), board({ m: [foe] })), room(board({ graveyard: [{ ...off(p), destroyedTurn: 3 }] }), board({ m: [foe] })), 'kaiba'), spot = r.hostBoard.st.findIndex((s) => (s.card || s).exists);
  assert.ok(spot > 0);
  r.hostBoard.st[spot] = { ...r.hostBoard.st[spot], counters: 2 };
  assert.deepEqual([currentStats(r, 'guestBoard', 1).atk, currentStats(r, 'guestBoard', 1).def], [1300, 800]);
});

test('Treaty on Uniform Nomenclature: exactly 2 or exactly 3', () => {
  const treaty = st('Treaty on Uniform Nomenclature'), es = parseActions(treaty).effects;
  const ok = (n) => es.map((e) => ownNeedsProblem(e, board({ m: Array.from({ length: n }, () => card('Twin')) }), treaty, { turn: 3 }, board()) === null);
  assert.deepEqual([ok(1), ok(2), ok(3), ok(4)], [[false, false], [true, false], [false, true], [false, false]]);
});

test('Rocket Arrow Express: from the hand with no cards, then nothing else', () => {
  const rocket = card('Rocket Arrow Express', { desc: 'You cannot activate cards or effects, or Set any cards.' }), [e] = parseActions(off(rocket)).effects;
  assert.equal(ownNeedsProblem(e, board(), rocket, { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(e, board({ s: [st('Trap Hole')] }), rocket, { turn: 3 }, board()));
  const r = room(board({ m: [rocket] }), board()), pot = off(st('Pot of Greed', { type: 'Spell Card' }));
  assert.ok(fieldRuleProblems(r, 'yugi', { kind: 'activate', card: pot }).length);
  assert.ok(fieldRuleProblems(r, 'yugi', { kind: 'set', card: pot }).length);
  assert.equal(fieldRuleProblems(r, 'kaiba', { kind: 'activate', card: pot }).length, 0);
});

test('Gate Blocker: the opponent\'s Field Spells are negated and they place no counters', () => {
  const gate = card('Gate Blocker', { user: 'kaiba' }), field = st('Umi', { type: 'Spell Card', race: 'Field' });
  const r = applyLocks(room({ ...board(), st: [gone, gone, gone, gone, gone, gone, field] }, board({ m: [gate] })));
  assert.ok((r.hostBoard.st[6].card || r.hostBoard.st[6]).negated);
  const me = card('Counter One'), step = { do: 'counter', n: 1 }, self = { side: 'mine', zone: 'monsters', index: 1, id: me.id, uid: me.uid, card: me };
  const put = (theirs) => { const c = applyStep({ mine: board({ m: [me] }), theirs, step, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3, self }).mine.m1[1]; return Number((c.card || c).counters) || 0; };
  assert.deepEqual([put(board()), put(board({ m: [gate] }))], [1, 0]);
});

test('Fire Formation - Tenken ends with Main Phase 1; Bujin Arasuda remembers a search', () => {
  const m = card('Bear', { tenken: true, negated: 3, unaffectedTurn: { turn: 3, kinds: ['spell'] } }), r = room(board({ m: [m] }), board());
  const now = (phase) => { const c = applyTopRules(r, { ...r, duel: { ...r.duel, phase } }, 'yugi').hostBoard.m1[1]; return !!(c.card || c).unaffectedTurn; };
  assert.deepEqual([now('main1'), now('battle')], [true, false]);
  const a = card('Bujin Arasuda'), found = (more) => { const b = off(card('Bujin Yamato', more)), c = applyTopRules(room(board({ m: [a] }), board()), room(board({ m: [a], hand: [b] }), board()), 'yugi').hostBoard.m1[1]; return (c.card || c).arasudaTurn; };
  assert.deepEqual([found({ addedFrom: { zone: 'deck', turn: 3 } }), found({})], [3, undefined]);
});

test('Vennominon: not by another monster\'s effect, and Venom Swamp does nothing to it', () => {
  const v = off(card('Vennominon the King of Poisonous Snakes')), step = { do: 'move', to: 'field', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster' }, n: 1 } };
  const can = (source) => names(candidates({ mine: board({ graveyard: [v] }), theirs: board(), step, mainDeck: [], extraDeck: [], self: { zone: 'monsters', card: source }, source }).map((p) => p.card));
  assert.deepEqual([can(card('Helper')), can(st('Monster Reborn', { type: 'Spell Card' }))], [[], ['Vennominon the King of Poisonous Snakes']]);
  const swamp = st('Venom Swamp', { type: 'Spell Card', race: 'Field' }), atkOf = (name) => currentStats(room({ ...board({ m: [card(name, { counters: 1, counterOf: 'Venom' })] }), st: [gone, gone, gone, gone, gone, gone, swamp] }, board()), 'hostBoard', 1).atk;
  assert.deepEqual([atkOf('Other'), atkOf('Vennominon the King of Poisonous Snakes')], [1000, 1500]);
});
