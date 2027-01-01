// Round 47: monsters with a Summon of their own, equips in the Damage Step, and copied monsters.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { applyRestrictions } from '../shared/restrictions.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { currentStats } from '../shared/stats.js';

let id = 46950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });

const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));

const battle = (mine, theirs, status = 'damageStep') => room(mine, theirs, { phase: 'battle', turnPlayer: 'yugi', pendingAttack: { by: 'yugi', attackerId: mine.m1[1].id, attackerIndex: 1, attackerName: mine.m1[1].name, targetId: theirs.m1[1].id, targetIndex: 1, status } });
const worn = (name, host) => ({ ...card(name), equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid } });

test('Gwenhwyfar and Chimera Clad: an equipped card has an effect in the Damage Step', () => {
  const dark = card('A', { attribute: 'DARK' }), light = card('A', { attribute: 'LIGHT' }), foe = card('B');
  const go = (host, equip, role = 'attacker') => damageStepOptions(battle(board({ m: [host], s: [worn(equip, host)] }), board({ m: [foe] })), role).map((o) => [o.card.name, o.self.zone]);
  assert.deepEqual(go(dark, 'Gwenhwyfar, Queen of Noble Arms'), [['Gwenhwyfar, Queen of Noble Arms', 'spelltraps']]);
  assert.deepEqual(go(light, 'Gwenhwyfar, Queen of Noble Arms'), []);
  assert.deepEqual(go(light, 'DZW - Chimera Clad'), [['DZW - Chimera Clad', 'spelltraps']]);
});

test('Mermail Abyssbalaen: only on the turn of its Tribute, and only against Defense Position', () => {
  const go = (more, foe) => damageStepOptions(battle(board({ m: [card('Mermail Abyssbalaen', more)] }), board({ m: [card('B', foe)] })), 'attacker').length;
  assert.deepEqual([go({ balaenTurn: 3 }, { defensePosition: true }), go({}, { defensePosition: true }), go({ balaenTurn: 3 }, {})], [1, 0, 0]);
  const own = effectsOf('Mermail Abyssbalaen').find((e) => e.trigger === 'summoned'), duel = { turn: 3 };
  assert.equal(ownNeedsProblem(own, board(), card('Mermail Abyssbalaen', { byOwnEffect: 3 }), duel), null);
  assert.match(ownNeedsProblem(own, board(), card('Mermail Abyssbalaen'), duel), /own effect/);
});

test('Dreadmaster: only the other monsters are destroyed, and no battle damage this turn', () => {
  const step = effectsOf('Destiny HERO - Dreadmaster')[0].steps[0];
  assert.equal(step.pick.filter.exceptNamed, 'Destiny HERO');
  const hit = (more) => applyRestrictions({ damageToAttacker: 500, damageToDefender: 0, notes: [] }, card('A', more), card('B'), { attackerBoard: board(), defenderBoard: board(), turn: 3 }).damageToAttacker;
  assert.deepEqual([hit({ unhurtTurn: 3 }), hit({ unhurtTurn: 2 }), hit({})], [0, 500, 500]);
});

test('Chaos Chimera Dragon: a card from either graveyard becomes Xyz Material', () => {
  const dragon = card('Number C5: Chaos Chimera Dragon'), theirs = board({ graveyard: [card('Theirs', { exists: false })] }), mine = board({ m: [dragon] });
  const effect = effectsOf(dragon.name).find((e) => e.phase === 'battleEnd');
  assert.match(boardNeedsProblem(effect, mine, theirs, dragon), /2 or more/);
  assert.equal(boardNeedsProblem(effect, board({ graveyard: [card('Mine')] }), theirs, dragon), null);
  const r = run(effect.steps[2], mine, theirs, [{ side: 'theirs', zone: 'graveyard', index: 0, card: theirs.graveyard[0] }], { self: self(dragon) });
  assert.deepEqual([(r.mine.m1[1].card || r.mine.m1[1]).xyzMaterials.map((c) => c.name), r.theirs.graveyard.length], [['Theirs'], 0]);
});

test('Transforming Sphere: it gains the ATK of the monster equipped to it', () => {
  const sphere = card('Transforming Sphere', { atk: 100 }), held = { ...worn('B', sphere), atk: 1500, equipMonster: true };
  assert.equal(currentStats(room(board({ m: [sphere], s: [held] }), board()), 'hostBoard', 1).atk, 1600);
});

test('Archlord Zerato and Sophia: what they need on the field', () => {
  const zerato = effectsOf('Archlord Zerato')[1], sanctuary = spellCard('The Sanctuary in the Sky');
  assert.ok(boardNeedsProblem(zerato, board(), board(), card('Archlord Zerato')));
  assert.equal(boardNeedsProblem(zerato, board({ s: [sanctuary] }), board(), card('Archlord Zerato')), null);
  const frames = ['ritual', 'fusion', 'synchro', 'xyz'].map((frameType) => card(frameType, { frameType, type: `${frameType} Monster` })), sophia = effectsOf('Sophia, Goddess of Rebirth')[0];
  assert.equal(boardNeedsProblem(sophia, board({ m: frames.slice(0, 2) }), board({ m: frames.slice(2) }), card('Sophia, Goddess of Rebirth')), null);
  assert.ok(boardNeedsProblem(sophia, board({ m: frames.slice(0, 2) }), board({ m: frames.slice(2, 3) }), card('Sophia, Goddess of Rebirth')));
});

test('The Light Ruler: on tails, it loses 1000 ATK to negate what targets it', () => {
  const go = (more) => { const r = room(board(), board({ m: [card('Arcana Force EX - The Light Ruler', { atk: 4000, ...more })] }), { turnPlayer: 'yugi' });
    return findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: { by: 'yugi', board: 'hostBoard', kind: 'spell', name: 'X', id: 1, zone: 'spelltraps', index: 1, at: 5, turn: 3 }, room: r }).length; };
  assert.deepEqual([go({ arcana: 'tails' }), go({ arcana: 'heads' }), go({ arcana: 'tails', atk: 900 })], [1, 0, 0]);
});

test('Voltanis: up to as many cards as Fairies Tributed', () => {
  const step = effectsOf('Voltanis the Adjudicator')[0].steps[2], at = (race, index) => ({ side: 'mine', zone: 'monsters', index, card: card('A', { race }) });
  assert.equal(withCount(step, board(), [at('Fairy', 1), at('Fiend', 2), at('Fairy', 3)], 3).pick.n, 2);
});

test('Tuner\'s Scheme: the Synchro Monster taken is banished when it leaves', () => {
  const s = card('S', { frameType: 'synchro', type: 'Synchro Monster', user: 'kaiba' }), scheme = trap("Tuner's Scheme"), mine = board({ s: [scheme] });
  const r = run(effectsOf(scheme.name)[0].steps[0], mine, board({ m: [s] }), [{ side: 'theirs', zone: 'monsters', index: 1, card: s }], { self: { side: 'mine', zone: 'spelltraps', index: 1, id: scheme.id, uid: scheme.uid, card: scheme }, source: scheme });
  const taken = r.mine.m1.map((z) => (z && z.card) || z).find((c) => c && c.exists);
  assert.deepEqual([taken.name, taken.banishWhenLeaves], ['S', true]);
});

test('Boreas the Sharp: no damage, not destroyed, and the monster it attacked is destroyed', () => {
  const a = card('Blackwing - X', { boreasTurn: 3 }), b = card('B', { user: 'kaiba' });
  const r = applyRestrictions({ damageToAttacker: 700, damageToDefender: 0, attackerDestroyed: true, notes: [] }, a, b, { attackerBoard: board(), defenderBoard: board(), turn: 3 });
  assert.deepEqual([r.damageToAttacker, r.attackerDestroyed], [0, false]);
  const before = battle(board({ m: [a] }), board({ m: [b] })), after = { ...before, duel: { ...before.duel, pendingAttack: null } };
  assert.equal(applyTopRules(before, after, 'yugi').guestBoard.graveyard.length, 1);
});

test('X-Saber Souza: its Damage Step effect needs the Tribute that turn', () => {
  const go = (more) => damageStepOptions(battle(board({ m: [card('X-Saber Souza', more)] }), board({ m: [card('B')] })), 'attacker').length;
  assert.deepEqual([go({ souzaTurn: 3 }), go({ souzaTurn: 1 })], [1, 0]);
});

test('Vivid Knight: offered from the hand only when a LIGHT Beast-Warrior is attacked', () => {
  const go = (more) => {
    const mine = board({ m: [card('A', { attribute: 'LIGHT', race: 'Beast-Warrior', ...more })], hand: [card('Vivid Knight', { exists: false })] }), foe = board({ m: [card('B', { user: 'kaiba' })] });
    const before = room(mine, foe, { phase: 'battle', turnPlayer: 'kaiba' });
    const after = { ...before, duel: { ...before.duel, pendingAttack: { by: 'kaiba', attackerId: foe.m1[1].id, attackerIndex: 1, attackerName: 'B', targetId: mine.m1[1].id, targetIndex: 1, status: 'declared' } } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Vivid Knight').map((t) => t.self.battling && t.self.battling.index);
  };
  assert.deepEqual([go({}), go({ attribute: 'DARK' })], [[1], []]);
});
