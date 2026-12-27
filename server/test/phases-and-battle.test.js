import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { findTriggers } from '../shared/triggers.js';
import { parseActions, triggerOf } from '../shared/card-actions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { findResponses } from '../shared/attack-responses.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = (m1 = {}, extra = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m1[i]) || empty()), st: [null, 1, 2, 3, 4, 5, 6].map(() => empty()), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...extra });
const room = (duel, a = {}, b = {}, more = {}) => ({ host: 'a', opponent: 'b', hostBoard: board(a, more.a), guestBoard: board(b, more.b), duel: { startedAt: 1, turn: 3, turnPlayer: 'a', log: [], ...duel } });
const mon = (id, name, desc, extra = {}) => ({ id, name, desc, type: 'Effect Monster', race: 'Warrior', level: 4, atk: 1800, def: 1000, exists: true, user: extra.user || 'a', ...extra });

const HORUS = 'This card cannot be Special Summoned except with "Level Up!". During the End Phase, if this card destroyed a monster by battle this turn: You can send this face-up card to the Graveyard; Special Summon 1 "Horus the Black Flame Dragon LV8" from your hand or Deck.';

test('the reader: phase starts and battle moments', () => {
  assert.deepEqual(triggerOf('During your End Phase: Draw 1 card.'), { trigger: 'phase', phase: 'end', turn: 'mine' });
  assert.deepEqual(triggerOf("During each of your opponent's Standby Phases: Your opponent draws 1 card."), { trigger: 'phase', phase: 'standby', turn: 'opponent' });
  assert.deepEqual(triggerOf('At the end of the Battle Phase, if this card attacked or was attacked: You can shuffle it into the Deck.'), { trigger: 'phase', phase: 'battleEnd', battledThisTurn: true });
  // A condition it can't check: still the player's to use.
  assert.equal(triggerOf('During your End Phase, if you control no Spell or Trap Cards: Draw 1 card.'), null);
  // The server's own End Phase rule (the Dragon Rulers).
  assert.equal(triggerOf("During your opponent's End Phase, if this card was Special Summoned: Return it to the hand."), null);
  assert.deepEqual(triggerOf('At the end of the Damage Step, if this card battled a Warrior or Spellcaster-Type monster: Destroy that monster.'), { trigger: 'battled', races: ['Warrior', 'Spellcaster'] });
  assert.deepEqual(triggerOf("When this card declares an attack on an opponent's monster: You can draw 1 card."), { trigger: 'attacks', onMonster: true });
  const dmoc = parseActions(mon(1, 'Dark Magician of Chaos', "If this card destroys an opponent's monster by battle, after damage calculation: Banish that opponent's monster."));
  assert.equal(dmoc.effects[0].trigger, 'battleKill');
  assert.ok(dmoc.effects[0].steps[0].pick.battled);
});

test('an End Phase effect is offered when the End Phase starts, only if its condition holds', () => {
  const horus = mon(10, 'Horus the Black Flame Dragon LV6', HORUS, { level: 6 });
  const before = room({ phase: 'main2', battled: { turn: 3, ids: [10, 20], kills: [10] } }, { 1: horus });
  const after = room({ phase: 'end', battled: { turn: 3, ids: [10, 20], kills: [10] } }, { 1: horus });
  const found = findTriggers(before, after, { me: 'a', board: 'hostBoard' });
  assert.equal(found.length, 1);
  assert.equal(found[0].card.name, 'Horus the Black Flame Dragon LV6');
  assert.match(found[0].what, /End Phase/);
  // It didn't destroy a monster this turn.
  const quiet = { ...after, duel: { ...after.duel, battled: { turn: 3, ids: [], kills: [] } } };
  assert.equal(findTriggers({ ...before, duel: { ...before.duel, battled: quiet.duel.battled } }, quiet, { me: 'a', board: 'hostBoard' }).length, 0);
  // Your opponent's screen doesn't offer your card.
  assert.equal(findTriggers(before, after, { me: 'b', board: 'guestBoard' }).length, 0);
});

test("the turn matters: \"During your opponent's Standby Phase\" isn't offered in your own", () => {
  const card = mon(10, 'Mirage of Nightmare-ish', "Once per turn, during your opponent's Standby Phase: Draw 1 card.", { type: 'Spell Card', race: 'Continuous' });
  const st = (c) => ({ st: [null, c, ...[2, 3, 4, 5, 6].map(empty)] });
  const mine = room({ phase: 'draw' }, {}, {}, { a: st(card) });
  const mineStandby = room({ phase: 'standby' }, {}, {}, { a: st(card) });
  assert.equal(findTriggers(mine, mineStandby, { me: 'a', board: 'hostBoard' }).length, 0);
  const theirs = { ...mine, duel: { ...mine.duel, turnPlayer: 'b', turn: 4 } };
  const theirsStandby = { ...mineStandby, duel: { ...mineStandby.duel, turnPlayer: 'b', turn: 4 } };
  assert.equal(findTriggers(theirs, theirsStandby, { me: 'a', board: 'hostBoard' }).length, 1);
});

test('a Standby Phase payment stays the server\'s, not offered again', () => {
  const peace = mon(10, 'Messenger of Peace', 'Monsters with 1500 or more ATK cannot declare an attack. Once per turn, during your Standby Phase, pay 100 LP or destroy this card.', { type: 'Spell Card', race: 'Continuous' });
  const st = { st: [null, peace, ...[2, 3, 4, 5, 6].map(empty)] };
  const found = findTriggers(room({ phase: 'draw' }, {}, {}, { a: st }), room({ phase: 'standby' }, {}, {}, { a: st }), { me: 'a', board: 'hostBoard' });
  assert.equal(found.length, 0);
});

test('the server records which monster destroyed the other by battle', () => {
  const attacker = mon(10, 'Attacker', '');
  const target = mon(20, 'Target', '', { user: 'b' });
  const pa = { by: 'a', status: 'declared', attackerIndex: 1, attackerId: 10, targetIndex: 1, targetId: 20 };
  const declared = applyRoomRules(room({ phase: 'battle' }, { 1: attacker }, { 1: target }), room({ phase: 'battle', pendingAttack: pa, attacks: [1] }, { 1: attacker }, { 1: target }), { trusted: true });
  const doneRoom = { ...declared, guestBoard: { ...declared.guestBoard, m1: declared.guestBoard.m1.map((s, i) => (i === 1 ? empty() : s)), graveyard: [{ ...target, exists: false }] }, duel: { ...declared.duel, pendingAttack: null } };
  const done = applyRoomRules(declared, doneRoom, { trusted: true });
  assert.deepEqual(done.duel.battled.kills, [10]);
});

test('Big Shield Gardna changes to Attack Position after it is attacked', () => {
  const gardna = mon(20, 'Big Shield Gardna', 'If this card is attacked, change it to Attack Position at the end of the Damage Step.', { user: 'b', defensePosition: true, atk: 100, def: 2600 });
  const attacker = mon(10, 'Attacker', '');
  const pa = { by: 'a', status: 'declared', attackerIndex: 1, attackerId: 10, targetIndex: 1, targetId: 20 };
  const declared = applyRoomRules(room({ phase: 'battle' }, { 1: attacker }, { 1: gardna }), room({ phase: 'battle', pendingAttack: pa, attacks: [1] }, { 1: attacker }, { 1: gardna }), { trusted: true });
  const done = applyRoomRules(declared, { ...declared, duel: { ...declared.duel, pendingAttack: null } }, { trusted: true });
  assert.equal(done.guestBoard.m1[1].defensePosition, false);
});

test("Ancient Gear Golem's attack: no Spells or Traps from its opponent", () => {
  const golem = mon(10, 'Ancient Gear Golem', 'Cannot be Special Summoned. If this card attacks a Defense Position monster, inflict piercing battle damage. If this card attacks, your opponent cannot activate any Spell/Trap Cards until the end of the Damage Step.', { atk: 3000, level: 8 });
  const pa = { by: 'a', status: 'declared', attackerIndex: 1, attackerId: 10, attackerName: 'Ancient Gear Golem', targetIndex: null, targetId: null };
  const declared = applyRoomRules(room({ phase: 'battle' }, { 1: golem }), room({ phase: 'battle', pendingAttack: pa, attacks: [1] }, { 1: golem }), { trusted: true });
  assert.equal(declared.duel.pendingAttack.lockSpellTraps, true);
  const force = { id: 99, name: 'Mirror Force', type: 'Trap Card', race: 'Normal', exists: true, set: true, user: 'b', desc: '' };
  assert.match(lockProblems(declared, 'b', { kind: 'activate', card: force, from: 'field' }).join(' '), /can't activate Spell or Trap/);
  assert.equal(lockProblems(declared, 'a', { kind: 'activate', card: force, from: 'field' }).length, 0);
  const b = board({}, { st: [null, force, ...[2, 3, 4, 5, 6].map(empty)] });
  assert.equal(findResponses({ board: b, duel: declared.duel, pending: declared.duel.pendingAttack }).length, 0);
});

test("Red Dragon Archfiend destroys your monsters that didn't attack, in your End Phase", () => {
  const rda = mon(10, 'Red Dragon Archfiend', 'During your End Phase: Destroy all other monsters you control that did not declare an attack this turn.', { type: 'Synchro Monster', atk: 3000 });
  const lazy = mon(11, 'Lazy', '');
  const busy = mon(12, 'Busy', '');
  const prev = room({ phase: 'main2', attacks: [3] }, { 1: rda, 2: lazy, 3: busy });
  const next = room({ phase: 'end', attacks: [3] }, { 1: rda, 2: lazy, 3: busy });
  const out = applyRoomRules(prev, next, { trusted: true });
  assert.equal(out.hostBoard.m1[2].card.exists, false);
  assert.equal(out.hostBoard.m1[3].name, 'Busy');
  assert.equal(out.hostBoard.m1[1].name, 'Red Dragon Archfiend');
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['Lazy']);
});

test('Ryu Kokki: only after battling a Warrior or Spellcaster', () => {
  const kokki = mon(10, 'Ryu Kokki', 'At the end of the Damage Step, if this card battled a Warrior or Spellcaster-Type monster: Destroy that monster.', { race: 'Zombie' });
  const run = (race) => {
    const foe = mon(20, 'Foe', '', { user: 'b', race });
    const pa = { by: 'b', status: 'declared', attackerIndex: 1, attackerId: 20, targetIndex: 1, targetId: 10 };
    const before = room({ phase: 'battle', turnPlayer: 'b', pendingAttack: pa }, { 1: kokki }, { 1: foe });
    const after = room({ phase: 'battle', turnPlayer: 'b', pendingAttack: null }, { 1: kokki }, { 1: foe });
    return findTriggers(before, after, { me: 'a', board: 'hostBoard' }).filter((t) => t.card.name === 'Ryu Kokki').length;
  };
  assert.equal(run('Warrior'), 1);
  assert.equal(run('Dragon'), 0);
});
