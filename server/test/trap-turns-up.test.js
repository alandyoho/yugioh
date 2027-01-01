// A Set Continuous Trap that answers a Summon is turned face-up and stays: Ninjitsu Art of
// Super-Transformation's monster was banished at once, since its Trap was still face-down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { turnedUp } from '../shared/summon-responses.js';
import { applyTopRules } from '../shared/top-rules.js';
import { parseActions, applyStep } from '../shared/card-actions.js';

const gone = { exists: false };
const trap = (set) => ({ id: 90200789, uid: 't1', name: 'Ninjitsu Art of Super-Transformation', type: 'Trap Card', frameType: 'trap', race: 'Continuous', desc: 'x', exists: true, set, user: 'yugi' });
const guaiba = { id: 1, uid: 'g1', name: 'Jurrac Guaiba', type: 'Effect Monster', frameType: 'effect', race: 'Dinosaur', attribute: 'FIRE', level: 4, atk: 1700, def: 400, desc: 'x', user: 'yugi' };
const board = (m, s, more = {}) => ({ lifePoints: 8000, m1: [gone, m || gone, gone, gone, gone, gone], st: [gone, s || gone, gone, gone, gone, gone], m2: [], link: [], hand: [], graveyard: [], banishedZone: [], extraDeck: [], ...more });
const room = (hostBoard) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard: board(), duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'kaiba', log: [] } });
const on = (r) => { const c = r.hostBoard.m1[1]; return !!(c && (c.card || c).exists); };
const self = (card) => ({ side: 'mine', zone: 'spelltraps', index: 1, id: card.id, uid: card.uid, card });

test('a Set card is turned up where it is, once', () => {
  const { st } = board(null, trap(true));
  const up = turnedUp(st, self(trap(true)));
  assert.deepEqual([up[1].set, up[1].uid, st[1].set], [false, 't1', true]);
  assert.equal(turnedUp(up, self(trap(false))), null);
  assert.equal(turnedUp(st, { ...self(trap(true)), zone: 'graveyard' }), null);
  assert.equal(turnedUp(st, self({ ...trap(true), uid: 'other' })), null);
});

test('Super-Transformation: its monster stays until the Trap leaves the field', () => {
  const step = parseActions(trap(false)).effects[0].steps[2];
  const summoned = (set) => applyStep({ mine: board(null, trap(set)), theirs: board(), step, picks: [{ side: 'mine', zone: 'taken', index: 0, card: guaiba, id: 1 }], me: 'yugi', opponent: 'kaiba', turn: 3, self: self(trap(set)) }).mine;
  for (const set of [false, true]) { // true: a version of the app that doesn't turn it up
    const before = room(board(null, trap(set))), after = applyTopRules(before, room(summoned(set)), 'yugi');
    assert.ok(on(after), `stays (${set ? 'still Set' : 'face-up'})`);
    const left = applyTopRules(after, { ...after, hostBoard: { ...after.hostBoard, st: board().st, graveyard: [trap(false)] } }, 'yugi');
    assert.equal(on(left), false);
    assert.deepEqual(left.hostBoard.banishedZone.map((c) => c.name), ['Jurrac Guaiba']);
  }
  // Turned face-down later (not as it was activated): it's gone as far as the monster goes.
  const up = applyTopRules(room(board(null, trap(false))), room(summoned(false)), 'yugi');
  assert.equal(on(applyTopRules(up, { ...up, hostBoard: { ...up.hostBoard, st: board(null, trap(true)).st } }, 'yugi')), false);
});
