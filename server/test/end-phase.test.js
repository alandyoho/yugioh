import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { currentStats } from '../shared/stats.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [] });
const REDOX = 'If this card is in your hand or Graveyard: You can banish a total of 2 EARTH and/or Dragon-Type monsters from your hand and/or Graveyard, except this card; Special Summon this card. During your opponent\'s End Phase, if this card was Special Summoned: Return it to the hand.';
const SPIRIT = 'Cannot be Special Summoned. During the End Phase of the turn this card is Normal Summoned or flipped face-up: Return it to the hand.';
const card = (id, name, extra = {}) => ({ id, name, type: 'Effect Monster', exists: true, set: false, defensePosition: false, atk: 1600, def: 1000, ...extra });
const start = () => {
  const r = { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() };
  return { ...r, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', firstPlayer: 'yugi', log: [] } };
};
const step = (room, change) => applyRoomRules(room, change(structuredClone(room)), { now: 2 });
const m = (room, b) => room[b].m1.map((s) => (s && s.card ? s.card : s)).map((c) => (c && c.exists ? c.name : '-'));
const texts = (room) => room.duel.log.map((l) => l.text);

test('a Dragon Ruler Special Summoned from the graveyard returns in the opponent\'s End Phase, not its own', () => {
  let room = start();
  room.hostBoard.graveyard = [card(1, 'Redox', { desc: REDOX, exists: false })];
  room = step(room, (r) => { r.hostBoard.graveyard = []; r.hostBoard.m1[2] = card(1, 'Redox', { desc: REDOX }); return r; });
  assert.equal(room.hostBoard.m1[2].specialSummoned, true, 'not from the hand: a Special Summon');
  room = step(room, (r) => { r.duel.phase = 'end'; return r; });
  assert.equal(m(room, 'hostBoard')[2], 'Redox', 'its own End Phase: stays');
  room = step(room, (r) => { r.duel.turn = 4; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  room = step(room, (r) => { r.duel.phase = 'end'; return r; });
  assert.equal(m(room, 'hostBoard')[2], '-');
  const back = room.hostBoard.hand.find((c) => c.name === 'Redox');
  assert.ok(back);
  assert.equal(back.specialSummoned, undefined);
  assert.ok(texts(room).includes('Redox returned to yugi\'s hand (End Phase).'));
});

test('a Dragon Ruler Normal Summoned from the hand stays', () => {
  let room = start();
  room.hostBoard.hand = [card(1, 'Redox', { desc: REDOX, exists: false })];
  room = step(room, (r) => { r.hostBoard.hand = []; r.hostBoard.m1[1] = card(1, 'Redox', { desc: REDOX }); return r; });
  assert.equal(room.hostBoard.m1[1].specialSummoned, undefined);
  room = step(room, (r) => { r.duel.turn = 4; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  room = step(room, (r) => { r.duel.turn = 5; r.duel.turnPlayer = 'yugi'; r.duel.phase = 'draw'; return r; }); // kaiba ended without the End Phase
  assert.equal(m(room, 'hostBoard')[1], 'Redox');
});

test('a monster only moved to another zone is not Summoned again', () => {
  let room = start();
  room.hostBoard.m1[1] = card(1, 'Redox', { desc: REDOX, summonedTurn: 1 });
  room = step(room, (r) => { r.hostBoard.m1[4] = r.hostBoard.m1[1]; r.hostBoard.m1[1] = empty(); return r; });
  assert.equal(room.hostBoard.m1[4].specialSummoned, undefined);
  assert.equal(room.hostBoard.m1[4].summonedTurn, 1);
});

test('a Spirit monster returns in the End Phase of the turn it was Normal Summoned, even if the turn just ends', () => {
  let room = start();
  room.hostBoard.hand = [card(2, 'Yaksha', { desc: SPIRIT, exists: false })];
  room = step(room, (r) => { r.hostBoard.hand = []; r.hostBoard.m1[3] = card(2, 'Yaksha', { desc: SPIRIT }); return r; });
  room = step(room, (r) => { r.duel.turn = 4; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  assert.equal(m(room, 'hostBoard')[3], '-');
  assert.ok(room.hostBoard.hand.some((c) => c.name === 'Yaksha'));
  const t = texts(room);
  assert.ok(t.indexOf('Yaksha returned to yugi\'s hand (End Phase).') < t.indexOf('Turn 4: kaiba\'s turn.'), 'before the new turn');
});

test('a monster taken until the End Phase goes back to its owner', () => {
  let room = start();
  room.hostBoard.m1[2] = card(3, 'Dark Magician', { user: 'kaiba', controlTaken: true, controlUntil: 3, atk: 2500 });
  room.guestBoard.m1[1] = card(4, 'Wall', { user: 'kaiba' });
  room = step(room, (r) => { r.duel.phase = 'end'; return r; });
  assert.equal(m(room, 'hostBoard')[2], '-');
  assert.equal(m(room, 'guestBoard')[2], 'Dark Magician');
  const back = room.guestBoard.m1[2];
  assert.equal(back.controlTaken, undefined);
  assert.ok(texts(room).includes('Dark Magician went back to kaiba.'));
});

test('"ATK becomes 0 until the end of this turn" ends with the turn', () => {
  let room = start();
  room.guestBoard.m1[1] = card(4, 'Wall', { user: 'kaiba', originalAtk: 0, statsUntilTurn: 3 });
  room = step(room, (r) => { r.duel.phase = 'battle'; return r; });
  assert.equal(currentStats(room, 'guestBoard', 1).atk, 0);
  room = step(room, (r) => { r.duel.turn = 4; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  assert.equal(currentStats(room, 'guestBoard', 1).atk, 1600);
});

test('a Normal Monster summoned with ATK and DEF 0 keeps them on the field, not in the graveyard', () => {
  let room = start();
  room.hostBoard.m1[1] = card(5, 'Luster Dragon', { originalAtk: 0, originalDef: 0, specialSummoned: true, atk: 1900, def: 1600 });
  assert.equal(currentStats(room, 'hostBoard', 1).def, 0);
  room = step(room, (r) => { r.hostBoard.graveyard = [r.hostBoard.m1[1]]; r.hostBoard.m1[1] = empty(); return r; });
  const gone = room.hostBoard.graveyard[0];
  assert.equal(gone.originalAtk, undefined);
  assert.equal(gone.originalDef, undefined);
  assert.equal(gone.specialSummoned, undefined);
});
