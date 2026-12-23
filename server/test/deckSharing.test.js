import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { freeDeckName, deckSize, areFriends } from '../src/deckSharing.js';

test('helpers: free names, sizes, friendship both ways', () => {
  const taken = new Set(['Dragons', 'Dragons (2)']);
  assert.equal(freeDeckName('Dragons', (n) => taken.has(n)), 'Dragons (3)');
  assert.equal(freeDeckName('a/b', () => false), 'a-b');
  assert.deepEqual(deckSize({ mainDeck: [{ quantity: 3 }, { quantity: '2' }, {}], extraDeck: [{ quantity: 1 }] }), { main: 6, extra: 1 });
  assert.equal(areFriends({ username: 'a', friends: ['b'] }, { username: 'b', friends: ['a'] }), true);
  assert.equal(areFriends({ username: 'a', friends: ['b'] }, { username: 'b', friends: [] }), false);
});

test('friends can send each other decks, and copy each other\'s', async () => {
  const pushes = [];
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} }, push: { configured: () => true, send: async (tokens, n) => { pushes.push(n); return []; } } });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, p, { token, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const signup = async (name, friends) => {
      const token = (await go('POST', '/auth/signup', { body: { email: `${name}@example.test`, password: 'secret123' } })).body.token;
      await go('PUT', `/db/users/${name}`, { token, body: { data: { username: name, email: `${name}@example.test`, decks: [], friends } } });
      return token;
    };
    const yugi = await signup('yugi', ['joey']);
    const joey = await signup('joey', ['yugi']);
    const kaiba = await signup('kaiba', []);
    const deck = { mainDeck: [{ id: 1, name: 'Dark Magician', type: 'Normal Monster', quantity: 3 }], extraDeck: [{ id: 2, name: 'Dark Paladin', type: 'Fusion Monster', quantity: 1 }] };
    await go('PUT', '/db/decks/yugi-Magicians', { token: yugi, body: { data: deck } });
    await go('PATCH', '/db/users/yugi', { token: yugi, body: { fields: { decks: { __op: 'arrayUnion', values: ['Magicians'] } } } });

    // Sending: only to friends, only your own decks.
    assert.equal((await go('POST', '/decks/send', { token: yugi, body: { from: 'yugi', deck: 'Magicians', to: 'kaiba' } })).status, 403);
    assert.equal((await go('POST', '/decks/send', { token: kaiba, body: { from: 'yugi', deck: 'Magicians', to: 'joey' } })).status, 403);
    assert.equal((await go('POST', '/decks/send', { token: yugi, body: { from: 'yugi', deck: 'Nope', to: 'joey' } })).status, 404);
    const sent = await go('POST', '/decks/send', { token: yugi, body: { from: 'yugi', deck: 'Magicians', to: 'joey' } });
    assert.equal(sent.status, 201);
    assert.equal(pushes[0].data.type, 'deckGift');

    // Joey sees it, and only Joey.
    const { gifts } = (await go('GET', '/decks/gifts?username=joey', { token: joey })).body;
    assert.deepEqual(gifts.map(({ from, name, main, extra }) => ({ from, name, main, extra })), [{ from: 'yugi', name: 'Magicians', main: 3, extra: 1 }]);
    assert.equal((await go('GET', '/decks/gifts?username=joey', { token: kaiba })).status, 403);
    assert.equal((await go('POST', `/decks/gifts/${encodeURIComponent(gifts[0].id)}/accept`, { token: kaiba, body: { username: 'kaiba' } })).status, 404);
    // Accepting adds it to Joey's decks and clears it.
    const accepted = await go('POST', `/decks/gifts/${encodeURIComponent(gifts[0].id)}/accept`, { token: joey, body: { username: 'joey' } });
    assert.deepEqual(accepted, { status: 201, body: { deck: 'Magicians' } });
    assert.equal((await go('GET', '/db/decks/joey-Magicians', { token: joey })).body.data.mainDeck[0].name, 'Dark Magician');
    assert.ok((await go('GET', '/db/users/joey', { token: joey })).body.data.decks.includes('Magicians'));
    assert.deepEqual((await go('GET', '/decks/gifts?username=joey', { token: joey })).body.gifts, []);
    // A second one gets a new name; turning one down removes it.
    await go('POST', '/decks/send', { token: yugi, body: { from: 'yugi', deck: 'Magicians', to: 'joey' } });
    const [second] = (await go('GET', '/decks/gifts?username=joey', { token: joey })).body.gifts;
    assert.equal((await go('DELETE', `/decks/gifts/${encodeURIComponent(second.id)}?username=joey`, { token: joey })).status, 200);
    assert.deepEqual((await go('GET', '/decks/gifts?username=joey', { token: joey })).body.gifts, []);

    // A friend's decks: names and sizes, and a copy on request. Strangers see nothing.
    assert.deepEqual((await go('GET', '/friends/yugi/decks?username=joey', { token: joey })).body, { decks: [{ name: 'Magicians', main: 3, extra: 1 }] });
    assert.equal((await go('GET', '/friends/yugi/decks?username=kaiba', { token: kaiba })).status, 403);
    const copied = await go('POST', '/friends/yugi/decks/Magicians/copy', { token: joey, body: { username: 'joey' } });
    assert.deepEqual(copied, { status: 201, body: { deck: 'Magicians (2)' } });
    assert.equal((await go('POST', '/friends/yugi/decks/Missing/copy', { token: joey, body: { username: 'joey' } })).status, 404);
    assert.equal((await go('POST', '/friends/yugi/decks/Magicians/copy', { token: kaiba, body: { username: 'kaiba' } })).status, 403);
    // The other deck collection is never served through /db.
    assert.equal((await go('GET', '/db/deckGifts/x', { token: joey })).status, 404);
  } finally {
    await local.close();
  }
});
