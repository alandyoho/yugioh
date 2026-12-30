import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { resumeNotification } from '../src/push.js';
import { createPresence, AWAY_MS } from '../src/presence.js';
import { createServer } from '../src/server.js';

const room = (duel = {}, extra = {}) => ({ host: 'ann', opponent: 'bob', duel: { startedAt: 1, turn: 4, turnPlayer: 'ann', ...duel }, ...extra });

test('the notification says who is back and whose move it is, and opens the duel', () => {
  const n = resumeNotification(room(), 'bob', { roomId: 'ann~2' });
  assert.equal(n.to, 'ann');
  assert.equal(n.message.title, 'bob is back');
  assert.equal(n.message.body, "bob resumed your duel. It's waiting for your move.");
  assert.deepEqual(n.message.data, { type: 'yourTurn', room: 'ann~2', rival: 'bob' });
  assert.equal(resumeNotification(room(), 'ann').message.body, "ann resumed your duel. It's their move.");
});

test('not for a finished duel, a room nobody joined, someone watching, or the bot', () => {
  assert.equal(resumeNotification(room({ result: { winner: 'ann' } }), 'bob'), null);
  assert.equal(resumeNotification({ host: 'ann', opponent: '' }, 'ann'), null);
  assert.equal(resumeNotification(room(), 'cat'), null);
  assert.equal(resumeNotification(room(), 'bob', { botName: 'bob' }), null);
  assert.equal(resumeNotification(room(), 'ann', { botName: 'bob' }), null);
});

test('a quick look at another app is not a duel resumed', () => {
  let time = 1e9;
  const p = createPresence({ now: () => time });
  p.saw('ann', 'bob');
  time += AWAY_MS - 1;
  assert.equal(p.cameBack('ann', 'bob'), false);
  time += AWAY_MS;
  assert.equal(p.cameBack('ann', 'bob'), true);
  assert.equal(p.cameBack('ann', 'bob'), false, 'only once');
  assert.equal(p.cameBack('ann', 'cat', time), false, 'the duel has only just started');
  assert.equal(p.awake(time - 60_000), true);
  assert.equal(p.awake(time - 90_000), false);
});

test('the server tells the player who does not have the duel open, and nobody else', async () => {
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ok: true }; }) };
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} }, push, awayMs: 150 });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    assert.ok(res.ok, `${method} ${url}: ${res.status}`);
    return res.json();
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const sockets = [];
  const open = async (token) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/realtime?token=${token}`);
    sockets.push(ws);
    await new Promise((r) => ws.once('open', r));
    const shown = new Promise((r) => ws.once('message', r));
    ws.send(JSON.stringify({ type: 'subscribe', path: 'rooms/ann' }));
    await shown;
    await wait(20);
    return ws;
  };
  const leave = async (ws) => { ws.send(JSON.stringify({ type: 'unsubscribe', path: 'rooms/ann' })); await wait(20); };
  try {
    const tokens = {};
    for (const [name, digit] of [['ann', 'a'], ['bob', 'b'], ['cat', 'c']]) {
      tokens[name] = (await go('POST', '/auth/signup', { email: `${name}@example.test`, password: 'secret123' })).token;
      await go('PUT', `/db/users/${name}`, { data: { username: name, email: `${name}@example.test` } }, tokens[name]);
      await go('POST', '/push/register', { token: digit.repeat(64), username: name }, tokens[name]);
    }
    await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, tokens.ann);
    await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, tokens.bob);
    const bob = await open(tokens.bob);
    assert.equal(pushes.length, 0, 'the duel has only just started');
    await leave(bob);
    await open(tokens.bob);
    assert.equal(pushes.length, 0, 'bob was only gone a moment');
    await leave(sockets.at(-1));
    await wait(200);
    await open(tokens.cat);
    assert.equal(pushes.length, 0, 'cat is only watching');
    await open(tokens.bob);
    assert.deepEqual(pushes.map((p) => [p.token[0], p.message.title]), [['a', 'bob is back']]);
    const ann = await open(tokens.ann);
    assert.equal(pushes.length, 1, 'bob has the duel open, so they see it there');
    await leave(ann);
  } finally {
    for (const ws of sockets) ws.terminate();
    await local.close();
  }
});
