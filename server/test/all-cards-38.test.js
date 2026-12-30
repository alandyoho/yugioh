// Round 38: battles that end badly for the other monster, attacks drawn to one monster, and copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep, countOf } from '../shared/card-actions.js';
import { attackProblems, applyRestrictions } from '../shared/restrictions.js';
import { applyTopRules } from '../shared/top-rules.js';
import { shieldFor } from '../shared/shields.js';
import { drawChoices } from '../shared/normal-draw.js';
import { isTuner } from '../shared/extra-summon.js';
import { copyKey } from '../shared/copies.js';

let id = 37950;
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


const fight = (a, d, duel = {}) => { const before = lpBoth(room(board({ m: [a] }), board({ m: [d] }), { phase: 'battle', pendingAttack: { by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: d.id, targetUid: d.uid, status: 'declared' }, ...duel })); return applyTopRules(before, { ...before, duel: { ...before.duel, pendingAttack: null } }); };

test('Bull Blader, Full-Force Strike, Kaminote Blow: the other monster is destroyed after the battle', () => {
  const foe = () => card('Foe', { user: 'kaiba' });
  const bull = fight(card('Bull Blader', { goringTurn: 3 }), foe());
  assert.equal(slotOf(bull, 1, 'guestBoard').exists, false);
  assert.equal(bull.guestBoard.graveyard.length, 1);
  assert.equal(slotOf(bull, 1).goringTurn, undefined);
  assert.equal(slotOf(fight(foe(), card('Bull Blader', { goringTurn: 3 })), 1).exists, false);
  assert.equal(slotOf(fight(card('A', { fullForceTurn: 3 }), foe()), 1, 'guestBoard').exists, false);
  assert.equal(slotOf(fight(foe(), card('A', { fullForceTurn: 3 })), 1).exists, true); // only its own attacks
  assert.equal(slotOf(fight(card('A', { fullForceTurn: 2 }), foe()), 1, 'guestBoard').exists, true);
  const locks = [{ by: 'yugi', turn: 3, kind: 'kaminote', source: 'Kaminote Blow' }];
  assert.equal(slotOf(fight(card('Master Monk'), foe(), { locks }), 1, 'guestBoard').exists, false);
  assert.equal(slotOf(fight(card('Other'), foe(), { locks }), 1, 'guestBoard').exists, true);
});

test('Full-Force Strike and Bull Blader: no battle damage', () => {
  const hit = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 700, damageToAttacker: 0 };
  const dmg = (a, d) => applyRestrictions({ ...hit }, a, d, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [d] }), turn: 3 }).damageToDefender;
  assert.deepEqual([dmg(card('A', { fullForceTurn: 3 }), card('B')), dmg(card('A'), card('B', { fullForceTurn: 3 })), dmg(card('A'), card('Bull Blader', { goringTurn: 3 })), dmg(card('A'), card('B'))], [0, 700, 0, 700]);
});

test('Taunt, Bounzer Guard: attacks must go to the chosen monster this turn', () => {
  const a = card('A'), lure = card('Lure', { luresTurn: 3 }), other = card('Other');
  const why = (target, foe, turn = 3) => attackProblems({ attacker: a, target, mine: board({ m: [a] }), theirs: foe, duel: { turn, phase: 'battle', turnPlayer: 'yugi' } }).filter((p) => /must attack/.test(p)).length;
  const foe = board({ m: [lure, other] });
  assert.deepEqual([why(other, foe), why(null, foe), why(lure, foe), why(other, foe, 4), why(other, board({ m: [other] }))], [1, 1, 0, 0, 0]);
});

test('Cloning: the Token copies the monster and goes when that one is destroyed', () => {
  const foe = card('Foe', { user: 'kaiba', race: 'Dragon', attribute: 'FIRE', level: 6, atk: 2300, def: 900 });
  const token = effectsOf('Cloning')[0].steps[1];
  const mine = board(), theirs = board({ m: [foe] });
  const step = withCount(token, mine, [{ side: 'theirs', zone: 'monsters', index: 1, card: foe }], 0, null, { theirs, turn: 3 });
  const r = run(step, mine, theirs, []);
  const t = r.mine.m1.map((z) => (z.card ? z.card : z)).find((c) => c.exists);
  assert.deepEqual([t.race, t.attribute, t.level, t.atk, t.def, t.bornFrom], ['Dragon', 'FIRE', 6, 2300, 900, copyKey(foe)]);
  const before = lpBoth(room(board({ m: [t] }), board({ m: [foe] })));
  const gone = (more) => slotOf(applyTopRules(before, { ...before, guestBoard: { ...board(), lifePoints: 8000, graveyard: [{ ...foe, exists: false, ...more }] } }), 1).exists;
  assert.deepEqual([gone({ destroyedTurn: 3 }), gone({})], [false, true]);
});

test('Pineapple Blast, Feather Shot, The Big Cattle Drive: what they count', () => {
  const mine = board({ m: [card('A', { race: 'Beast' }), card('B', { race: 'Beast' }), card('C', { race: 'Winged Beast' })] });
  const theirs = board({ m: [1, 2, 3, 4, 5].map((n) => card(`F${n}`)) });
  assert.equal(count(effectsOf('Pineapple Blast')[0].steps[0], mine, [], 0, theirs).step.pick.n, 2);
  assert.equal(count(effectsOf('Feather Shot')[0].steps[0], mine).extraSet, 2);
  assert.equal(count(effectsOf('Feather Shot')[0].steps[0], board({ m: [card('A')] })).extraSet, 0);
  const cards = effectsOf('The Big Cattle Drive')[0].steps[0];
  assert.equal(countOf(cards.per, { mine, theirs }), 2);
});

test('One-Eyed Skill Gainer keeps the copy through the End Phase, and loses it off the field', () => {
  const eye = card('One-Eyed Skill Gainer'), foe = card('Number 39: Utopia', { type: 'XYZ Monster', frameType: 'xyz', desc: 'its text', user: 'kaiba' });
  const step = effectsOf('One-Eyed Skill Gainer')[0].steps[1];
  const r = run(step, board({ m: [eye] }), board({ m: [foe] }), [{ side: 'theirs', zone: 'monsters', index: 1, card: foe }], { self: { ...self(eye), id: eye.id, uid: eye.uid } });
  const got = slotOf({ hostBoard: r.mine }, 1);
  assert.deepEqual([got.name, got.desc], ['Number 39: Utopia', 'its text']);
  const before = lpBoth(room(board({ m: [got] }), board({ m: [foe] })));
  assert.equal(slotOf(applyTopRules(before, { ...before, duel: { ...before.duel, phase: 'end' } }), 1).name, 'Number 39: Utopia');
  const off = applyTopRules(before, { ...before, hostBoard: { ...board(), lifePoints: 8000, graveyard: [{ ...got, exists: false }] } });
  assert.equal(off.hostBoard.graveyard[0].name, 'One-Eyed Skill Gainer');
});

test('The Fabled Kudabbi, Dragunity Partisan, Iron Core of Koa\'ki Meiru', () => {
  const k = card('The Fabled Kudabbi');
  const safe = (hand) => !!shieldFor(k, { cause: 'effect', zone: 'monsters', own: board({ m: [k], hand }), other: board(), turn: 3, by: card('X') });
  assert.deepEqual([safe([]), safe([card('H')])], [true, false]);
  const host = card('Dragunity Host'), worn = card('Dragunity Partisan', { equipMonster: true, equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } });
  const on = lpBoth(room(board({ m: [host], s: [worn] }), board()));
  const with1 = applyTopRules(on, on);
  assert.equal(isTuner(slotOf(with1, 1)), true);
  const without = applyTopRules(with1, { ...with1, hostBoard: { ...with1.hostBoard, st: board().st } });
  assert.equal(isTuner(slotOf(without, 1)), false);
  const core = spellCard("Iron Core of Koa'ki Meiru");
  assert.deepEqual(drawChoices(board({ graveyard: [core] })).map((c) => c.kind), ['back']);
  const [cost, back] = effectsOf(core.name)[0].steps;
  const crab = card("Koa'ki Meiru Crusader"), mine = board({ graveyard: [core], hand: [crab, card('Other')] });
  assert.deepEqual(candidates({ mine, theirs: board(), step: cost }).map((c) => c.card.name), [crab.name]);
  const paid = run(cost, mine, board(), [{ side: 'mine', zone: 'hand', index: 0, card: crab }]);
  const got = candidates({ mine: paid.mine, theirs: board(), step: back, self: { side: 'mine', zone: 'graveyard', index: 0, id: core.id, uid: core.uid, card: core } });
  assert.deepEqual(got.map((c) => c.card.name), [core.name]);
});
