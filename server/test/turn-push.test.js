import test from 'node:test';
import assert from 'node:assert/strict';
import { turnNotification } from '../src/push.js';

const room = (turnPlayer, extra = {}) => ({ host: 'ann', opponent: 'bob', duel: { startedAt: 1, turn: 4, turnPlayer, ...extra } });

test("It's your turn: sent to the player whose turn it now is", () => {
  const n = turnNotification(room('ann', { turn: 3 }), room('bob'));
  assert.equal(n.to, 'bob');
  assert.equal(n.message.title, "It's your turn");
  assert.equal(n.message.body, 'Turn 4: your duel with ann is waiting for you.');
  assert.deepEqual(n.message.data, { type: 'yourTurn', room: 'ann', rival: 'ann' });
});

test('not for other writes, a new duel, a finished one, or the bot', () => {
  assert.equal(turnNotification(room('ann'), room('ann', { phase: 'battle' })), null, 'the turn did not change');
  assert.equal(turnNotification(null, room('bob')), null);
  assert.equal(turnNotification({ host: 'ann', opponent: 'bob' }, room('bob')), null, 'the duel just started');
  assert.equal(turnNotification(room('ann'), room('bob', { startedAt: 2 })), null, 'a rematch');
  assert.equal(turnNotification(room('ann'), room('bob', { result: { winner: 'ann' } })), null);
  assert.equal(turnNotification(room('ann'), room('bob'), { botName: 'bob' }), null);
});

test("the server pushes It's your turn after the write that passes the turn", async () => {
  const { createServer } = await import('../src/server.js');
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ok: true }; }) };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, push });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username) => {
    const { token } = (await go('POST', '/auth/signup', { email: `${username}@example.test`, password: 'secret123' })).body;
    assert.equal((await go('PUT', `/db/users/${username}`, { data: { username, email: `${username}@example.test` } }, token)).status, 200);
    return token;
  };
  try {
    const ann = await player('ann');
    const bob = await player('bob');
    assert.equal((await go('POST', '/push/register', { token: 'c'.repeat(64), username: 'bob' }, bob)).status, 200);
    assert.equal((await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, ann)).status, 200);
    assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, bob)).status, 200);
    const room = (await go('GET', '/db/rooms/ann', undefined, ann)).body.data;
    assert.ok(room.duel, 'the duel started');
    assert.equal(pushes.length, 0, 'not for the start of the duel');
    // Two turn changes: one of them passes the turn to bob, whoever won the coin toss.
    let turnPlayer = room.duel.turnPlayer;
    for (const turn of [2, 3]) {
      const next = turnPlayer === 'ann' ? 'bob' : 'ann';
      assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { 'duel.turnPlayer': next, 'duel.turn': turn, 'duel.phase': 'draw' } }, turnPlayer === 'ann' ? ann : bob)).status, 200);
      turnPlayer = next;
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(pushes.length, 1, 'only bob has a phone registered');
    assert.equal(pushes[0].message.title, "It's your turn");
    assert.deepEqual(pushes[0].message.data, { type: 'yourTurn', room: 'ann', rival: 'ann' });
  } finally {
    await local.close();
  }
});
