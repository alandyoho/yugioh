import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { deckPrint, MILESTONES } from '../src/milestones.js';
import { createStarterDecks } from '../src/starterDecks.js';
import { badgesOf } from '../shared/badges.js';
import { XP, xpOf } from '../shared/xp.js';

const main = (tag, n = 14) => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, name: `${tag} ${i}`, quantity: 3 })); // 14 x 3 = 42

test('badges for Decks and friends', async () => {
  const local = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`, { db } = local;
  const call = async (token, method, path, body) => {
    const res = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const join = async (name) => {
    const { body: { token } } = await call(null, 'POST', '/auth/signup', { email: `${name}@example.test`, password: 'secret-pass-1' });
    assert.equal((await call(token, 'PUT', `/db/users/${name}`, { data: { username: name, email: `${name}@example.test`, decks: [], friends: [], friendRequests: [] } })).status, 200);
    return token;
  };
  const change = (name, fields) => db.putDocument('users', name, { ...db.getDocument('users', name), ...fields });
  const badges = async (token, name) => Object.fromEntries((await call(token, 'GET', `/stats?username=${name}`)).body.badges.map((b) => [b.id, b]));
  try {
    const ann = await join('ann'), bob = await join('bob');
    const save = (name, mainDeck) => db.putDocument('decks', `ann-${name}`, { mainDeck, extraDeck: [] });
    let b = await badges(ann, 'ann');
    assert.deepEqual([b['built-1'].earned, b['built-5'].have, b['friends-1'].earned], [null, 0, null]);
    assert.equal(db.getDocument(MILESTONES, 'ann'), null, 'nothing is kept of nothing');

    // Too small, a starter Deck, and the same Deck twice.
    const starter = createStarterDecks({ card: () => null }).mains()[0];
    save('small', main('s', 13)); save('starter', starter); save('one', main('a')); save('same', [...main('a')].reverse());
    change('ann', { decks: ['small', 'starter', 'one', 'same', 'gone'] });
    b = await badges(ann, 'ann');
    assert.ok(b['built-1'].earned);
    assert.equal(b['built-5'].have, 1);

    // Asked, but not friends yet; then friends.
    change('ann', { friends: ['bob'] });
    assert.equal((await badges(ann, 'ann'))['friends-1'].earned, null);
    change('bob', { friends: ['ann'] });
    assert.ok((await badges(ann, 'ann'))['friends-1'].earned);

    // A friend's Deck doesn't count until it's changed.
    const { status, body } = await call(bob, 'POST', '/friends/ann/decks/one/copy', { username: 'bob' });
    assert.equal(status, 201);
    assert.equal((await badges(bob, 'bob'))['built-1'].earned, null);
    const copy = db.getDocument('decks', `bob-${body.deck}`);
    db.putDocument('decks', `bob-${body.deck}`, { ...copy, mainDeck: [...copy.mainDeck, { id: 'new', name: 'New', quantity: 1 }] });
    assert.ok((await badges(bob, 'bob'))['built-1'].earned);

    // Five Decks, deleted before anyone looked: still earned, and it can be shown.
    for (const tag of ['c', 'd', 'e', 'f']) save(tag, main(tag));
    change('ann', { decks: ['one', 'c', 'd', 'e', 'f'] });
    assert.equal((await call(ann, 'PATCH', '/db/users/ann', { fields: { decks: ['one'] } })).status, 200);
    for (const tag of ['c', 'd', 'e', 'f']) assert.equal((await call(ann, 'DELETE', `/db/decks/ann-${tag}`)).status, 200);
    b = await badges(ann, 'ann');
    assert.ok(b['built-5'].earned);
    assert.deepEqual([b['built-5'].have, b['built-10'].have, b['built-10'].earned], [5, 5, null]);
    assert.equal((await call(ann, 'POST', '/badges/show', { username: 'ann', badge: 'built-5' })).status, 200);
    assert.equal((await call(ann, 'POST', '/badges/show', { username: 'ann', badge: 'built-10' })).status, 403);

    // The same rank on your page and beside your picture.
    assert.equal((await call(ann, 'GET', '/rank?username=ann')).body.rank, (await call(ann, 'GET', '/stats?username=ann')).body.rank);

    // The name can be taken again, without the badges.
    assert.equal((await call(bob, 'DELETE', '/db/users/bob')).status, 200);
    assert.equal(db.getDocument(MILESTONES, 'bob'), null);
  } finally {
    await local.close();
  }
});

test('they give XP, but not to the duel of the same moment', () => {
  const duel = { at: 1000, startedAt: 1, turns: 5, first: 'ann', host: 'ann', guest: 'bob', winner: null, how: 'life', players: { ann: {}, bob: {} } };
  const kept = { built: 1, friends: 10, at: { 'built-1': 1000, 'friends-10': 1000 } };
  const without = xpOf([duel], 'ann', null, 2000), xp = xpOf([duel], 'ann', null, 2000, badgesOf([duel], 'ann', null, kept));
  assert.equal(xp.xp - without.xp, XP.badge + XP.gold);
  assert.equal(xp.last.badges, 0);
  assert.equal(deckPrint([{ name: 'A', quantity: 2 }, { name: 'B' }]), deckPrint([{ name: 'B', quantity: 1 }, { name: 'A', quantity: 2 }]));
});
