import test from 'node:test';
import assert from 'node:assert/strict';
import { findTriggers } from '../shared/triggers.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const BUG = { id: 54652250, name: 'Man-Eater Bug', type: 'Flip Effect Monster', race: 'Insect', attribute: 'EARTH', level: 2, atk: 450, def: 600, desc: 'FLIP: Target 1 monster on the field; destroy that target.' };

function setUp() {
  const host = board();
  host.m1[1] = { ...BUG, user: 'ann', exists: true, set: true, defensePosition: true };
  const attack = { attackerId: 1, targetId: BUG.id, attackerIndex: 1, targetIndex: 1, by: 'bob' };
  const before = { host: 'ann', opponent: 'bob', hostBoard: host, guestBoard: board(), duel: { turn: 3, turnPlayer: 'bob', phase: 'battle', pendingAttack: attack } };
  const gone = { ...host, m1: host.m1.map((c, i) => (i === 1 ? blank() : c)), graveyard: [{ ...BUG, user: 'ann', exists: false, set: false, defensePosition: false }] };
  return { before, host, gone };
}

test('a face-down FLIP monster destroyed by an attack still gets its FLIP effect', () => {
  const { before, gone } = setUp();
  const found = findTriggers(before, { ...before, hostBoard: gone, duel: { ...before.duel, pendingAttack: null } }, { me: 'ann', board: 'hostBoard' });
  assert.deepEqual(found.map((t) => [t.card.name, t.self.zone]), [['Man-Eater Bug', 'graveyard']]);
});

test('one that survives the attack gets it face-up on the field, once', () => {
  const { before, host } = setUp();
  const up = { ...host, m1: host.m1.map((c, i) => (i === 1 ? { ...c, set: false } : c)) };
  const found = findTriggers(before, { ...before, hostBoard: up, duel: { ...before.duel, pendingAttack: null } }, { me: 'ann', board: 'hostBoard' });
  assert.deepEqual(found.map((t) => [t.card.name, t.self.zone]), [['Man-Eater Bug', 'monsters']]);
});

test('destroyed while still face-down by a card effect (Trap Hole): no FLIP effect', () => {
  const { before, gone } = setUp();
  const noBattle = { ...before, duel: { turn: 3, turnPlayer: 'bob', phase: 'main1' } };
  assert.equal(findTriggers(noBattle, { ...noBattle, hostBoard: gone }, { me: 'ann', board: 'hostBoard' }).length, 0);
});
