import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { friendNews } from '../src/push.js';
import { DEFAULT_LIMITS } from '../src/limits.js';

test('what a write to a profile says about friends', () => {
  assert.deepEqual(friendNews({ friendRequests: [] }, { friendRequests: ['yugi'] }), { kind: 'friendRequest', from: 'yugi' });
  assert.deepEqual(friendNews({}, { friends: ['yugi'] }), { kind: 'friendAccepted', from: 'yugi' });
  assert.equal(friendNews({ friendRequests: ['yugi'] }, { friendRequests: ['yugi'] }), null);
  assert.equal(friendNews({ friends: ['yugi'] }, { friends: [] }), null);
});

test('a friend request and a yes to it notify the other player, once each', async () => {
  const pushes = [];
  const app = createServer({ dataDir: ':memory:', limits: { friendPushPerPair: DEFAULT_LIMITS.friendPushPerPair }, log: { error() {}, log() {} }, push: { configured: () => true, send: async (tokens, n) => { pushes.push({ tokens, ...n }); return []; } } });
  const { port } = await app.listen(0, '127.0.0.1');
  const go = async (method, path, token, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const change = (token, name, list, op, who) => go('PATCH', `/db/users/${name}`, token, { fields: { [list]: { __op: op, values: [who] } } });
  try {
    const tokens = {};
    for (const [name, letter] of [['yugi', 'a'], ['joey', 'b'], ['kaiba', 'c']]) {
      const { token } = (await go('POST', '/auth/signup', null, { email: `${name}@example.test`, password: 'secret123' })).body;
      tokens[name] = token;
      await go('PUT', `/db/users/${name}`, token, { data: { username: name, email: `${name}@example.test`, decks: [], friends: [], friendRequests: [] } });
      if (name !== 'kaiba') assert.equal((await go('POST', '/push/register', token, { token: letter.repeat(64), username: name })).status, 200);
    }
    app.db.putDocument('users', 'yugi', { ...app.db.getDocument('users', 'yugi'), shownName: 'King' });

    assert.equal((await change(tokens.yugi, 'joey', 'friendRequests', 'arrayUnion', 'yugi')).status, 200);
    assert.deepEqual(pushes.splice(0), [{ tokens: ['b'.repeat(64)], title: 'Friend request', body: 'King sent you a friend request.', data: { type: 'friendRequest', from: 'yugi' } }]);
    // The same request again changes nothing.
    await change(tokens.yugi, 'joey', 'friendRequests', 'arrayUnion', 'yugi');
    assert.deepEqual(pushes, []);

    // Accepting, in the app's order: only the player who asked hears of it.
    await change(tokens.joey, 'joey', 'friends', 'arrayUnion', 'yugi');
    await change(tokens.joey, 'yugi', 'friends', 'arrayUnion', 'joey');
    await change(tokens.joey, 'joey', 'friendRequests', 'arrayRemove', 'yugi');
    assert.deepEqual(pushes.splice(0), [{ tokens: ['a'.repeat(64)], title: 'New friend', body: 'joey accepted your friend request.', data: { type: 'friendAccepted', from: 'joey' } }]);

    // Nobody can send one in someone else's name.
    assert.equal((await change(tokens.kaiba, 'yugi', 'friendRequests', 'arrayUnion', 'joey')).status, 403);
    assert.deepEqual(pushes, []);
    // Turned down and asked again and again: two notifications an hour at most.
    for (let i = 0; i < 4; i++) {
      assert.equal((await change(tokens.kaiba, 'yugi', 'friendRequests', 'arrayUnion', 'kaiba')).status, 200);
      await change(tokens.yugi, 'yugi', 'friendRequests', 'arrayRemove', 'kaiba');
    }
    assert.equal(pushes.length, 2);
  } finally { await app.close(); }
});
