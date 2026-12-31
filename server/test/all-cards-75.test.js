import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount, evenSplitMost, tieCard } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { applyRoomRules } from '../src/rules.js';
let id = 74950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };


// An attack declared by `by`, as the watching player's phone sees it.
const declared = (hostBoard, guestBoard, by, attacker, target) => {
  const before = room(hostBoard, guestBoard, { phase: 'battle', turnPlayer: by }), after = structuredClone(before);
  after.duel.pendingAttack = { by, status: 'declared', attackerIndex: 1, attackerId: attacker.id, attackerUid: attacker.uid, attackerName: attacker.name, targetIndex: target ? 1 : null, targetId: target ? target.id : null, targetUid: target ? target.uid : null, targetName: target ? target.name : null };
  return { after, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }) };
};

const effects = (name) => parseActions({ name, type: 'x', desc: 'x' }).effects;

test('Safe Zone: tied to the monster chosen, and only from the field', () => {
  const zone = real('Safe Zone'), pal = card('Pal'), mine = board({ s: [zone] }), self = { zone: 'spelltraps', index: 1 }, on = { zone: 'monsters', side: 'mine', index: 2, card: pal };
  assert.deepEqual((({ card: c, ...slot }) => (c || slot).equippedTo)(tieCard(mine, self, zone, on, 'hostBoard').st[1]), { board: 'hostBoard', index: 2, id: pal.id, uid: pal.uid });
  assert.ok(tieCard(mine, { ...self, index: 2 }, zone, on, 'hostBoard') === mine && tieCard(mine, self, zone, undefined, 'hostBoard') === mine);
});

test('Battle-Scarred: the other player pays the same, and the two cards leave together', () => {
  const lord = card('Terrorking Archfiend', { desc: 'The controller of this card pays 800 Life Points during each of his/her Standby Phases (this is not optional).' });
  const scar = real('Battle-Scarred', { equippedTo: { board: 'hostBoard', index: 1, id: lord.id, uid: lord.uid } });
  assert.deepEqual(candidates({ mine: board({ m: [lord, card('Plain')] }), theirs: board(), step: effects(scar.name)[0].steps[0] }).map((o) => o.card.name), [lord.name]);
  const pays = (s) => { const before = room(board({ m: [lord], s }), board(), { phase: 'draw' }), after = structuredClone(before); after.duel.phase = 'standby'; const r = applyRoomRules(before, after, { by: 'yugi', writer: 'yugi' }); return [r.hostBoard.lifePoints, r.guestBoard.lifePoints]; };
  assert.deepEqual([pays([scar]), pays([])], [[7200, 7200], [7200, 8000]]);
  const up = room(board({ m: [lord], s: [scar] }), board()), off = structuredClone(up); off.hostBoard.st[1] = gone; off.hostBoard.graveyard = [{ ...scar, equippedTo: undefined, exists: false }];
  assert.deepEqual(N(applyRoomRules(up, off, { by: 'kaiba', writer: 'kaiba' }).hostBoard), []);
  const fell = structuredClone(up); fell.hostBoard.m1[1] = gone; fell.hostBoard.graveyard = [{ ...lord, exists: false }];
  assert.ok(applyRoomRules(up, fell, { by: 'kaiba', writer: 'kaiba' }).hostBoard.graveyard.some((c) => c.name === scar.name));
});

test('Esper Girl: only from the banished cards, and only its own card comes back', () => {
  const girl = real('Esper Girl'), summoned = (from) => { const before = room(board({ [from]: [{ ...girl, exists: false }] }), board()), after = structuredClone(before); after.hostBoard = board({ m: [{ ...girl, specialSummoned: true }] }); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).length; };
  assert.deepEqual([summoned('banishedZone'), summoned('graveyard')], [1, 0]);
  const dies = (tucked) => {
    const zone = [card('Other', { set: true, exists: false }), ...(tucked ? [card('Tucked', { set: true, exists: false, tuckedBy: girl.uid })] : [])], before = room(board({ m: [girl], banishedZone: zone }), board()), after = structuredClone(before);
    after.hostBoard = board({ banishedZone: zone, graveyard: [{ ...girl, exists: false }] });
    return { mine: after.hostBoard, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }) };
  };
  assert.equal(dies(false).found.length, 0);
  const { mine, found: [t] } = dies(true);
  assert.deepEqual(candidates({ mine, theirs: board(), step: t.effect.steps[0], self: t.self }).map((o) => o.card.name), ['Tucked']);
});

test('Uni-Horned Familiar: attacked in face-up Defense, with another monster to banish', () => {
  const uni = real('Uni-Horned Familiar', { defensePosition: true }), foe = K('Foe');
  const offer = (m) => { const before = room(board({ m }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before); after.duel.pendingAttack = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: uni.id, targetUid: uni.uid }; return { after, found: findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }) }; };
  assert.deepEqual([offer([uni]).found.length, offer([{ ...uni, defensePosition: false }, card('Pal')]).found.length], [0, 0]);
  const { after, found: [t] } = offer([uni, card('Pal')]), at = { mine: after.hostBoard, theirs: after.guestBoard, self: t.self };
  assert.deepEqual(candidates({ ...at, step: t.effect.steps[0] }).map((o) => o.card.name), ['Pal']);
  const picks = candidates({ ...at, step: t.effect.steps[1] }); assert.deepEqual(picks.map((o) => o.card.name), ['Foe']);
  assert.equal(M(applyStep({ ...at, step: withCount(t.effect.steps[1], at.mine, [], 0, null, { theirs: at.theirs, self: t.self, turn: 3 }), picks, ...ctx }).theirs)[0].mustAttackTurn, 3);
});

test('House Duston: destroyed face-up by the opponent; as many for each side', () => {
  const house = real('House Duston'), dust = (n) => Array.from({ length: n }, (_, i) => ({ card: card(`Duston ${i}`) }));
  const lost = (more) => { const before = room(board({ m: [{ ...house, ...more }] }), board({ m: [K('Foe')] }), { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', status: 'damage', attackerIndex: 1, targetIndex: 1, targetId: house.id, targetUid: house.uid } }), after = structuredClone(before); after.duel.pendingAttack = null; after.hostBoard = board({ graveyard: [{ ...house, exists: false, destroyedTurn: 3 }] }); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === house.name).length; };
  assert.deepEqual([lost({}), lost({ set: true })], [1, 0]);
  const full = (n) => board({ m: Array.from({ length: n }, (_, i) => card(`F${i}`)) });
  assert.deepEqual([evenSplitMost(dust(7), board(), board()), evenSplitMost(dust(9), board(), full(3)), evenSplitMost(dust(1), board(), board()), evenSplitMost(dust(4), full(5), board())], [3, 2, 0, 0]);
  const [a, b] = effects(house.name)[0].steps; assert.deepEqual([a.toTheirs, b.toTheirs, withCount(b, board(), [], 2, null, { theirs: board() }).pick.n], [undefined, true, 2]);
});

test('Magical Arm Shield: only while you control a monster', () => {
  const trap = real('Magical Arm Shield', { set: true, setTurn: 1 }), foe = K('Foe'), other = K('Other');
  const offered = (m) => { const mine = board({ m, s: [trap] }), theirs = board({ m: [foe, other] }), pending = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: m.length ? 1 : null, targetId: m.length ? m[0].id : null, targetUid: m.length ? m[0].uid : null };
    const before = room(mine, theirs, { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before); after.duel.pendingAttack = pending;
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === trap.name).length; };
  assert.deepEqual([offered([card('Own')]), offered([])], [1, 0]);
});

test("Don Thousand's Throne: counts battle damage, and turns an attacked Number into its Number C", () => {
  const throne = real("Don Thousand's Throne"), num = real('Number 39: Utopia', { xyzMaterials: [] }), foe = K('Foe', { atk: 9000 });
  const hit = (r) => { const before = room(r.hostBoard, r.guestBoard, { phase: 'battle', turnPlayer: 'kaiba', pendingAttack: { by: 'kaiba', status: 'damage', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: null, targetId: null } }), after = structuredClone(before); after.duel.pendingAttack = null; after.hostBoard.lifePoints -= 500; return applyRoomRules(before, after, { by: 'kaiba', writer: 'kaiba' }); };
  const twice = hit(hit(room(board({ s: [throne] }), board({ m: [foe] })))), [gain, swap] = effects(throne.name);
  const self = { side: 'mine', zone: 'spelltraps', index: 1, card: throne, id: throne.id, uid: throne.uid }, now = (turn) => withCount(gain.steps[0], twice.hostBoard, [], 0, null, { theirs: board(), self, turn }).amount;
  assert.deepEqual([now(3), now(4)], [1000, 0]);
  const ends = (b) => { const before = room(b, board(), { phase: 'main2', turnPlayer: 'kaiba' }), after = structuredClone(before); after.duel.phase = 'end'; return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === throne.name).length; };
  assert.deepEqual([ends(twice.hostBoard), ends(board({ s: [throne] }))], [1, 0]);
  const offer = (n) => { const before = room(board({ m: [n], s: [throne] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before); after.duel.pendingAttack = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: n.id, targetUid: n.uid }; return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === throne.name); };
  assert.deepEqual([offer(num).length, offer(real('Number C39: Utopia Ray')).length, offer(card('Plain')).length], [1, 0, 0]);
  const mine = board({ m: [num] }), up = withCount(swap.steps[3], mine, [{ key: 'x', card: num, side: 'mine', zone: 'monsters', index: 1 }], 1, null, { theirs: board(), self, turn: 3 });
  assert.equal(up.onto.index, 1);
  assert.deepEqual(listed({ mine, theirs: board(), extraDeck: [real('Number C39: Utopia Ray'), real('Number C43: High Manipulator of Chaos')], step: up, self }).map((o) => o.card.name), ['Number C39: Utopia Ray']);
});

test('Major Riot: only for the opponent\'s effect; each player Sets as many as returned', () => {
  const riot = real('Major Riot', { set: true, setTurn: 1 }), back = card('Back'), foe = K('Foe');
  const offer = (by) => { const before = room(board({ m: [back, card('Stays')], s: [riot] }), board({ m: [foe] }), { turnPlayer: by }), after = structuredClone(before); after.hostBoard.m1[1] = gone; after.hostBoard.hand = [{ ...back, exists: false }]; return findTriggers(before, applyRoomRules(before, after, { by, writer: by }), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === riot.name).length; };
  assert.deepEqual([offer('kaiba'), offer('yugi')], [1, 0]);
  const [all, them, me] = effects(riot.name)[0].steps, mine = board({ m: [back, card('Token', { isToken: true })] }), theirs = board({ m: [foe, K('Foe 2')] });
  const picks = candidates({ mine, theirs, step: all }), on = (st) => withCount(st, mine, picks, picks.length, null, { theirs, turn: 3 });
  assert.deepEqual([picks.length, on(them).step.pick.n, on(me).pick.n], [4, 2, 1]);
  assert.deepEqual(withCount(me, mine, [], 0, null, { theirs }).pick.filter.names, []);
});
