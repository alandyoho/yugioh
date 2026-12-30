// A direct attack that a monster gets in the way of, and finished duels being written down.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { createServer } from '../src/server.js';
import { FINISHED, RUNNING } from '../src/finishedDuels.js';
import { responseNotification } from '../src/push.js';
import { replayNeeded, replayWrite, chosenAgain } from '../shared/attack-replay.js';
import { findResponses } from '../shared/attack-responses.js';
import { findTriggers } from '../shared/triggers.js';
import { chooseAttack } from '../scripts/bot-brain.js';

const none = () => ({ card: { defenseMode: false, exists: false } });
const mon = (id, name, atk, def = 0, extra = {}) => ({ id, name, type: 'Effect Monster', atk, def, level: 4, desc: '', exists: true, set: false, defensePosition: false, card_images: [], ...extra });
const board = ({ m = {}, st = {}, hand = [], lifePoints = 8000 } = {}) => ({ lifePoints, m1: Array.from({ length: 6 }, (_, i) => m[i] || none()), st: Array.from({ length: 6 }, (_, i) => st[i] || none()), hand, graveyard: [], banishedZone: [], deckCount: 30 });
const GORZ = 'When you take damage from a card in your opponent\'s possession: You can Special Summon this card from your hand. You must control no cards to activate and to resolve this effect. If Summoned this way, activate the appropriate effect, based on the type of damage.\n● Battle Damage: Special Summon 1 "Emissary of Darkness Token".';
const gorz = () => mon(44330098, 'Gorz the Emissary of Darkness', 2700, 2500, { user: 'yugi', exists: false, desc: GORZ });
// kaiba attacks; yugi hosts.
const start = (mine = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(mine), guestBoard: board({ m: { 1: mon(1, 'Absolute Zero', 2500, 2000, { user: 'kaiba' }), 2: mon(2, 'The Shining', 2600, 2100, { user: 'kaiba' }) } }), duel: { startedAt: 5, turn: 8, turnPlayer: 'kaiba', phase: 'battle', attacks: [], log: [] } });
const write = (room, fields, writer) => {
  const next = structuredClone(room);
  for (const [path, value] of Object.entries(fields)) { const keys = path.split('.'); let at = next; for (const k of keys.slice(0, -1)) at = at[k]; at[keys[keys.length - 1]] = structuredClone(value); }
  return applyRoomRules(room, next, { writer });
};
const attack = (index, id, name, target = null) => ({ 'duel.pendingAttack': { by: 'kaiba', status: 'declared', attackerIndex: index, attackerId: id, attackerName: name, attackerAtk: 2600, targetIndex: target, targetId: target == null ? null : 7, targetName: null }, 'duel.attacks': [index] });
const settled = (room) => applyRoomRules(room, structuredClone(room), {});

test('a monster that arrives after a direct attack was declared stops it, and the attacker chooses again', () => {
  let room = write(settled(start({ hand: [gorz()] })), attack(2, 2, 'The Shining'), 'kaiba');
  assert.equal(room.duel.pendingAttack.openField, true);
  assert.equal(replayNeeded(room.duel.pendingAttack, room.hostBoard), false);
  room = write(room, { 'hostBoard.m1': board({ m: { 3: { ...gorz(), exists: true, defensePosition: true } } }).m1, 'hostBoard.hand': [], 'duel.pendingAttack.status': 'responding' }, 'yugi');
  assert.equal(replayNeeded(room.duel.pendingAttack, room.hostBoard), true);
  const before = room;
  room = write(room, replayWrite('yugi'), 'yugi');
  assert.equal(room.hostBoard.lifePoints, 8000, 'no damage');
  assert.equal(room.duel.pendingAttack.status, 'replay');
  assert.match(room.duel.log.at(-1).text, /chooses again/);
  assert.deepEqual([responseNotification(before, room).to, responseNotification(before, room).message.title], ['kaiba', 'Choose what to attack']);
  // The new target: the same attack, still one attack this turn, and only once a replay.
  const again = write(room, chosenAgain(room.duel.pendingAttack, { index: 3, card: room.hostBoard.m1[3] }), 'kaiba');
  assert.deepEqual([again.duel.pendingAttack.status, again.duel.pendingAttack.targetIndex, again.duel.pendingAttack.targetUid, again.duel.attacks], ['declared', 3, again.hostBoard.m1[3].uid, [2]]);
  assert.equal(replayNeeded(again.duel.pendingAttack, again.hostBoard), false);
  assert.equal(responseNotification(room, again).to, 'yugi');
});

test('a direct attack a card allows goes through', () => {
  const room = write(settled(start({ m: { 1: mon(7, 'Wall', 0, 3000, { user: 'yugi' }) } })), attack(2, 2, 'The Shining'), 'kaiba');
  assert.equal(room.duel.pendingAttack.openField, undefined);
  assert.equal(replayNeeded(room.duel.pendingAttack, room.hostBoard), false);
  // An attack on a monster made direct (Astral Barrier) isn't one that found an open field.
  let on = write(settled(start({ m: { 1: mon(7, 'Wall', 0, 3000, { user: 'yugi' }) } })), attack(2, 2, 'The Shining', 1), 'kaiba');
  on = write(on, { 'duel.pendingAttack': { ...on.duel.pendingAttack, targetIndex: null, targetId: null } }, 'yugi');
  assert.equal(replayNeeded(on.duel.pendingAttack, on.hostBoard), false);
});

test('Gorz is asked about after the damage, not offered as an answer to an attack', () => {
  const room = start({ hand: [gorz()] });
  const pending = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: 1, targetIndex: null, targetId: null };
  assert.deepEqual(findResponses({ board: room.hostBoard, duel: room.duel, pending }), []);
  const fighting = { ...room, duel: { ...room.duel, pendingAttack: pending } };
  const hurt = { ...room, hostBoard: { ...room.hostBoard, lifePoints: 5500 } };
  assert.deepEqual(findTriggers(fighting, hurt, { me: 'yugi', board: 'hostBoard' }).map((t) => t.card.name), ['Gorz the Emissary of Darkness']);
  // Battle Fader still is one.
  const fader = mon(9, 'Battle Fader', 0, 0, { exists: false, desc: "When an opponent's monster declares a direct attack: You can Special Summon this card from your hand, then end the Battle Phase." });
  assert.equal(findResponses({ board: board({ hand: [fader] }), duel: room.duel, pending }).length, 1);
});

test('the bot chooses again with the attacking monster only', () => {
  const me = board({ m: { 1: mon(1, 'Big', 3000), 2: mon(2, 'Small', 1000) } });
  const stats = (them) => (side, i) => (side === 'mine' ? me : them).m1[i];
  const wall = board({ m: { 3: mon(5, 'Wall', 2700, 2500) } });
  assert.equal(chooseAttack({ me, them: wall, turn: 3, stats: stats(wall), only: 2 }), null);
  assert.deepEqual(chooseAttack({ me, them: wall, turn: 3, stats: stats(wall), only: 1 }), { attackerIndex: 1, targetIndex: 3 });
});

test('a finished duel is written down, and nobody can fetch it from the app', async () => {
  const app = createServer({ dataDir: ':memory:', log: { log() {}, warn() {}, error() {} } });
  const address = await app.listen(0, '127.0.0.1');
  const call = async (method, path, token, body) => { const r = await fetch(`http://127.0.0.1:${address.port}${path}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    const { body: { token } } = await call('POST', '/auth/signup', null, { email: 'yugi@example.test', password: 'secret123' });
    app.db.putDocument('users', 'yugi', { username: 'yugi', email: 'yugi@example.test' });
    app.db.putDocument('decks', 'yugi-Frogs', { mainDeck: [{ id: 3, name: 'Swap Frog', quantity: 3 }], extraDeck: [] });
    app.db.putDocument('duelDecks', 'yugi~yugi', { startedAt: 5, deck: 'Frogs', mainDeck: [], extraDeck: [] });
    app.db.putDocument('rooms', 'yugi', start({ hand: [gorz()] }));
    const patch = async (fields) => { const r = await call('PATCH', '/db/rooms/yugi', token, { fields }); assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 200)); };
    await patch({ 'hostBoard.lifePoints': 5500 });
    await patch({ 'duel.turn': 9, 'duel.turnPlayer': 'yugi', 'duel.phase': 'draw' });
    assert.ok(app.db.getDocument(RUNNING, 'yugi').lines.length >= 2);
    assert.equal(app.db.listDocuments(FINISHED).length, 0);
    await patch({ 'duel.surrender': 'yugi' });
    await patch({ 'duel.lastSeen': 1 });
    const [{ data: d }, ...more] = app.db.listDocuments(FINISHED);
    assert.equal(more.length, 0, 'once');
    assert.equal(app.db.getDocument(RUNNING, 'yugi'), null);
    assert.deepEqual([d.host, d.guest, d.result.winner, d.turns, d.boards.hostBoard.hand, d.byTurn.map((t) => t.turn)], ['yugi', 'kaiba', 'kaiba', 9, ['Gorz the Emissary of Darkness'], [8, 9]]);
    assert.deepEqual(d.decks.host, { name: 'Frogs', mainDeck: [{ id: 3, name: 'Swap Frog', n: 3 }], extraDeck: [] });
    assert.ok(d.lines.some((l) => /8000 → 5500/.test(l.text)));
    for (const c of [FINISHED, RUNNING]) assert.equal((await call('GET', `/db/${c}/yugi`, token)).status, 404);
  } finally { await app.close(); }
});
