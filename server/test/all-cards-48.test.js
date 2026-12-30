// Round 48: answers from the hand, mixed Set monsters, and locks on a declared name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, treatedAs } from '../shared/card-actions.js';
import { applyRestrictions, materialBlock } from '../shared/restrictions.js';
import { simpleDirect } from '../shared/simple-rules.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { applyTopRules } from '../shared/top-rules.js';
import { findTriggers } from '../shared/triggers.js';
let id = 47950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



test('Shifting Shadows and Wandering Mummy: only the Set monsters change places', () => {
  const set = (n) => card(n, { set: true, defensePosition: true });
  const mine = board({ m: [set('A'), card('Up'), set('B'), GONE, set('C')] });
  const step = effectsOf('Shifting Shadows')[0].steps.find((s) => s.do === 'mixSets');
  const r = run(step, mine, board(), []);
  const names = [1, 2, 3, 4, 5].map((i) => (r.mine.m1[i].card || r.mine.m1[i]).name);
  assert.deepEqual([names[1], names[3]], ['Up', undefined]);
  assert.deepEqual([names[0], names[2], names[4]].sort(), ['A', 'B', 'C']);
  assert.ok(effectsOf('Wandering Mummy')[0].steps.some((s) => s.do === 'mixSets'));
});

test('Pain Painter: the monsters it changes can only be Synchro Material for a Zombie', () => {
  const c = card('A', { race: 'Zombie', onlySynchroFor: 'Zombie' });
  assert.equal(materialBlock(c, 'synchro', card('S', { race: 'Zombie' })), null);
  assert.match(materialBlock(c, 'synchro', card('S', { race: 'Dragon' })), /Zombie/);
  assert.equal(materialBlock(card('A'), 'synchro', card('S', { race: 'Dragon' })), null);
});

test('Dragunity Pilum: the equipped monster attacks directly for half', () => {
  const host = card('A', { atk: 2000 }), pilum = { ...card('Dragunity Pilum'), equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } };
  const mine = board({ m: [host], s: [pilum] }), bare = board({ m: [host] }), foe = board({ m: [card('B')] });
  assert.deepEqual([simpleDirect(host, { own: mine, other: foe }), simpleDirect(host, { own: bare, other: foe })], [true, false]);
  const go = (b) => applyRestrictions({ damageToAttacker: 0, damageToDefender: 2000, notes: [] }, host, null, { attackerBoard: b, defenderBoard: foe, turn: 3 }).damageToDefender;
  assert.deepEqual([go(mine), go(bare)], [1000, 2000]);
});

test("Star Cestus: answers a battle of another Battlin' Boxer", () => {
  const cestus = card("Number 105: Battlin' Boxer Star Cestus", { frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: [card('M')], desc: 'During either player\'s Battle Step, if a "Battlin\' Boxer" monster you control battles an opponent\'s monster: You can detach 1 Xyz Material from this card.' });
  const go = (name) => { const a = card(name), foe = card('B'); const mine = board({ m: [a, cestus] }), theirs = board({ m: [foe] });
    return damageStepOptions(room(mine, theirs, { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerIndex: 1, attackerName: name, targetId: foe.id, targetIndex: 1, status: 'damageStep' } }), 'attacker').filter((o) => o.card.name === cestus.name).length; };
  assert.deepEqual([go("Battlin' Boxer Switchitter"), go('Other')], [1, 0]);
});

test('Hillen the Tengu-wind: 2000 or more from a direct attack', () => {
  const go = (amount, target) => {
    const a = card('B', { user: 'kaiba', atk: amount }), mine = board({ m: target ? [card('T')] : [], graveyard: [card('Blackwing - Hillen the Tengu-wind', { exists: false }), card('Blackwing - Gale the Whirlwind', { exists: false, level: 3 })] }), foe = board({ m: [a] });
    const before = room(mine, foe, { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', attackerId: a.id, attackerIndex: 1, attackerName: 'B', targetId: target ? mine.m1[1].id : null, targetIndex: target ? 1 : null, status: 'damageStep' } });
    const after = { ...before, hostBoard: { ...mine, lifePoints: 8000 - amount }, duel: { ...before.duel, pendingAttack: null } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.trigger === 'tookDamage').length;
  };
  assert.deepEqual([go(2500), go(1900), go(2500, true)], [1, 0, 0]);
});

test('Pain Painter: has its other name only while face-up on the field', () => {
  assert.deepEqual([{}, { set: true }, { exists: false }].map((m) => treatedAs(card('Pain Painter', m)).includes('Plaguespreader Zombie')), [true, false, false]);
});

test('Psychic Tuning: Level x 400 once, when it goes to the graveyard', () => {
  const m = card('P', { race: 'Psychic', level: 3 }), t = card('Psychic Tuning', { type: 'Trap Card', frameType: 'trap', equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid, bond: true } });
  const off = (c) => ({ ...c, exists: false, equippedTo: undefined });
  const before = room(board({ m: [m], s: [t], lifePoints: 8000 }), board()), after = room(board({ m: [m], graveyard: [off(t)] }), board());
  const lp = (a, b) => applyTopRules(a, b, 'yugi').hostBoard.lifePoints;
  assert.deepEqual([lp(before, after), lp(after, after), lp(before, room(board({ m: [m], hand: [off(t)] }), board()))], [6800, 8000, 8000]);
});
