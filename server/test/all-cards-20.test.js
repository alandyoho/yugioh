// Batch 72 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';

import { findMoments } from '../shared/moments.js';
import { withCount, parseActions, candidates, turnNeedsProblem } from '../shared/card-actions.js';

let id = 19950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const steps = (c) => parseActions(c).effects[0].steps;
const off = (c) => ({ ...c, exists: false, set: false });
const hits = (before, after, name) => findMoments(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === name);

test('"Except the turn this card was sent to the Graveyard" waits a turn', () => {
  const c = trap('Skill Test', { desc: 'During either player\'s turn, except the turn this card was sent to the Graveyard: You can banish this card from your Graveyard, then target 1 face-up monster your opponent controls; negate that target\'s effects.', left: { to: 'graveyard', turn: 3 } });
  const e = parseActions(c).effects.find((x) => x.from.includes('graveyard'));
  assert.ok(turnNeedsProblem(e, { turn: 3 }, 'yugi', c));
  assert.equal(turnNeedsProblem(e, { turn: 4 }, 'yugi', c), null);
});
test('Heartfelt Appeal: battle damage from a direct attack; it takes the highest DEF', () => {
  const t = trap('Heartfelt Appeal'), a = foe({ def: 100 }), b = foe({ def: 2000 });
  const go = (target, lp) => { const f = (duel, lifePoints) => room(board({ s: [t], lifePoints }), board({ m: [a, b] }), { phase: 'battle', turnPlayer: 'kaiba', ...duel }); return hits(f({ pendingAttack: { by: 'kaiba', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: target, targetIndex: null, status: 'declared' } }, 8000), f({ pendingAttack: null }, lp), t.name).length; };
  assert.deepEqual([go(null, 6500), go(null, 8000)], [1, 0]);
  const theirs = board({ m: [a, b] }), step = withCount(steps(t)[0], board(), [], 1, null, { theirs });
  assert.deepEqual(candidates({ mine: board(), theirs, step }).map((o) => o.index), [2]);
});
test('Shadow Impulse: same Level and Type, another name', () => {
  const t = trap('Shadow Impulse'), s = { type: 'Synchro Monster', frameType: 'synchro', race: 'Dragon', level: 8, exists: false };
  const lost = card('Lost', { ...s, exists: true });
  const h = hits(room(board({ m: [lost], s: [t] }), board()), room(board({ s: [t], graveyard: [off({ ...lost, destroyedTurn: 3 })] }), board()), t.name);
  assert.equal(h.length, 1);
  const extraDeck = [card('Lost', s), card('Twin', s), card('Small', { ...s, level: 6 }), card('Fiend', { ...s, race: 'Fiend' })];
  const step = withCount(h[0].effect.steps[1], board(), [{ card: off(lost), side: 'mine', zone: 'graveyard', index: 0 }], 1, null, { theirs: board() });
  assert.deepEqual(candidates({ mine: board(), theirs: board(), extraDeck, step }).map((o) => o.card.name), ['Twin']);
});
test('Fish Rain: a face-up Fish, Sea Serpent or Aqua monster is banished', () => {
  const t = trap('Fish Rain');
  const go = (race) => { const c = card('Gone', { race }); return hits(room(board({ m: [c], s: [t] }), board()), room(board({ s: [t], banishedZone: [off(c)] }), board()), t.name).length; };
  assert.deepEqual([go('Fish') > 0, go('Sea Serpent') > 0, go('Aqua') > 0, go('Dragon') > 0], [true, true, true, false]);
});
test('Super Defense Robot Lio: back from the Graveyard to the hand', () => {
  const l = card('Super Defense Robot Lio'), r = card('Super Defense Robot Elephan', gone);
  assert.equal(hits(room(board({ m: [l], graveyard: [r] }), board()), room(board({ m: [l], hand: [r] }), board()), l.name).length, 1);
});
test("Cocoon Veil never takes from the opponent's hand or Deck", () => {
  const { effects } = parseActions(trap('Cocoon Veil'));
  assert.deepEqual(effects.map((e) => [e.steps[1].pick.side, e.steps[1].pick.from]), [['mine', ['hand', 'deck', 'graveyard']], ['theirs', ['graveyard']]]);
});
