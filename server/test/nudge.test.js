import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNudge, NUDGE_MS } from '../src/nudge.js';
import { applyDuelRules } from '../src/duel.js';
import { freshBoard } from '../src/rematch.js';

const room = (duel = {}, more = {}) => ({
  host: 'yugi', opponent: 'kaiba', hostBoard: freshBoard(), guestBoard: freshBoard(),
  duel: { startedAt: 1, turn: 5, turnPlayer: 'kaiba', phase: 'main1', result: null, log: [], ...duel }, ...more,
});

test('a nudge goes to the player the duel waits for', () => {
  const { room: after, turn } = applyNudge(room(), 'yugi', { now: 1e9, roomId: 'yugi~2' });
  assert.equal(turn.to, 'kaiba');
  assert.equal(turn.message.title, 'yugi nudged you');
  assert.deepEqual(turn.message.data, { type: 'yourTurn', room: 'yugi~2', rival: 'yugi' });
  assert.deepEqual(after.duel.nudges, { yugi: 1e9 });
});

test('not while it is your own move, even in their turn', () => {
  assert.throws(() => applyNudge(room({ turnPlayer: 'yugi' }), 'yugi'), /your move/);
  const attacked = { pendingAttack: { by: 'kaiba', status: 'declared' } };
  assert.throws(() => applyNudge(room(attacked), 'yugi'), /your move/);
  assert.equal(applyNudge(room(attacked), 'kaiba').turn.to, 'yugi');
});

test('once every ten minutes from each player', () => {
  const { room: after } = applyNudge(room(), 'yugi', { now: 1e9 });
  assert.throws(() => applyNudge(after, 'yugi', { now: 1e9 + NUDGE_MS - 90_000 }), /in 2 minutes/);
  assert.throws(() => applyNudge(after, 'yugi', { now: 1e9 + NUDGE_MS - 1 }), /in 1 minute\./);
  assert.ok(applyNudge(after, 'yugi', { now: 1e9 + NUDGE_MS }));
  const mine = { ...after, duel: { ...after.duel, turnPlayer: 'yugi' } };
  assert.ok(applyNudge(mine, 'kaiba', { now: 1e9 + 1 }), 'the other player has their own wait');
});

test('only the players of a duel under way, and not the practice bot', () => {
  assert.throws(() => applyNudge(null, 'yugi'), /gone/);
  assert.throws(() => applyNudge(room(), 'joey'), /aren't in this duel/);
  assert.throws(() => applyNudge(room({ result: { winner: 'yugi' } }), 'yugi'), /already over/);
  assert.throws(() => applyNudge(room(), 'yugi', { botName: 'kaiba' }), /practice bot/);
});

test('writing the room can\'t reset the wait', () => {
  const { room: after } = applyNudge(room(), 'yugi', { now: 1e9 });
  const { nudges, ...duel } = after.duel;
  assert.deepEqual(applyDuelRules(after, { ...after, duel }).duel.nudges, nudges);
  assert.equal(applyDuelRules(room(), room({ nudges: { kaiba: 5 } })).duel.nudges, undefined);
});

test('through the server: the nudge and the draw offer reach the other phone, and only the two players can send them', async () => {
  const { createServer } = await import('../src/server.js');
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ok: true }; }) };
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} }, push });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username) => {
    const { token } = (await go('POST', '/auth/signup', { email: `${username}@example.test`, password: 'secret123' })).body;
    await go('PUT', `/db/users/${username}`, { data: { username, email: `${username}@example.test` } }, token);
    return token;
  };
  try {
    const [ann, bob, cat] = [await player('ann'), await player('bob'), await player('cat')];
    await go('POST', '/push/register', { token: 'b'.repeat(64), username: 'bob' }, bob);
    await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, ann);
    await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, bob);
    await go('PATCH', '/db/rooms/ann', { fields: { 'duel.turnPlayer': 'bob', 'duel.turn': 4 } }, ann);
    await new Promise((r) => setTimeout(r, 50));
    pushes.length = 0;
    const send = (url, who, token, more = {}) => go('POST', url, { host: 'ann', username: who, ...more }, token);
    assert.equal((await send('/duel/nudge', 'cat', cat)).status, 403);
    assert.equal((await send('/duel/nudge', 'ann', cat)).status, 403, "not in someone else's name");
    assert.deepEqual((await send('/duel/nudge', 'ann', ann)).body, { sent: true });
    assert.equal((await send('/duel/nudge', 'ann', ann)).status, 429);
    assert.deepEqual(pushes.map((p) => p.message.title), ['ann nudged you']);

    assert.equal((await send('/duel/draw', 'ann', ann, { action: 'offer' })).status, 200);
    assert.equal(pushes.at(-1).message.title, 'Draw offer');
    assert.equal((await send('/duel/draw', 'bob', ann, { action: 'accept' })).status, 403, 'nobody accepts for the other player');
    assert.equal((await send('/duel/draw', 'bob', bob, { action: 'accept' })).status, 200);
    const { duel } = (await go('GET', '/db/rooms/ann', undefined, ann)).body.data;
    assert.equal(duel.result.winner, null);
    assert.equal(pushes.length, 2);
  } finally {
    await local.close();
  }
});
