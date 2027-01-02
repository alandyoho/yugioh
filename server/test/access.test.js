import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { checkWrite, deckOwner } from '../src/access.js';

let app;
let base;
before(async () => {
  app = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
});
after(() => app.close());

async function call(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
const put = (token, path, data, merge = false) => call('PUT', `/db/${path}`, token, { data, merge });
const patch = (token, path, fields) => call('PATCH', `/db/${path}`, token, { fields });
const del = (token, path) => call('DELETE', `/db/${path}`, token);
const get = async (token, path) => (await call('GET', `/db/${path}`, token)).body.data;
const add = (...values) => ({ __op: 'arrayUnion', values });
const remove = (...values) => ({ __op: 'arrayRemove', values });

async function player(username) {
  const email = `${username}@example.test`;
  const { token } = (await call('POST', '/auth/signup', null, { email, password: 'secret123' })).body;
  assert.equal((await put(token, `users/${username}`, { username, email, friends: [], friendRequests: [], duelInvites: [], decks: [] })).status, 200);
  return token;
}

test('profiles: yours to change; others only for friend requests, accepting them and duel invites', async () => {
  const alice = await player('alice');
  const mallory = await player('mallory');

  // Someone else's profile can't be edited, replaced or deleted.
  assert.equal((await patch(mallory, 'users/alice', { imageURL: 'rude.png' })).status, 403);
  assert.equal((await put(mallory, 'users/alice', { username: 'alice', email: 'mallory@example.test' })).status, 403);
  assert.equal((await put(mallory, 'users/alice', { imageURL: 'rude.png' }, true)).status, 403);
  assert.equal((await del(mallory, 'users/alice')).status, 403);
  assert.equal((await patch(mallory, 'users/alice', { friends: add('mallory') })).status, 403, "she didn't ask");
  assert.equal((await patch(mallory, 'users/alice', { friendRequests: add('bob') })).status, 403, 'only your own name');
  assert.equal((await patch(mallory, 'users/alice', { friendRequests: remove('bob') })).status, 403);
  assert.equal((await patch(mallory, 'users/alice', { friendRequests: add('mallory'), imageURL: 'x' })).status, 403, 'nothing else alongside');
  assert.equal((await patch(mallory, 'users/alice', { duelInvites: add('mallory') })).status, 403, 'no room inviting her');
  assert.equal((await get(alice, 'users/alice')).imageURL, undefined);

  // Your own: anything, except your email and username.
  assert.equal((await patch(alice, 'users/alice', { imageURL: 'me.png', hosting: true })).status, 200);
  assert.equal((await patch(alice, 'users/alice', { email: 'mallory@example.test' })).status, 403);
  assert.equal((await patch(alice, 'users/alice', { username: 'queen' })).status, 403);

  // New profiles: your own email, and one per account; taken names stay taken.
  const { token: eve } = (await call('POST', '/auth/signup', null, { email: 'eve@example.test', password: 'secret123' })).body;
  assert.equal((await put(eve, 'users/eve', { username: 'eve', email: 'alice@example.test' })).status, 403);
  assert.equal((await put(eve, 'users/eve', { username: 'notEve', email: 'eve@example.test' })).status, 403);
  assert.equal((await put(eve, 'users/alice', { username: 'alice', email: 'eve@example.test' })).status, 403);
  assert.equal((await put(eve, 'users/eve', { username: 'eve', email: 'eve@example.test' })).status, 200);
  assert.equal((await put(eve, 'users/eve2', { username: 'eve2', email: 'eve@example.test' })).status, 403);

  // Friend requests: send one, then the other player accepts it, as the app does.
  assert.equal((await patch(mallory, 'users/alice', { friendRequests: add('mallory') })).status, 200);
  assert.equal((await patch(alice, 'users/alice', { friends: add('mallory') })).status, 200);
  assert.equal((await patch(alice, 'users/mallory', { friends: add('alice') })).status, 200, 'mallory asked her');
  assert.equal((await patch(alice, 'users/alice', { friendRequests: remove('mallory') })).status, 200);
  assert.deepEqual((await get(mallory, 'users/mallory')).friends, ['alice']);
  // ...and still can, once friends.
  assert.equal((await patch(alice, 'users/mallory', { friends: add('alice') })).status, 200);

  // Duel invites: only while your room invites that player.
  assert.equal((await put(alice, 'rooms/alice', { host: 'alice', opponent: '', invited: 'mallory', inviteDeclined: false })).status, 200);
  assert.equal((await patch(alice, 'users/mallory', { duelInvites: add('alice') })).status, 200);
  assert.equal((await patch(alice, 'users/eve', { duelInvites: add('alice') })).status, 403);

  // Changing your email in Settings brings your profile along, so it stays yours.
  const changed = await call('POST', '/auth/email', alice, { currentPassword: 'secret123', newEmail: 'alice2@example.test' });
  assert.equal(changed.status, 200);
  assert.equal((await get(alice, 'users/alice')).email, 'alice2@example.test');
  assert.equal((await patch(alice, 'users/alice', { imageURL: 'still-me.png' })).status, 200);
});

test('decks: only your own', async () => {
  const bob = await player('bob');
  // "bob-x" joined before names had rules (a new one can't have "-" in it).
  const bobx = (await call('POST', '/auth/signup', null, { email: 'bob-x@example.test', password: 'secret123' })).body.token;
  app.db.putDocument('users', 'bob-x', { username: 'bob-x', email: 'bob-x@example.test', friends: [], friendRequests: [], decks: [] });
  assert.equal((await put(bob, 'decks/bob-Dragons', { mainDeck: [] })).status, 200);
  assert.equal((await put(bobx, 'decks/bob-Dragons', { mainDeck: ['stolen'] })).status, 403);
  assert.equal((await patch(bobx, 'decks/bob-Dragons', { mainDeck: [] })).status, 403);
  assert.equal((await del(bobx, 'decks/bob-Dragons')).status, 403);
  // "bob-x-Warriors" is bob-x's, not bob's, though it starts with "bob-".
  assert.equal((await put(bob, 'decks/bob-x-Warriors', { mainDeck: [] })).status, 403);
  assert.equal((await put(bobx, 'decks/bob-x-Warriors', { mainDeck: [] })).status, 200);
  // A deck for nobody who exists.
  assert.equal((await put(bob, 'decks/ghost-Deck', { mainDeck: [] })).status, 403);
  assert.equal((await del(bob, 'decks/bob-Dragons')).status, 200);
  assert.equal(deckOwner('bob-x-Warriors', ['bob', 'bob-x']), 'bob-x');
  assert.equal(deckOwner('bob-xylophone', ['bob', 'bob-x']), 'bob');
});

test('rooms: the two players in it; others can only join an open one or turn down an invite', async () => {
  const host = await player('host');
  const guest = await player('guest');
  const third = await player('third');
  const friend = await player('friend');

  // Only the host opens a room, under their own name.
  assert.equal((await put(guest, 'rooms/host', { host: 'host', opponent: '' })).status, 200, 'answers OK but does nothing');
  assert.equal(await get(host, 'rooms/host'), null);
  assert.equal((await put(host, 'rooms/host', { host: 'guest', opponent: '' })).status, 403);
  assert.equal((await put(host, 'rooms/host', { host: 'host', opponent: '', lastSeen: 1 })).status, 200);

  // Before anyone joins, others can't touch it, or put someone else in it.
  assert.equal((await patch(third, 'rooms/host', { lastSeen: 2 })).status, 403);
  assert.equal((await patch(third, 'rooms/host', { opponent: 'guest' })).status, 403);
  assert.equal((await del(third, 'rooms/host')).status, 403);
  assert.equal((await patch(host, 'rooms/host', { opponent: 'guest' })).status, 403, 'the host can only wait for a player');

  // A player joins it themselves; then it's full.
  assert.equal((await patch(guest, 'rooms/host', { opponent: 'guest' })).status, 200);
  assert.equal((await patch(third, 'rooms/host', { opponent: 'third' })).status, 403);
  assert.equal((await patch(third, 'rooms/host', { 'hostBoard.hand': [] })).status, 403);

  // Both players play: dotted fields, whole boards, lastSeen.
  assert.equal((await patch(guest, 'rooms/host', { 'guestBoard.hand': ['Kuriboh'] })).status, 200);
  assert.equal((await patch(host, 'rooms/host', { 'hostBoard.hand': ['Dark Magician'], lastSeen: 3 })).status, 200);
  assert.equal((await patch(guest, 'rooms/host', { host: 'guest' })).status, 403);
  assert.equal((await patch(guest, 'rooms/host', { opponent: 'third' })).status, 403);

  // The guest leaves (the app writes opponent ""); only the host closes the room.
  assert.equal((await put(guest, 'rooms/host', { opponent: '' }, true)).status, 200);
  assert.equal((await del(guest, 'rooms/host')).status, 403);
  assert.equal((await patch(guest, 'rooms/host', { lastSeen: 4 })).status, 403, 'no longer in it');
  assert.equal((await del(host, 'rooms/host')).status, 200);
  // Leaving after the host already closed it is fine and doesn't bring the room back.
  assert.equal((await put(guest, 'rooms/host', { opponent: '' }, true)).status, 200);
  assert.equal(await get(host, 'rooms/host'), null);

  // A room for an invited friend: only they may join, or decline.
  await put(host, 'rooms/host', { host: 'host', opponent: '', invited: 'friend', inviteDeclined: false });
  assert.equal((await patch(third, 'rooms/host', { opponent: 'third' })).status, 403);
  assert.equal((await patch(third, 'rooms/host', { inviteDeclined: true })).status, 403);
  assert.equal((await patch(friend, 'rooms/host', { inviteDeclined: true })).status, 200);
  assert.equal((await patch(friend, 'rooms/host', { opponent: 'friend' })).status, 403, 'after declining');
  await patch(host, 'rooms/host', { inviteDeclined: false });
  assert.equal((await patch(friend, 'rooms/host', { opponent: 'friend' })).status, 200);
});

test('the practice bot may join a room that invites someone else', () => {
  const profiles = [
    { id: 'host', data: { email: 'host@x' } },
    { id: 'friend', data: { email: 'friend@x' } },
    { id: 'kaiba-bot', data: { email: 'kaiba-bot@bot.local' } },
  ];
  const previous = { host: 'host', opponent: '', invited: 'friend' };
  const write = (email, botName) => checkWrite({
    me: { email }, profiles, collection: 'rooms', id: 'host', method: 'PATCH',
    body: { fields: { opponent: 'kaiba-bot' } }, previous, next: { ...previous, opponent: 'kaiba-bot' }, botName,
  });
  assert.equal(write('kaiba-bot@bot.local', 'kaiba-bot'), null);
  assert.throws(() => write('kaiba-bot@bot.local', null), { code: 'permission-denied' });
});

test('cards: added once by anyone, never changed or removed', async () => {
  const yugi = await player('cardyugi');
  const rex = await player('cardrex');
  assert.equal((await put(yugi, 'cards/46986414', { name: 'Dark Magician', atk: 2500 })).status, 200);
  const again = await put(rex, 'cards/46986414', { name: 'Dark Magician', atk: 9999 });
  assert.equal(again.status, 200);
  assert.equal((await get(rex, 'cards/46986414')).atk, 2500);
  assert.equal((await patch(rex, 'cards/46986414', { atk: 9999 })).status, 200);
  assert.equal((await get(rex, 'cards/46986414')).atk, 2500);
  assert.equal((await del(rex, 'cards/46986414')).status, 403);
});
