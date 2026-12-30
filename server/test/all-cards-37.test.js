// Batch 89: cards that wear another card, or are worn by one, and what the server keeps for them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep } from '../shared/card-actions.js';
import { equipStopsAttack } from '../shared/restrictions.js';
import { statRuleChange, BATTLE_RULES } from '../shared/stat-rules.js';
import { applyTopRules } from '../shared/top-rules.js';
import { copyKey } from '../shared/copies.js';
import { findTriggers } from '../shared/triggers.js';

let id = 36950;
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


const on = (name, host, more = {}) => trap(name, { equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid }, ...more });
// A battle that just finished: yugi's attacker against kaiba's target; after changes the boards.
const fight = (mine, theirs, after = {}, target = true) => {
  const a = slotOf({ hostBoard: mine }, 1), t = target ? slotOf({ guestBoard: theirs }, 1, 'guestBoard') : null;
  const pendingAttack = { by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: t ? 1 : null, targetId: t ? t.id : null, targetUid: t ? t.uid : null };
  const r = lpBoth(room(mine, theirs, { phase: 'battle', pendingAttack }));
  return applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, ...(after.mine || {}) }, guestBoard: { ...r.guestBoard, ...(after.theirs || {}) }, duel: { ...r.duel, pendingAttack: null } });
};

test('Mucus Yolk: 1000 ATK in the next Standby Phase for each time it dealt damage', () => {
  const hit = fight(board({ m: [card('Mucus Yolk')] }), board(), { theirs: { lifePoints: 8000 - 500 } }, false);
  assert.equal(slotOf(hit, 1).yolkDue, 1);
  const go = (turn, turnPlayer, phase) => slotOf(applyTopRules({ ...hit, duel: { ...hit.duel, turn, turnPlayer, phase: 'draw' } }, { ...hit, duel: { ...hit.duel, turn, turnPlayer, phase } }), 1);
  assert.equal(go(4, 'kaiba', 'standby').yolkDue, 1);
  assert.deepEqual([go(5, 'yugi', 'standby').gained.atk, go(5, 'yugi', 'standby').yolkDue], [1000, null]);
});

test('Hyper Psychic Blaster gains what it pierced for', () => {
  const lp = (defensePosition) => fight(board({ m: [card('Hyper Psychic Blaster', { type: 'Synchro Monster' })] }), board({ m: [card('Foe', { user: 'kaiba', defensePosition })] }), { theirs: { lifePoints: 7000 } }).hostBoard.lifePoints;
  assert.deepEqual([lp(true), lp(false)], [9000, 8000]);
});

test('Iron Chain Snake: 800 less, and a mill of its host\'s Level when that is destroyed by battle', () => {
  assert.deepEqual(statRuleChange(card('Iron Chain Snake'), { equipped: true }), { atk: -800, def: -800 });
  const host = card('Host', { user: 'kaiba', level: 4 });
  const theirs = board({ m: [host] });
  const snake = on('Iron Chain Snake', host, { equippedTo: { board: 'guestBoard', index: 1, id: host.id, uid: host.uid } });
  const go = (s) => fight(board({ m: [card('A')], s }), theirs, { theirs: { m1: board().m1, graveyard: [{ ...host, exists: false }] } }).guestBoard.returning;
  assert.deepEqual(go([snake]), [{ mill: 4 }]);
  assert.equal(go([]), undefined);
});

test('Departed is banished when destroyed by battle or sent from the hand, not when sent from the field', () => {
  const gone = card('Destiny HERO - Departed'), dead = { ...gone, exists: false };
  const battled = fight(board({ m: [gone] }), board({ m: [card('Foe', { user: 'kaiba' })] }), { mine: { m1: board().m1, graveyard: [dead] } }).hostBoard;
  assert.deepEqual([battled.graveyard.length, battled.banishedZone.length], [0, 1]);
  const from = (before) => { const r = room({ ...board(), ...before }, board()); return applyTopRules(r, { ...r, hostBoard: { ...board(), graveyard: [dead] } }).hostBoard.graveyard.length; };
  assert.deepEqual([from({ hand: [dead] }), from({ m1: board({ m: [gone] }).m1 })], [0, 1]);
});

test('Super Crashbug switches the ATK and DEF of Attack Position monsters', () => {
  const change = (more) => statRuleChange(card('Super Crashbug'), { m: card('M', more), base: { atk: 1800, def: 1000 } });
  assert.deepEqual([change({}), change({ defensePosition: true })], [{ atk: -800, def: 800 }, null]);
});

test('Soul Devouring Bamboo Sword: skips their next Draw Phase while a Bamboo Sword is worn', () => {
  const sword = trap('Soul Devouring Bamboo Sword'), hero = card('Hero', { bambooBy: copyKey(sword) });
  const go = (s) => fight(board({ m: [hero], s }), board(), { theirs: { lifePoints: 7000 } }, false).duel.skipDraws;
  assert.deepEqual(go([sword, on('Broken Bamboo Sword', hero)]).map((x) => [x.user, x.turns]), [['kaiba', [4]]]);
  assert.equal(go([sword]), undefined);
  const step = effectsOf('Soul Devouring Bamboo Sword')[0].steps[0], other = card('Other');
  const mine = board({ m: [hero, other], s: [sword, on('Broken Bamboo Sword', hero)] }), theirs = board();
  assert.deepEqual(candidates({ mine, theirs, step: withCount(step, mine, [], 0, null, { theirs, turn: 3 }) }).map((o) => o.card.name), ['Hero']);
});

test('Stealth Union: every monster while it holds one, at half its ATK', () => {
  const truck = card('Super Vehicroid - Stealth Union', { type: 'Fusion Monster', atk: 3600 });
  const go = (s) => { const r = lpBoth(room(board({ m: [truck], s }), board())); return !!slotOf(applyTopRules(r, r), 1).sweeps; };
  assert.deepEqual([go([on('Held', truck, { equipMonster: true })]), go([on('Black Pendant', truck)]), go([])], [true, false, false]);
  const rule = BATTLE_RULES['Super Vehicroid - Stealth Union'].change;
  assert.deepEqual([rule({ isSelf: true, attacking: true, c: truck }).atk, rule({ isSelf: true, attacking: false, c: truck })], [-1800, null]);
});

test('At One With the Sword and Power-Up Adapter', () => {
  assert.equal(statRuleChange(trap('At One With the Sword'), { equipped: true }).atk, 800);
  const robot = card('Morphtronic Celfon', { atk: 100 }), pal = card('Pal', { atk: 1000 });
  const adapter = trap('Power-Up Adapter', { desc: 'After activation, treat this card as an Equip Card and equip it to 1 face-up "Morphtronic" monster you control. The equipped monster cannot attack.' });
  const s = { side: 'mine', zone: 'spelltraps', index: 1, id: adapter.id, uid: adapter.uid, card: adapter }, [wear, gain] = effectsOf('Power-Up Adapter')[0].steps;
  const start = board({ m: [robot, pal], s: [adapter] });
  const picks = candidates({ mine: start, theirs: board(), step: wear, self: s });
  assert.deepEqual(picks.map((p) => p.card.name), ['Morphtronic Celfon']);
  const mine = applyStep({ mine: start, theirs: board(), step: wear, picks, me: 'yugi', opponent: 'kaiba', self: s, turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } }).mine;
  assert.ok(equipStopsAttack(slotOf({ hostBoard: mine }, 1), [mine, board()]));
  const step = withCount(gain, mine, picks, 1, null, { theirs: board(), self: s, turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step, self: s }).map((p) => p.card.name), ['Pal']);
});

test('Cards equipped by an effect see their monster destroy another, by copy', () => {
  const x = card('Plain Swordsman'), foe = card('Foe', { user: 'kaiba' });
  const go = (name, index) => {
    const worn = trap(name, { equippedTo: { board: 'hostBoard', index, id: x.id } });
    const mine = board({ m: [x, card('Other')], s: [worn] });
    const before = lpBoth(room(mine, board({ m: [foe] }), { phase: 'battle', pendingAttack: { by: 'yugi', at: 1, attackerIndex: 1, attackerId: x.id, attackerUid: x.uid, targetIndex: 1, targetId: foe.id, targetUid: foe.uid, status: 'declared' } }));
    const after = { ...before, guestBoard: { ...board(), lifePoints: 8000, graveyard: [{ ...foe, exists: false }] }, duel: { ...before.duel, pendingAttack: null } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name);
  };
  assert.deepEqual([go('At One With the Sword', 1), go('Armory Arm', 1), go('At One With the Sword', 2)], [['At One With the Sword'], ['Armory Arm'], []]);
});
