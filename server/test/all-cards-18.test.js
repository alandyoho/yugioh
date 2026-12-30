// Batch 71 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { withCount, applyStep, parseActions, boardNeedsProblem, candidates } from '../shared/card-actions.js';

let id = 18950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Continuous', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const steps = (c) => parseActions(c).effects[0].steps;
const off = (c) => ({ ...c, exists: false, set: false });
const hits = (before, after, name) => findMoments(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === name);

test('The Reactors destroy the card that was activated', () => {
  const t = card('Trap Reactor Y FI'), s = card('Spell Reactor RE'), set = trap('Their Trap', { user: 'kaiba', set: true });
  const mine = () => board({ m: [t, s] });
  const before = room(mine(), board({ s: [set] })), after = room(mine(), board({ s: [{ ...set, set: false }] }));
  const h = hits(before, after, t.name);
  assert.equal(h.length, 1);
  assert.equal(hits(before, after, s.name).length, 0);
  const step = withCount(h[0].effect.steps[0], after.hostBoard, [], 1, null, { theirs: after.guestBoard, self: h[0].self });
  assert.deepEqual(candidates({ mine: after.hostBoard, theirs: after.guestBoard, self: h[0].self, step }).map((o) => o.card.name), ['Their Trap']);
});
test('Jar Turtle: only Jar of Greed', () => {
  const j = card('Jar Turtle');
  const go = (name) => { const t = trap(name, { user: 'kaiba', set: true }); return hits(room(board({ m: [j] }), board({ s: [t] })), room(board({ m: [j] }), board({ s: [{ ...t, set: false }] })), j.name).length; };
  assert.deepEqual([go('Jar of Greed'), go('Ojama Trio')], [1, 0]);
});
test('Goblin Fan: a Flip Summon of Level 2 or lower, on either side', () => {
  const g = trap('Goblin Fan');
  const go = (level, side) => { const c = card('Low', { level, set: true, user: side === 'mine' ? 'yugi' : 'kaiba' }), f = (x) => (side === 'mine' ? room(board({ m: [x], s: [g] }), board()) : room(board({ s: [g] }), board({ m: [x] }))); return hits(f(c), f({ ...c, set: false }), g.name).length; };
  assert.deepEqual([go(2, 'theirs'), go(2, 'mine'), go(3, 'theirs')], [1, 1, 0]);
});
test('Trojan Blast: a monster that was yours is now theirs', () => {
  const t = trap('Trojan Blast'), a = card('Mine');
  const h = hits(room(board({ m: [a], s: [t] }), board()), room(board({ s: [t] }), board({ m: [{ ...a, controlTaken: true }] })), t.name);
  assert.equal(h.length, 1);
  assert.equal(h[0].self.battled.side, 'theirs');
  assert.equal(hits(room(board({ s: [t] }), board()), room(board({ s: [t] }), board({ m: [foe()] })), t.name).length, 0);
});
test('R-Genex Accelerator: a Genex monster from the Deck, not one that was drawn', () => {
  const r = card('R-Genex Accelerator'), g = card('Genex Undine', gone);
  const go = (more) => hits(room(board({ m: [r] }), board()), room(board({ m: [r], hand: [{ ...g, ...more }] }), board()), r.name).length;
  assert.deepEqual([go({ addedFrom: { zone: 'deck', turn: 3 } }), go({ addedFrom: { zone: 'graveyard', turn: 3 } })], [1, 0]);
});
test('Lancer Archfiend: your monster attacks a Defense Position monster', () => {
  const l = card('Lancer Archfiend'), a = card('Attacker');
  const go = (t) => { const f = (duel) => room(board({ m: [l, a] }), board({ m: [t] }), { phase: 'battle', ...duel }); return hits(f(), f({ pendingAttack: { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 2, targetId: t.id, targetUid: t.uid, targetIndex: 1, status: 'declared' } }), l.name).length; };
  assert.deepEqual([go(foe({ defensePosition: true })), go(foe())], [1, 0]);
});
test('Dragunity Primus Pilus equips the monster chosen', () => {
  const p = card('Dragunity Primus Pilus'), w = card('Dragunity Legionnaire', { race: 'Winged Beast' }), d = card('Dragunity Aklys', { race: 'Dragon', level: 2, exists: false });
  const mine = board({ m: [p, w] }), self = { side: 'mine', zone: 'monsters', index: 1, id: p.id, uid: p.uid, card: p };
  const step = withCount(steps(p)[1], mine, [{ card: w, side: 'mine', zone: 'monsters', index: 2 }], 1, null, { theirs: board(), self });
  const r = applyStep({ mine, theirs: board(), step, picks: [{ key: 'deck:0', card: d, side: 'mine', zone: 'taken', index: 0 }], self, me: 'yugi', turn: 3 });
  const put = r.mine.st.find((c) => c && c.name === d.name);
  assert.equal(put && put.equippedTo.uid, w.uid);
});
test('Fabled Topi needs 2 more cards in the other hand', () => {
  const c = card('Fabled Topi'), needs = (mine, theirs) => boardNeedsProblem({ boardNeeds: [{ theirHandMore: 2 }] }, board({ hand: Array(mine).fill(c) }), board({ hand: Array(theirs).fill(c) }), c);
  assert.equal(needs(1, 3), null);
  assert.ok(needs(2, 3));
});
