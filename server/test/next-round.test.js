import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';

const blank = () => ({ card: { exists: false } });
const mk = (m = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });

test('Road Synchron: its Level goes up by 1 after it attacks, until the end of the turn', () => {
  const road = { id: 1, name: 'Road Synchron', type: 'Tuner Monster', level: 4, exists: true, user: 'a', desc: 'If this card attacks, at the end of the Damage Step: Increase its Level by 1 until the end of this turn.' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'battle', attacks: [] };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: road }), guestBoard: mk(), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, attacks: [1] } }, { writer: 'a' });
  const card = out.hostBoard.m1[1].card || out.hostBoard.m1[1];
  assert.equal(card.levelNow, 5);
  assert.equal(card.levelUntil, 3);
});

test('Goblin Attack Force: Defense after attacking, and locked until the End Phase of your next turn', () => {
  const goblin = { id: 2, name: 'Goblin Attack Force', type: 'Effect Monster', level: 4, exists: true, user: 'a', desc: 'If this card attacks, it is changed to Defense Position at the end of the Battle Phase, and its battle position cannot be changed until the End Phase of your next turn.' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'battle', attacks: [1] };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: goblin }), guestBoard: mk(), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, phase: 'main2' } }, { writer: 'a' });
  const card = out.hostBoard.m1[1].card || out.hostBoard.m1[1];
  assert.equal(card.defensePosition, true);
  assert.equal(card.positionLockUntil, 5);
});
