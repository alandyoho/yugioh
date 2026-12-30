// Batch 69 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { battleNegator } from '../shared/triggers.js';
import { isUnaffected, materialBlock } from '../shared/restrictions.js';
import { withCount, applyStep, ownNeedsProblem, candidates } from '../shared/card-actions.js';
import { applyTopEvents } from '../shared/top-rules.js';
import { currentStats } from '../shared/stats.js';
import { applyRoomRules } from '../src/rules.js';

let id = 17950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Continuous', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };
const attack = (a, t) => ({ phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: 1 } });
const names = (list) => list.filter(Boolean).map((c) => c.name);
const equip = (name, host, more = {}) => card(name, { type: 'Spell Card', race: 'Equip', equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid }, ...more });

test('Meklord Army of Wisel answers another Meklord attacking a Defense Position monster', () => {
  const w = card('Meklord Army of Wisel'), a = card('Meklord Army of Granel'), at = (o) => foe({ ...o });
  const go = (attacker, target) => {
    const i = attacker === w ? 1 : 2, m = [w, a];
    const after = room(board({ m }), board({ m: [target] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: attacker.id, attackerUid: attacker.uid, attackerIndex: i, targetId: target.id, targetUid: target.uid, targetIndex: 1, status: 'declared' } });
    return findMoments(room(board({ m }), board({ m: [target] }), { phase: 'battle' }), after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === w.name).length;
  };
  assert.deepEqual([go(a, at({ defensePosition: true })), go(a, at({})), go(w, at({ defensePosition: true }))], [1, 0, 0]);
});
test('Element Doom negates while an EARTH monster is up; Mermaid Archer gains 800', () => {
  const d = card('Element Doom', { attribute: 'DARK' }), dead = foe({ type: 'Effect Monster', attribute: 'DARK' });
  assert.equal(!!battleNegator(d, board({ m: [d, card('E', { attribute: 'EARTH' })] }), dead, board()), true);
  assert.equal(!!battleNegator(d, board({ m: [d] }), dead, board()), false);
  const ma = card('Mermaid Archer', { atk: 1400 });
  const atk = (s) => currentStats(room(board({ m: [ma], s }), board()), 'hostBoard', 1).atk;
  assert.deepEqual([atk([]), atk([equip('Fish', ma, { type: 'Effect Monster', equipMonster: true })])], [1400, 2200]);
});
test('Lunatite shields from the opponent\'s Spells; Bearman is only for a FIRE Warrior', () => {
  const h = card('H'), own = board({ m: [h], s: [equip('Metallizing Parasite - Lunatite', h, { type: 'Union Effect Monster', user: 'yugi' })] });
  const by = (user) => card('S', { type: 'Spell Card', user });
  assert.deepEqual([isUnaffected(h, { by: by('kaiba'), own, other: board() }), isUnaffected(h, { by: by('yugi'), own, other: board() })], [true, false]);
  const b = card('Coach Captain Bearman', { desc: 'This card cannot be used as an Xyz Material for an Xyz Summon, except for the Xyz Summon of a FIRE Warrior-Type monster.' });
  assert.equal(materialBlock(b, 'xyz', { attribute: 'FIRE', race: 'Warrior' }), null);
  assert.ok(materialBlock(b, 'xyz', { attribute: 'FIRE', race: 'Beast' }));
  assert.ok(materialBlock(b, 'xyz', { attribute: 'DARK', race: 'Warrior' }));
});
test('Gimmick Puppet Shadow Feeler is banished when it was a material', () => {
  const p = card('Gimmick Puppet Shadow Feeler', { exists: false }), x = card('X', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [p] });
  const out = applyTopEvents(room(board({ m: [x] }), board()), room(board({ m: [{ ...x, xyzMaterials: [] }], graveyard: [p] }), board()), 'yugi');
  assert.deepEqual([names(out.hostBoard.graveyard), names(out.hostBoard.banishedZone)], [[], [p.name]]);
  const other = applyTopEvents(room(board({ hand: [p] }), board()), room(board({ graveyard: [p] }), board()), 'yugi');
  assert.deepEqual(names(other.hostBoard.graveyard), [p.name]);
});
test('Venom Swamp destroys a monster its counters brought to 0', () => {
  const swamp = card('Venom Swamp', { type: 'Spell Card', race: 'Field' });
  const go = (atk, counters) => { const m = foe({ atk, counters, counterOf: 'Venom' }); const r = room(board({ s: [swamp] }), board({ m: [m] })); const out = applyRoomRules(r, { ...r, duel: { ...r.duel, note: 1 } }, {}); return names(out.guestBoard.graveyard).length; };
  assert.equal(go(1000, 2), 1);
  assert.equal(go(1000, 1), 0);
  assert.equal(go(1000, 0), 0);
});
test('Greed Quasar, Gustkraken, Vylon Sphere and D - Formation', () => {
  const q = card('Greed Quasar', { level: 7 }), dead = foe({ level: 4, exists: false });
  const mine = board({ m: [q] }), theirs = board({ graveyard: [dead] });
  const lv = withCount({ do: 'level', pick: { self: true }, by: 1, levelOfLast: true, killed: true }, mine, [], 0, null, { theirs, self: { zone: 'monsters', index: 1, side: 'mine', battled: { side: 'theirs', zone: 'graveyard', index: 0, id: dead.id, uid: dead.uid } } });
  assert.equal(lv.by, 4);
  const a = foe({ name: 'A' }), b = foe({ name: 'B' }), t = board({ hand: [a, b] });
  const among = withCount({ do: 'move', to: 'deck', pick: { from: ['hand'], side: 'theirs', filter: { kind: 'card' }, n: 1, amongLast: true } }, board(), [{ card: b, side: 'theirs', zone: 'hand', index: 1 }], 1, null, { theirs: t });
  assert.deepEqual(candidates({ mine: board(), theirs: t, step: among }).map((o) => o.card.name), ['B']);
  const host = card('Host'), sphere = equip('Vylon Sphere', host), spell = card('Axe', { type: 'Spell Card', race: 'Equip', exists: false });
  const r = applyStep({ mine: board({ m: [host], graveyard: [spell] }), theirs: board(), step: { do: 'equipHere', host: true, pick: {} }, picks: [{ side: 'mine', zone: 'graveyard', index: 0, id: spell.id, uid: spell.uid, card: spell }], self: { zone: 'graveyard', side: 'mine', index: 0, id: sphere.id, uid: sphere.uid, card: sphere }, me: 'yugi', opponent: 'kaiba', boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  const on = r.mine.st.map((z) => (z && z.card ? z.card : z)).find((c) => c && c.exists);
  assert.deepEqual([on.name, on.equippedTo.index, on.equippedTo.id], ['Axe', 1, host.id]);
  assert.ok(ownNeedsProblem({ ownNeeds: { counters: 2 } }, board(), card('D', { counters: 1 }), {}));
  assert.equal(ownNeedsProblem({ ownNeeds: { counters: 2 } }, board(), card('D', { counters: 2 }), {}), null);
});
