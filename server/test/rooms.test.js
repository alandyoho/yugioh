import test from 'node:test';
import assert from 'node:assert/strict';
import { duelsOf, MAX_DUELS_AT_ONCE, openRooms, pickRoomId, roomOwner, waitingFor } from '../src/rooms.js';
import { createServer } from '../src/server.js';

const going = (host, opponent, extra = {}) => ({ host, opponent, duel: { startedAt: 1, turn: 2, turnPlayer: host, ...extra } });
const none = () => false;

test('whose room an id is', () => {
  const players = new Set(['ann', 'bob~2']);
  const is = (n) => players.has(n);
  assert.equal(roomOwner('ann', is), 'ann');
  assert.equal(roomOwner('ann~2', is), 'ann');
  assert.equal(roomOwner('bob~2', is), 'bob~2', "a player's own name comes first");
  assert.equal(roomOwner('carl~2', is), 'carl~2');
});

test('a new room never takes the place of a duel under way', () => {
  const at = (id, data) => ({ id, data });
  assert.equal(pickRoomId([], 'ann', none), 'ann');
  assert.equal(pickRoomId([at('ann', going('ann', 'bob'))], 'ann', none), 'ann~2');
  assert.equal(pickRoomId([at('ann', going('ann', 'bob')), at('ann~2', { host: 'ann', opponent: '' })], 'ann', none), 'ann~2', 'a waiting room is used again');
  assert.equal(pickRoomId([at('ann', going('ann', 'bob', { result: { winner: 'ann' } }))], 'ann', none), 'ann', 'a finished one too');
  assert.equal(pickRoomId([at('ann', { ...going('ann', 'bob', { result: { winner: 'ann' } }), match: { over: false } })], 'ann', none), 'ann~2', 'a Match between duels is not finished');
  assert.equal(pickRoomId([at('ann', going('ann', 'bob'))], 'ann', (n) => n === 'ann~2'), 'ann~3', "another player's name");
  const full = Array.from({ length: MAX_DUELS_AT_ONCE }, (_, i) => at(i ? `ann~${i + 1}` : 'ann', going('ann', 'bob')));
  assert.equal(pickRoomId(full.slice(0, -1), 'ann', none), `ann~${MAX_DUELS_AT_ONCE}`);
});

test('whom a duel is waiting for', () => {
  assert.equal(waitingFor(going('ann', 'bob'), 'ann'), true);
  assert.equal(waitingFor(going('ann', 'bob'), 'bob'), false);
  assert.equal(waitingFor(going('ann', 'bob', { pendingSummon: { by: 'ann' } }), 'bob'), true);
  assert.equal(waitingFor(going('ann', 'bob', { pendingSummon: { by: 'ann' } }), 'ann'), false);
  assert.equal(waitingFor(going('ann', 'bob', { pendingChoice: { by: 'ann', chooser: 'bob' } }), 'bob'), true);
  assert.equal(waitingFor(going('ann', 'bob', { pendingAttack: { by: 'ann', status: 'declared' } }), 'bob'), true);
});

test('your duels: hosted and joined, those waiting for you first; not finished or empty ones', () => {
  const rooms = [
    { id: 'ann', data: going('ann', 'bob', { turnPlayer: 'bob', log: [{ at: 9 }] }) },
    { id: 'carl~2', data: going('carl', 'ann', { turnPlayer: 'ann' }) },
    { id: 'dan', data: going('dan', 'ann', { result: { winner: 'dan' } }) },
    { id: 'ann~2', data: { host: 'ann', opponent: '' } },
    { id: 'eve', data: going('eve', 'bob') },
  ];
  const mine = duelsOf(rooms, 'ann');
  assert.deepEqual(mine.map((d) => [d.room, d.hosting, d.opponentName, d.yourMove]), [['carl~2', false, 'carl', true], ['ann', true, 'bob', false]]);
});

test('rooms to join: waiting, open now, and not private to someone else', () => {
  const now = 1_000_000;
  const at = (id, data) => ({ id, data: { host: id, opponent: '', lastSeen: now, ...data } });
  const list = openRooms([at('ann'), at('bob'), at('carl', { lastSeen: now - 5 * 60_000 }), at('dan', { invited: 'eve' }), at('dan~2', { host: 'dan', invited: 'ann' })], 'ann', now);
  assert.deepEqual(list.map((r) => [r.room, r.username, r.invitedYou]), [['dan~2', 'dan', true], ['bob', 'bob', false]]);
});

async function start(options = {}) {
  const local = createServer({ dataDir: ':memory:', log: { log() {}, error() {} }, ...options });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username) => {
    const { token } = (await go('POST', '/auth/signup', { email: `${username}@example.test`, password: 'secret123' })).body;
    assert.equal((await go('PUT', `/db/users/${username}`, { data: { username, email: `${username}@example.test` } }, token)).status, 200);
    return token;
  };
  return { local, go, player };
}

test('two duels at once: each keeps its own state, notifications name the room, leaving one leaves the other', async () => {
  const pushes = [];
  const push = { configured: () => true, send: async (tokens, message) => tokens.map((token) => { pushes.push(message); return { token, ok: true }; }) };
  const { local, go, player } = await start({ push });
  try {
    const [ann, bob, carl] = [await player('ann'), await player('bob'), await player('carl')];
    const open = (body, token) => go('POST', '/duel/open', body, token);
    assert.deepEqual((await open({ username: 'ann' }, ann)).body, { room: 'ann' });
    assert.equal((await open({ username: 'ann' }, bob)).status, 403);
    assert.equal((await go('PATCH', '/db/rooms/ann', { fields: { opponent: 'bob' } }, bob)).status, 200);

    // The second room, private to carl.
    assert.deepEqual((await open({ username: 'ann', invited: 'carl', format: 'match' }, ann)).body, { room: 'ann~2' });
    assert.equal((await go('PATCH', '/db/users/carl', { fields: { duelInvites: { __op: 'arrayUnion', values: ['ann~2'] } } }, bob)).status, 403, "bob can't send ann's invite");
    assert.equal((await go('PATCH', '/db/users/carl', { fields: { duelInvites: { __op: 'arrayUnion', values: ['ann~2'] } } }, ann)).status, 200);
    assert.equal((await go('POST', '/push/duel-invite', { from: 'ann', to: 'carl', room: 'ann~2' }, ann)).status, 200);
    assert.deepEqual((await go('GET', '/duel/rooms?username=carl', undefined, carl)).body.rooms.map((r) => r.room), ['ann~2']);
    assert.deepEqual((await go('GET', '/duel/rooms?username=bob', undefined, bob)).body.rooms, []);
    assert.equal((await go('PATCH', '/db/rooms/ann~2', { fields: { opponent: 'bob' } }, bob)).status, 403);
    assert.equal((await go('PATCH', '/db/rooms/ann~2', { fields: { opponent: 'carl' } }, carl)).status, 200);

    const room = async (id) => (await go('GET', `/db/rooms/${id}`, undefined, ann)).body.data;
    assert.equal((await room('ann')).opponent, 'bob');
    assert.equal((await room('ann~2')).host, 'ann');
    assert.ok((await room('ann~2')).match, 'a Match');
    assert.deepEqual((await go('GET', '/duel/mine?username=ann', undefined, ann)).body.duels.map((d) => d.room).sort(), ['ann', 'ann~2']);
    assert.deepEqual((await go('GET', '/duel/mine?username=carl', undefined, carl)).body.duels.map((d) => [d.room, d.hosting, d.opponentName]), [['ann~2', false, 'ann']]);
    assert.equal((await go('GET', '/duel/mine?username=ann', undefined, bob)).status, 403);

    // A turn passing to carl is about that room.
    await go('POST', '/push/register', { token: 'c'.repeat(64), username: 'carl' }, carl);
    let { turnPlayer } = (await room('ann~2')).duel;
    for (const turn of [2, 3]) {
      const next = turnPlayer === 'ann' ? 'carl' : 'ann';
      assert.equal((await go('PATCH', '/db/rooms/ann~2', { fields: { 'duel.turnPlayer': next, 'duel.turn': turn, 'duel.phase': 'draw' } }, turnPlayer === 'ann' ? ann : carl)).status, 200);
      turnPlayer = next;
    }
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(pushes.filter((m) => m.data.type === 'yourTurn').map((m) => m.data), [{ type: 'yourTurn', room: 'ann~2', rival: 'ann' }]);
    assert.equal((await room('ann')).duel.turn, 1, 'the other duel is untouched');

    // An older app opens its room over the duel in rooms/ann: refused, the duel stays.
    assert.equal((await go('PUT', '/db/rooms/ann', { data: { host: 'ann', opponent: '' } }, ann)).status, 403);
    assert.equal((await room('ann')).opponent, 'bob');

    assert.equal((await go('DELETE', '/db/rooms/ann~2', undefined, carl)).status, 403, 'only the host closes a room');
    assert.equal((await go('DELETE', '/db/rooms/ann~2', undefined, ann)).status, 200);
    assert.deepEqual((await go('GET', '/duel/mine?username=ann', undefined, ann)).body.duels.map((d) => d.room), ['ann']);
    assert.equal((await go('PUT', '/db/rooms/ann~3', { data: { host: 'ann', opponent: '' } }, bob)).body.exists, false, "nobody opens a room in another's name");
  } finally {
    await local.close();
  }
});

test('the most duels at once, for opening and joining', async () => {
  const { local, go, player } = await start();
  try {
    const [ann, bob] = [await player('ann'), await player('bob')];
    for (let i = 0; i < MAX_DUELS_AT_ONCE; i += 1) {
      const { room } = (await go('POST', '/duel/open', { username: 'ann' }, ann)).body;
      assert.equal((await go('PATCH', `/db/rooms/${room}`, { fields: { opponent: 'bob' } }, bob)).status, 200);
    }
    const more = await go('POST', '/duel/open', { username: 'ann' }, ann);
    assert.equal(more.status, 409);
    const carl = await player('carl');
    await go('POST', '/duel/open', { username: 'carl' }, carl);
    assert.equal((await go('PATCH', '/db/rooms/carl', { fields: { opponent: 'bob' } }, bob)).status, 403);
  } finally {
    await local.close();
  }
});

test('a bot in a paused duel makes room for another player, and comes back with its own', async () => {
  const started = [];
  const startBot = (room) => {
    const child = { exitCode: null, killed: false, kill() { this.killed = true; }, on() {} };
    started.push({ room, child });
    return child;
  };
  const { local, go, player } = await start({ startBot });
  try {
    const tokens = {};
    for (const name of ['ply1', 'ply2', 'ply3', 'ply4', 'ply5']) {
      tokens[name] = await player(name);
      await go('POST', '/duel/open', { username: name }, tokens[name]);
      if (name !== 'ply5') assert.equal((await go('POST', '/bot/invite', { username: name, room: name }, tokens[name])).status, 202);
    }
    assert.equal((await go('POST', '/bot/invite', { username: 'ply5', room: 'ply5' }, tokens.ply5)).status, 409, 'all in use');
    const bot = await player('robot');
    await go('PATCH', '/db/rooms/ply2', { fields: { opponent: 'robot' } }, bot);
    await go('PATCH', '/db/rooms/ply2', { fields: { lastSeen: Date.now() - 10 * 60_000 } }, tokens.ply2);
    assert.equal((await go('POST', '/bot/invite', { username: 'ply5', room: 'ply5' }, tokens.ply5)).status, 202);
    assert.deepEqual(started.filter((s) => s.child.killed).map((s) => s.room), ['ply2']);
    assert.equal((await go('POST', '/bot/invite', { username: 'ply5', room: 'ply1' }, tokens.ply5)).status, 403, "not into someone else's room");
  } finally {
    await local.close();
  }
});
