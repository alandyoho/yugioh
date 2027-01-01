import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { RECORDS } from '../src/duelRecords.js';
import { FINISHED } from '../src/finishedDuels.js';
import { newRoom } from '../src/rooms.js';

async function table(run) {
  const local = createServer({ dataDir: ':memory:', log: { log() {}, error() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const call = async (token, method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const join = async (name) => {
    const { body: { token } } = await call(null, 'POST', '/auth/signup', { email: `${name}@example.test`, password: 'secret-pass-1' });
    await call(token, 'PUT', `/db/users/${name}`, { data: { username: name, email: `${name}@example.test`, decks: [], friends: [], friendRequests: [] } });
    return token;
  };
  const ann = await join('ann'), bob = await join('bob'), cat = await join('cat');
  const patch = async (token, fields) => { const r = await call(token, 'PATCH', '/db/rooms/ann', { fields }); assert.equal(r.status, 200, JSON.stringify(r.body)); };
  const room = () => local.db.getDocument('rooms', 'ann');
  // Ends turns until it's that one.
  const turnTo = async (n) => { while (room().duel.turn < n) { const { duel } = room(); const next = duel.turnPlayer === 'ann' ? 'bob' : 'ann'; await patch(duel.turnPlayer === 'ann' ? ann : bob, { 'duel.turn': duel.turn + 1, 'duel.turnPlayer': next, 'duel.phase': 'draw' }); } };
  try { await run({ ann, bob, cat, call, patch, room, turnTo, db: local.db }); } finally { await local.close(); }
}
const open = (format) => ({ data: newRoom('ann', { format }) });
const leave = (t, token) => t.call(token, 'PUT', '/db/rooms/ann', { data: { opponent: '' }, merge: true });

test('a player who leaves and joins again goes on with the same duel', () => table(async (t) => {
  await t.call(t.ann, 'PUT', '/db/rooms/ann', open());
  await t.patch(t.bob, { opponent: 'bob' });
  await t.turnTo(5);
  await t.patch(t.bob, { 'guestBoard.lifePoints': 1400 });
  const before = t.room();
  assert.equal((await leave(t, t.bob)).status, 200);
  assert.equal(t.room().duel, undefined, 'the host waits for an opponent');
  await t.patch(t.ann, { lastSeen: 5 }); // the host's phone checks in
  await t.patch(t.ann, { left: { by: 'bob', duel: { turn: 99 } } }); // not theirs to change
  await t.patch(t.bob, { opponent: 'bob' });
  const { duel, guestBoard, left } = t.room();
  assert.deepEqual([duel.startedAt, duel.turn, duel.turnPlayer, duel.firstPlayer], [before.duel.startedAt, 5, before.duel.turnPlayer, before.duel.firstPlayer]);
  assert.equal(guestBoard.lifePoints, 1400);
  assert.equal(left, undefined);
  assert.deepEqual(duel.log.slice(0, before.duel.log.length), before.duel.log);
  assert.equal(duel.log.at(-1).text, 'bob left the duel and came back.');

  // Then it's given up: one duel of five turns, worth XP, with each line written down once.
  await t.patch(t.bob, { 'duel.surrender': 'bob' });
  const records = t.db.listDocuments(RECORDS).map(({ data }) => data);
  assert.deepEqual(records.map((r) => [r.turns, r.startedAt, r.winner]), [[5, before.duel.startedAt, 'ann']]);
  const [{ data: kept }] = t.db.listDocuments(FINISHED);
  assert.equal(kept.lines.filter((l) => /^Coin toss/.test(l.text)).length, 1);
  assert.deepEqual(kept.byTurn.map((x) => x.turn), [1, 2, 3, 4, 5]);
  const { body } = await t.call(t.bob, 'GET', '/stats?username=bob');
  assert.ok(body.xp.last.duel > 0);
}));

test('someone else who joins starts from nothing', () => table(async (t) => {
  await t.call(t.ann, 'PUT', '/db/rooms/ann', open());
  await t.patch(t.bob, { opponent: 'bob' });
  await t.turnTo(3);
  await t.patch(t.bob, { 'guestBoard.lifePoints': 1400 });
  await t.patch(t.ann, { 'hostBoard.graveyard': [{ id: 1, name: 'Kuriboh' }] });
  await leave(t, t.bob);
  await t.patch(t.cat, { opponent: 'cat' });
  const room = t.room();
  assert.deepEqual([room.duel.turn, room.guestBoard.lifePoints, room.hostBoard.graveyard, room.left], [1, 8000, [], undefined]);
}));

test('a duel that was over starts again, and a Match goes on', () => table(async (t) => {
  await t.call(t.ann, 'PUT', '/db/rooms/ann', open());
  await t.patch(t.bob, { opponent: 'bob' });
  await t.patch(t.bob, { 'duel.surrender': 'bob', 'guestBoard.lifePoints': 300 });
  await leave(t, t.bob);
  await t.patch(t.bob, { opponent: 'bob' });
  assert.deepEqual([t.room().duel.turn, t.room().duel.result, t.room().guestBoard.lifePoints], [1, null, 8000]);

  await leave(t, t.bob);
  await t.call(t.ann, 'DELETE', '/db/rooms/ann');
  await t.call(t.ann, 'PUT', '/db/rooms/ann', open('match'));
  await t.patch(t.bob, { opponent: 'bob' });
  await t.patch(t.bob, { 'duel.surrender': 'bob' });
  const { match, duel } = t.room();
  await leave(t, t.bob);
  await t.patch(t.bob, { opponent: 'bob' });
  assert.deepEqual(t.room().match, match);
  assert.deepEqual(t.room().duel.result, duel.result);
}));
