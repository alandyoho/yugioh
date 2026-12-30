// Round 49: cards that remember another card, and rules the server applies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { materialBlock } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
let id = 48950;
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

test('Magicalized Duston Mop: its wearer is no material until it comes off', () => {
  const m = card('A'), mop = { ...card('Magicalized Duston Mop', { type: 'Spell Card', frameType: 'spell' }), equippedTo: { board: 'hostBoard', index: 1, id: m.id, uid: m.uid } };
  const worn = applyTopRules(room(board({ m: [m] }), board()), room(board({ m: [m], s: [mop] }), board()), 'yugi');
  for (const kind of ['fusion', 'synchro', 'xyz']) assert.match(materialBlock(at(worn, 1), kind, card('S')), /Duston Mop/);
  const bare = applyTopRules(worn, { ...worn, hostBoard: { ...worn.hostBoard, st: board().st } }, 'yugi');
  assert.equal(materialBlock(at(bare, 1), 'synchro', card('S')), null);
});

test("Gradius' Option: same ATK and DEF as its Gradius, and destroyed when it leaves", () => {
  const g = card('Gradius', { atk: 1200, def: 800, gained: { atk: 500, def: 0 } }), o = card("Gradius' Option", { atk: null, def: null, optionOf: g.uid });
  const r = room(board({ m: [g, o] }), board()), s = currentStats(r, 'hostBoard', 2);
  assert.deepEqual([s.atk, s.def], [1700, 800]);
  const after = applyTopRules(r, room(board({ m: [gone, o], graveyard: [off(g)] }), board()), 'yugi');
  assert.equal(at(after, 2).exists, false);
  assert.ok(after.hostBoard.graveyard.some((c) => c.name === "Gradius' Option"));
});

test('Kickfire: 1 counter for each FIRE monster an effect destroyed, once per turn', () => {
  const a = card('A', { attribute: 'FIRE' }), b = card('B', { attribute: 'FIRE' }), c = card('C'), k = card('Kickfire', { type: 'Trap Card', frameType: 'trap' });
  const before = room(board({ m: [a, b, c], s: [k] }), board()), dead = (...l) => l.map((x) => off(x, { destroyedTurn: 3 }));
  const one = applyTopRules(before, room(board({ m: [gone, gone, gone], s: [k], graveyard: dead(a, b, c) }), board()), 'kaiba');
  const kept = (r) => { const x = r.hostBoard.st[1]; return (x.card || x).counters || 0; };
  assert.equal(kept(one), 2);
  const d = card('D', { attribute: 'FIRE' }), again = { ...one, hostBoard: { ...one.hostBoard, m1: board({ m: [d] }).m1 } };
  assert.equal(kept(applyTopRules(again, { ...again, hostBoard: { ...again.hostBoard, m1: board().m1, graveyard: dead(d) } }, 'kaiba')), 2);
  assert.equal(kept(applyTopRules(before, room(board({ m: [gone, gone, c], s: [k], graveyard: [off(a), off(b)] }), board()), 'yugi')), 0);
});

test("Mine Mole: banished only when the opponent's effect removes it", () => {
  const m = card('Mine Mole'), before = room(board({ m: [m] }), board()), after = room(board({ graveyard: [off(m)] }), board());
  assert.deepEqual([applyTopRules(before, after, 'kaiba'), applyTopRules(before, after, 'yugi')].map((r) => r.hostBoard.banishedZone.length), [1, 0]);
});

test('Double Payback: a counter for every 1000 damage, and not destroyed the same turn', () => {
  const step = effectsOf('Double Payback')[0].steps[0];
  assert.equal(withCount(step, board(), [], 0, null, { theirs: board(), self: { damage: 2700 }, turn: 3 }).n, 2);
  const go = (turn) => phaseOf(board({ s: [card('Double Payback', { type: 'Trap Card', frameType: 'trap', paybackTurn: turn, counters: 2 })] }), board(), 'Double Payback', { turnPlayer: 'kaiba' }).length;
  assert.deepEqual([go(2), go(3)], [1, 0]);
});

test('Sacred Spirit of the Ice Barrier: returns itself, or an opponent\'s monster with another Ice Barrier', () => {
  const go = (more, friends = []) => phaseOf(board({ m: [card('Sacred Spirit of the Ice Barrier', more), ...friends] }), board({ m: [card('B', { user: 'kaiba' })] }), 'Sacred Spirit of the Ice Barrier').length;
  assert.deepEqual([go({ summonedTurn: 3 }), go({ summonedTurn: 1 }), go({ summonedTurn: 1, flippedTurn: 3 }), go({ summonedTurn: 3 }, [card('Dewdark of the Ice Barrier')])], [1, 0, 1, 1]);
  const [alone, together] = effectsOf('Sacred Spirit of the Ice Barrier');
  assert.deepEqual([alone.steps[0].pick.self, together.steps[0].pick.side], [true, 'theirs']);
});

test('Ghostrick Doll: only the turn it was flipped, and up to as many Levels as monsters turned down', () => {
  const go = (more) => phaseOf(board({ m: [card('Ghostrick Doll', more)] }), board(), 'Ghostrick Doll').length;
  assert.deepEqual([go({ flippedTurn: 3 }), go({ flippedTurn: 1 }), go({ summonedTurn: 3 })], [1, 0, 0]);
  const step = effectsOf('Ghostrick Doll').find((e) => e.trigger === 'phase').steps[1];
  assert.equal(withCount(step, board(), [], 3, null, { theirs: board(), turn: 3 }).pick.filter.levelMax, 3);
});

test('Space-Time Police: the banished card comes back Set on the other side', () => {
  const police = card('Space-Time Police'), step = effectsOf('Space-Time Police')[1].steps[0];
  for (const [type, row] of [['Effect Monster', 'm1'], ['Spell Card', 'st']]) {
    const c = card('X', { type, user: 'kaiba', exists: false }), r = run(step, board({ graveyard: [police] }), board({ banishedZone: [c] }), [{ side: 'theirs', zone: 'banished', index: 0, card: c }]);
    const back = r.theirs[row].map((z) => z.card || z).find((z) => z.exists);
    assert.deepEqual([back && back.name, back && back.set, back && back.user, r.theirs.banishedZone.length], ['X', true, 'kaiba', 0]);
  }
});

test("Cheat Commissioner: sees another Battlin' Boxer attack or be attacked", () => {
  const cc = "Battlin' Boxer Cheat Commissioner", me = card(cc, { frameType: 'xyz', type: 'XYZ Monster', xyzMaterials: [card('M'), card('N')] });
  const go = (name, by) => {
    const a = card(name), foe = card('B', { user: 'kaiba' }), mine = board({ m: [me, a] }), theirs = board({ m: [foe], hand: [card('S', { type: 'Spell Card', frameType: 'spell', exists: false })] });
    const before = room(mine, theirs, { phase: 'battle', turnPlayer: by }), [x, y, i, k] = by === 'yugi' ? [a, foe, 2, 1] : [foe, a, 1, 2];
    const after = { ...before, duel: { ...before.duel, pendingAttack: { by, attackerId: x.id, attackerIndex: i, attackerName: x.name, targetId: y.id, targetIndex: k, status: 'declared' } } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === cc).length;
  };
  assert.deepEqual([go("Battlin' Boxer Switchitter", 'yugi'), go('Other', 'yugi'), go("Battlin' Boxer Switchitter", 'kaiba'), go('Other', 'kaiba')], [1, 0, 1, 0]);
});

test('Cyber Network: no banished monster is lost when there are more than the free zones', () => {
  const list = Array.from({ length: 7 }, (_, i) => card(`L${i}`, { attribute: 'LIGHT', race: 'Machine', exists: false })), mine = board({ m: [card('A')], banishedZone: list });
  const step = effectsOf('Cyber Network').find((e) => (e.from || []).includes('graveyard')).steps[0];
  const picks = candidates({ mine, theirs: board(), step, mainDeck: [], extraDeck: [] }), r = run(step, mine, board(), picks);
  assert.deepEqual([r.mine.m1.filter((z) => (z.card || z).exists).length, r.mine.banishedZone.length, r.mine.graveyard.length], [5, 3, 0]);
});
