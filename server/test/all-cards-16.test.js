// Batch 68 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { findTriggers } from '../shared/triggers.js';
import { notTargetedBy, simpleAttackProblems } from '../shared/simple-rules.js';
import { shieldFor } from '../shared/shields.js';
import { matchesFilter, parseActions, withCount, boardNeedsProblem, applyStep, candidates } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { upkeepOf } from '../shared/upkeep.js';
import { countdownOf } from '../shared/countdowns.js';
import { isUnaffected } from '../shared/restrictions.js';

let id = 16950;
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
const steps = (c, i = 0) => parseActions(c).effects[i].steps;
const T = { type: 'Trap Card', frameType: 'trap', race: 'Normal', atk: undefined, def: undefined };
const lib = (name, more = {}) => card(name, { ...({ 'Des Counterblow': { ...T, race: 'Continuous' }, 'Sand Moth': { atk: 1000, def: 2000 }, 'Skull Conductor': {}, 'Infernity Randomizer': {} }[name] || T), ...more });
const done = (a, more = {}) => ({ phase: 'battle', pendingAttack: { by: 'kaiba', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: null, targetIndex: null, status: 'declared', ...more } });
const seen = (before, after) => findMoments(before, after, { me: 'yugi', board: 'hostBoard' }).map((x) => x.card.name);

test('Direct attacks: Des Counterblow and Flashbang wait for the damage', () => {
  const a = foe(), blow = lib('Des Counterblow'), flash = lib('Flashbang', { set: true, setTurn: 1 }), vaccine = lib('Damage Vaccine Omega MAX', { set: true, setTurn: 1 });
  const s = [blow, flash, vaccine], before = room(board({ s, lifePoints: 8000 }), board({ m: [a], lifePoints: 8000 }), { ...done(a), turnPlayer: 'kaiba' });
  const after = (lifePoints) => room(board({ s, lifePoints }), board({ m: [a], lifePoints: 8000 }), { phase: 'battle', pendingAttack: null, turnPlayer: 'kaiba' });
  assert.deepEqual(seen(before, after(6500)).sort(), ['Damage Vaccine Omega MAX', 'Des Counterblow', 'Flashbang']);
  assert.deepEqual(seen(before, after(8000)), []);
  const hit = findMoments(before, after(6500), { me: 'yugi', board: 'hostBoard' }).find((x) => x.card.name === vaccine.name);
  assert.equal(hit.self.damage, 1500);
});
test('Tuner Capture takes only a Tuner used for that Synchro Summon', () => {
  const t = foe({ name: 'Used Tuner', type: 'Tuner Monster', exists: false }), n = foe({ name: 'Used', exists: false }), old = foe({ name: 'Old Tuner', type: 'Tuner Monster', exists: false });
  const syn = foe({ name: 'Syn', type: 'Synchro Monster', frameType: 'synchro', materialsUsed: [t, n].map((c) => ({ id: c.id, name: c.name })) });
  const mine = board(), theirs = board({ m: [syn], graveyard: [t, n, old] });
  const self = { zone: 'spelltraps', index: 1, side: 'mine', battled: { side: 'theirs', zone: 'monsters', index: 1 } };
  const step = withCount(steps(lib('Tuner Capture'))[0], mine, [], 0, null, { theirs, self });
  assert.deepEqual(candidates({ mine, theirs, self, step }).map((o) => o.card.name), ['Used Tuner']);
});
test('Sand Moth comes back only when it was face-down, with ATK and DEF switched', () => {
  const moth = lib('Sand Moth', { set: true, defensePosition: true }), up = { ...moth, set: false };
  const go = (was, more) => findTriggers(room(board({ m: [was] }), board()), room(board({ graveyard: [{ ...moth, exists: false, set: false, ...more }] }), board()), { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === moth.name).length;
  assert.equal(go(moth, { destroyedTurn: 3 }), 1);
  assert.equal(go(up, { destroyedTurn: 3 }), 0);
  assert.equal(go(moth, {}), 0);
  const mine = board({ m: [up] }), theirs = board();
  const r = applyStep({ mine, theirs, step: steps(moth)[1], picks: [], self: { zone: 'monsters', index: 1, side: 'mine', id: moth.id, uid: moth.uid, card: up }, me: 'yugi', opponent: 'kaiba', turn: 3 });
  const st = currentStats(room(r.mine, r.theirs), 'hostBoard', 1);
  assert.deepEqual([st.atk, st.def], [moth.def, moth.atk]);
});
test("Kozaky's Self-Destruct Button hits whoever destroyed it", () => {
  const k = lib("Kozaky's Self-Destruct Button", { set: true, setTurn: 1 });
  const go = (turnPlayer) => findTriggers(room(board({ s: [k] }), board(), { turnPlayer }), room(board({ graveyard: [{ ...k, exists: false, set: false, destroyedTurn: 3 }] }), board(), { turnPlayer }), { me: 'yugi', board: 'hostBoard' }).map((x) => x.effect.steps[0].who);
  assert.deepEqual(go('kaiba'), ['opponent']);
  assert.deepEqual(go('yugi'), ['me']);
});
test('Alpacaribou shields by battle position', () => {
  const alpaca = (defensePosition) => card('Alpacaribou, Mystical Beast of the Forest', { defensePosition });
  const bird = (o) => card('Bird', { race: 'Winged Beast', ...o }), own = (a, b) => board({ m: [a, b] });
  const trapCard = trap('Trap', { user: 'kaiba' });
  assert.ok(notTargetedBy(bird({ defensePosition: true }), { by: trapCard, own: own(alpaca(true), bird()), foe: board() }));
  assert.equal(notTargetedBy(bird(), { by: trapCard, own: own(alpaca(true), bird()), foe: board() }), null);
  assert.equal(notTargetedBy(bird({ defensePosition: true, race: 'Dragon' }), { by: trapCard, own: own(alpaca(true), bird()), foe: board() }), null);
  assert.equal(typeof shieldFor, 'function');
});
test('Skull Conductor needs cards in hand; Infernity Randomizer an empty one', () => {
  const c = lib('Skull Conductor'), i = lib('Infernity Randomizer');
  assert.ok(boardNeedsProblem(parseActions(c).effects[1], board({ hand: [c] }), board(), c));
  assert.equal(boardNeedsProblem(parseActions(c).effects[1], board({ hand: [c, card('Z')] }), board(), c), null);
  assert.ok(boardNeedsProblem(parseActions(i).effects[0], board({ m: [i], hand: [c] }), board(), i));
  assert.equal(matchesFilter(card('A', { atk: 2000 }), { kind: 'monster', uidsIn: [] }), false);
});
test('Mind Protector, Dust Barrier and Telekinetic Charging Cell', () => {
  const mp = card('Mind Protector', { race: 'Psychic', desc: "This card's controller must pay 500 Life Points during each of their Standby Phases. If they cannot, destroy this card." });
  assert.deepEqual(upkeepOf(mp), { phase: 'standby', pay: 500, mandatory: true });
  const stop = (a) => simpleAttackProblems(a, { mine: board({ m: [a] }), theirs: board({ m: [mp] }), turn: 3 }).filter((t) => /Mind Protector/.test(t)).length;
  assert.deepEqual([stop(card('A', { atk: 2000 })), stop(card('B', { atk: 2100 })), stop(card('C', { atk: 500, race: 'Psychic' }))], [1, 0, 0]);
  const wall = card('Dust Barrier', { type: 'Spell Card', race: 'Continuous', user: 'yugi', desc: 'This card is destroyed during your second Standby Phase after activation.' });
  assert.deepEqual(countdownOf(wall), { kind: 'standby', n: 2 });
  const plain = card('P', { type: 'Normal Monster', frameType: 'normal' }), own = board({ m: [plain], s: [wall] });
  const spell = (user) => card('S', { type: 'Spell Card', user });
  assert.equal(isUnaffected(plain, { by: spell('kaiba'), own, other: board() }), true);
  assert.equal(isUnaffected(plain, { by: spell('yugi'), own, other: board() }), false);
  assert.equal(isUnaffected(card('E', { type: 'Effect Monster' }), { by: spell('kaiba'), own, other: board() }), false);
  const host = card('H', { race: 'Psychic' }), cell = card('Telekinetic Charging Cell', { type: 'Spell Card', race: 'Equip', equippedTo: { id: host.id, uid: host.uid } });
  const pay = (s) => withCount({ do: 'lp', who: 'me', amount: -1000, cost: true }, board({ m: [host], s }), [], 0, null, { theirs: board(), self: { zone: 'monsters', index: 1, side: 'mine' } }).amount;
  assert.deepEqual([pay([cell]), pay([])], [0, -1000]);
});
