// The duel log names a card taken from the graveyard even when another copy of it stays there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';

const E = () => ({ card: { exists: false } });
const lancer = (uid) => ({ id: 22842214, uid, name: 'Sea Lancer', type: 'Effect Monster', user: 'yugi', exists: false });
const board = (more = {}) => ({ m1: Array.from({ length: 6 }, E), st: Array.from({ length: 7 }, E), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 15, ...more });
const room = (mine) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(mine), guestBoard: board(), duel: { startedAt: 1, turn: 18, turnPlayer: 'yugi', phase: 'draw', result: null, log: [], dealt: ['yugi', 'kaiba'] } });
const added = (was, now) => applyDuelRules(room(was), room(now), { now: 2, writer: 'yugi' }).duel.log.map((l) => l.text);

test('1 of 2 copies taken from the graveyard is added from there, not drawn', () => {
  assert.deepEqual(added({ graveyard: [lancer('a'), lancer('b')] }, { graveyard: [lancer('b')], hand: [lancer('a')] }), ['yugi added Sea Lancer from their graveyard to their hand.']);
});
test('a copy drawn while another is in the graveyard is still a draw', () => {
  assert.deepEqual(added({ graveyard: [lancer('a')] }, { graveyard: [lancer('a')], hand: [lancer('b')] }), ['yugi drew a card.']);
});
