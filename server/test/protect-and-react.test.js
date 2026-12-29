// Protections (shared/shields.js), what goes instead, and cards that react to a destruction (batch 23, January 2027).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { applyRestrictions, canBeTargeted } from '../shared/restrictions.js';
import { shieldFor, markSaved, applyClearWater } from '../shared/shields.js';
import { applyBattleSubstitutes } from '../shared/unions.js';
import { findMoments } from '../shared/moments.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: 'x', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'battle', turnPlayer: 'yugi', log: [], ...duel } });
const K = { user: 'kaiba' };
const SPELL = st('Some Spell', { race: 'Normal' }), TRAP = st('Some Trap', { type: 'Trap Card', race: 'Normal' });
const cardAt = (b, i, row = 'm1') => b[row][i].card || b[row][i];
const off = (c) => ({ ...c, exists: false });
const x = (cause, own, other, more = {}) => ({ cause, zone: 'monsters', own, other, turn: 3, ...more });
// `side`'s card at `index` is destroyed by a card effect of mine.
const wreck = (mine, theirs, side, index, { zone = 'monsters', by = SPELL, target = false, turn = 3 } = {}) => {
  const row = (side === 'mine' ? mine : theirs)[zone === 'monsters' ? 'm1' : 'st'];
  const card = row[index].card || row[index];
  return applyStep({ mine, theirs, step: { do: 'move', to: 'graveyard', destroy: true, pick: { n: 1, target, from: [zone], side, filter: { kind: 'card' } } }, picks: [{ side, zone, index, card }], me: 'yugi', opponent: 'kaiba', turn, self: { card: by, zone: 'spelltraps', index: 1, id: by.id } });
};
const there = (r, side, i, row = 'm1') => !!cardAt(r[side], i, row).exists;

test('protections from battle: whose turn, how many times, and by what', () => {
  const wing = mon('Shield Wing');
  let b = board({ m: [wing] });
  assert.deepEqual(shieldFor(wing, x('battle', b, board())), { by: null, once: true });
  const twice = markSaved(markSaved(wing, 3), 3);
  assert.equal(shieldFor(twice, x('battle', b, board())), null);
  assert.ok(shieldFor(twice, { ...x('battle', b, board()), turn: 4 })); // a new turn
  assert.equal(shieldFor(wing, x('effect', b, board())), null);

  // Silverwind: only the first "Blackwing", only on the opponent's turn.
  const silver = mon('Blackwing - Silverwind the Ascendant'), bora = mon('Blackwing - Bora the Spear');
  b = board({ m: [silver, bora] });
  assert.ok(shieldFor(bora, x('battle', b, board())));
  assert.equal(shieldFor(bora, x('battle', b, board(), { attacking: true })), null);
  assert.equal(shieldFor(bora, x('battle', board({ m: [markSaved(silver, 3), bora] }), board())), null);

  // Number Wall covers both fields, and only another "Number" gets past it.
  const n = mon('Number 39: Utopia', 2500, 2000, { frameType: 'xyz' });
  const wall = board({ s: [st('Number Wall')] });
  assert.ok(shieldFor(n, x('battle', board({ m: [n] }), wall, { foe: mon('Dragon') })));
  assert.equal(shieldFor(n, x('battle', board({ m: [n] }), wall, { foe: mon('Number 17: Leviathan Dragon') })), null);

  const zombie = mon('Reborn Zombie');
  assert.ok(shieldFor(zombie, x('battle', board({ m: [zombie] }), board())));
  assert.equal(shieldFor(zombie, x('battle', board({ m: [zombie], hand: [mon('A')] }), board())), null);
  assert.equal(shieldFor({ ...wing, negated: true }, x('battle', b, board())), null);
  assert.equal(shieldFor({ ...wing, set: true }, x('battle', b, board())), null);
});

test('Dragon Shield: no destruction and no battle damage; Safe Zone: no direct attack', () => {
  const dragon = mon('Weak Dragon', 500, 500, { race: 'Dragon', ...K });
  const shield = st('Dragon Shield', { race: 'Equip', ...K, equippedTo: { board: 'guestBoard', index: 1, id: dragon.id } });
  const big = mon('Big', 3000);
  const go = (s) => applyRestrictions({ attackerDestroyed: false, targetDestroyed: true, damageToDefender: 2500, damageToAttacker: 0, notes: [] }, big, dragon, { attackerBoard: board({ m: [big] }), defenderBoard: board({ m: [dragon], s }), turn: 3 });
  assert.equal(go([shield]).targetDestroyed, false);
  assert.equal(go([shield]).damageToDefender, 0);
  assert.equal(go([]).targetDestroyed, true);
  assert.equal(go([]).damageToDefender, 2500);

  const mine = mon('Guarded');
  const zone = st('Safe Zone', { type: 'Trap Card', equippedTo: { board: 'hostBoard', index: 1, id: mine.id } });
  const own = board({ m: [mine], s: [zone] });
  assert.equal(canBeTargeted(mine, { byOwner: false, board: own, other: board() }), false);
  assert.equal(canBeTargeted(mine, { byOwner: true, board: own, other: board() }), true);
});

test('protections from card effects: Spells, Traps, targeting and the opponent', () => {
  const sniper = mon('Evil HERO Infernal Sniper', 2000, 2500, K);
  assert.equal(there(wreck(board(), board({ m: [sniper] }), 'theirs', 1), 'theirs', 1), true);
  assert.equal(there(wreck(board(), board({ m: [sniper] }), 'theirs', 1, { by: TRAP }), 'theirs', 1), false);
  const ddd = mon('Different Dimension Dragon', 1200, 1500, K);
  assert.equal(there(wreck(board(), board({ m: [ddd] }), 'theirs', 1), 'theirs', 1), true);
  assert.equal(there(wreck(board(), board({ m: [ddd] }), 'theirs', 1, { target: true }), 'theirs', 1), false);
  // White Dragon Ninja: Spells and Traps, Set ones too.
  const ninja = mon('White Dragon Ninja', 2700, 1200, K);
  const set = st('Hidden', { set: true, ...K });
  assert.equal(there(wreck(board(), board({ m: [ninja], s: [set] }), 'theirs', 1, { zone: 'spelltraps' }), 'theirs', 1, 'st'), true);
  assert.equal(there(wreck(board(), board({ s: [set] }), 'theirs', 1, { zone: 'spelltraps' }), 'theirs', 1, 'st'), false);
  // Clock Resonator: once a turn.
  const clock = mon('Clock Resonator', 1200, 600, { defensePosition: true, ...K });
  const r = wreck(board(), board({ m: [clock] }), 'theirs', 1);
  assert.equal(there(r, 'theirs', 1), true);
  assert.equal(there(wreck(r.mine, r.theirs, 'theirs', 1), 'theirs', 1), false);
});

test('something else goes instead, against card effects', () => {
  const lady = mon('Lady of D.', 1500, 1100, K);
  const small = mon('Small Dragon', 500, 0, { race: 'Dragon', ...K }), large = mon('Large Dragon', 3000, 0, { race: 'Dragon', ...K });
  let r = wreck(board(), board({ m: [lady], hand: [off(large), off(small)] }), 'theirs', 1);
  assert.equal(there(r, 'theirs', 1), true);
  assert.deepEqual(r.theirs.hand.map((c) => c.name), ['Large Dragon']);
  assert.deepEqual(r.theirs.graveyard.map((c) => c.name), ['Small Dragon']);
  assert.equal(there(wreck(board(), board({ m: [lady] }), 'theirs', 1), 'theirs', 1), false);
  // Archfiend Giant: 500 LP, once while it is face-up.
  const giant = mon('Archfiend Giant', 2400, 1000, K);
  r = wreck(board(), board({ m: [giant] }), 'theirs', 1);
  assert.equal(r.theirs.lifePoints, 7500);
  r = wreck(r.mine, r.theirs, 'theirs', 1);
  assert.equal(there(r, 'theirs', 1), false);
  assert.equal(r.theirs.graveyard[0].giantUsed, undefined);
  // Maestroke: another "Djinn" detaches its own material.
  const mat = off(mon('Material', 0, 0, K));
  const djinn = mon('Muzurhythm the String Djinn', 1500, 1000, { frameType: 'xyz', xyzMaterials: [mat], ...K });
  r = wreck(board(), board({ m: [mon('Maestroke the Symphony Djinn', 1800, 2300, { frameType: 'xyz', ...K }), djinn] }), 'theirs', 2);
  assert.equal(there(r, 'theirs', 2), true);
  assert.equal(cardAt(r.theirs, 2).xyzMaterials.length, 0);
  assert.deepEqual(r.theirs.graveyard.map((c) => c.name), ['Material']);
});

test('something else goes instead, in battle (the server rule)', () => {
  const cusillu = mon('Earthbound Immortal Cusillu', 2800, 2400, K), ape = mon('Ape', 100, 100, K), big = mon('Big', 3000);
  const before = room(board({ m: [big] }), board({ m: [cusillu, ape] }), { pendingAttack: { at: 1, by: 'yugi', attackerIndex: 1, attackerId: big.id, targetIndex: 1, targetId: cusillu.id } });
  const after = { ...before, guestBoard: { ...board({ m: [empty(), ape] }), graveyard: [off(cusillu)] }, duel: { ...before.duel, pendingAttack: null } };
  const out = applyBattleSubstitutes(before, after);
  assert.equal(cardAt(out.guestBoard, 1).name, 'Earthbound Immortal Cusillu');
  assert.equal(!!cardAt(out.guestBoard, 2).exists, false);
  assert.deepEqual(out.guestBoard.graveyard.map((c) => c.name), ['Ape']);
  assert.equal(out.hostBoard.lifePoints, 4000);
});

test('Torrential Reborn brings back what was destroyed, for 500 each', () => {
  const fish = mon('Fish', 1000, 0, { attribute: 'WATER' }), rock = mon('Rock');
  const trap = st('Torrential Reborn', { type: 'Trap Card', race: 'Normal', set: true, setTurn: 1 });
  const before = room(board({ m: [fish, rock], s: [trap] }), board());
  const dead = [fish, rock].map((c) => ({ ...off(c), destroyedTurn: 3 }));
  const after = { ...before, hostBoard: { ...board({ s: [trap] }), graveyard: dead } };
  const hits = findMoments(before, after, { me: 'yugi', board: 'hostBoard' });
  assert.equal(hits.length, 1);
  // No WATER monster among them: nothing.
  const dry = { ...before, hostBoard: { ...before.hostBoard, m1: board({ m: [empty(), rock] }).m1 } };
  assert.equal(findMoments(dry, { ...after, hostBoard: { ...after.hostBoard, graveyard: [dead[1]] } }, { me: 'yugi', board: 'hostBoard' }).length, 0);
  const steps = parseActions(trap).effects[0].steps;
  const step = withCount(steps[0], after.hostBoard, [], 0, null, { self: { card: trap, gained: dead.map((c) => c.id) }, turn: 3 });
  assert.deepEqual(candidates({ step, mine: after.hostBoard, theirs: after.guestBoard }).map((c) => c.card.name).sort(), ['Fish', 'Rock']);
});

test('older wordings with a comma are read, and "except by battle" is told apart', () => {
  const p = parseActions({ ...mon('Comma Test'), id: 'comma-test-1', desc: 'When this card is destroyed by battle with a FIRE monster and sent to the Graveyard, inflict 800 damage to your opponent.' });
  assert.equal(p.effects.length, 1);
  const ptera = mon('Black Ptera', 1000, 500);
  const before = room(board({ m: [ptera] }), board(), { phase: 'main1' });
  const gone = (more) => ({ ...before, hostBoard: { ...board(), graveyard: [{ ...off(ptera), ...more }] } });
  assert.equal(findMoments(before, gone({ destroyedTurn: 3 }), { me: 'yugi', board: 'hostBoard' }).length, 1);
});

test('every new option and step on these cards is read', () => {
  for (const [name, n] of [['Safe Zone', 1], ['Impenetrable Attack', 2], ['Defensive Tactics', 1], ['Life Stream Dragon', 1], ["Miracle's Wake", 1]]) assert.equal(parseActions({ ...st(name), id: `read-${name}` }).effects.length, n, name);
  const lp = withCount(parseActions({ ...mon('Life Stream Dragon'), id: 'lsd' }).effects[0].steps[0], board({ lifePoints: 1500 }), [], 0, null, {});
  assert.equal(lp.amount, 2500);
});

test('Heart of Clear Water is destroyed once its monster has 1300 ATK', () => {
  const go = (atk) => { const m = mon('Fairy', atk); return applyClearWater(room(board({ m: [m], s: [st('Heart of Clear Water', { race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: m.id } })] }), board())); };
  assert.equal(!!cardAt(go(1200).hostBoard, 1, 'st').exists, true);
  assert.equal(!!cardAt(go(1300).hostBoard, 1, 'st').exists, false);
  assert.equal(go(1300).hostBoard.graveyard[0].name, 'Heart of Clear Water');
});

test('Winged Sage Falcos knows which monster it destroyed', () => {
  const falcos = mon('Winged Sage Falcos', 1700), prey = mon('Prey', 300, 300, K);
  const pendingAttack = { at: 1, by: 'yugi', attackerIndex: 1, attackerId: falcos.id, targetIndex: 1, targetId: prey.id };
  const go = (more) => {
    const p = { ...prey, ...more };
    const before = room(board({ m: [falcos] }), board({ m: [p] }), { pendingAttack });
    const after = { ...before, guestBoard: { ...board(), graveyard: [off(p)] }, duel: { ...before.duel, pendingAttack: null } };
    return findMoments(before, after, { me: 'yugi', board: 'hostBoard' });
  };
  assert.deepEqual(go({})[0].self.battled, { side: 'theirs', zone: 'graveyard', index: 0, id: prey.id });
  assert.equal(go({ defensePosition: true }).length, 0);
});
