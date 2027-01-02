// The holes in accounts that M0 closes: a username that takes over someone's deck, friends nobody
// agreed to, decks anyone could read, and files anyone could replace.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { createServer, pictureType } from '../src/server.js';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { canReadDeck, checkWrite, ownFriendLists, nameShadows } from '../src/access.js';
import { nameProblem } from '../src/playerNames.js';
import { usernameProblem } from '../../src/utils/usernameRules.js';

let app;
let base;
let uploads;
before(async () => {
  // The server keeps this run's files in a new folder under TMPDIR: its own, so the tests can look inside.
  const was = process.env.TMPDIR;
  const own = fs.mkdtempSync(path.join(os.tmpdir(), 'account-holes-'));
  process.env.TMPDIR = own;
  app = createServer({ dataDir: ':memory:', log: { error() {} } });
  if (was === undefined) delete process.env.TMPDIR; else process.env.TMPDIR = was;
  uploads = path.join(own, fs.readdirSync(own).find((d) => d.startsWith('yugioh-uploads-')));
  const { port } = await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
});
// Downloads left half read would keep the server from closing.
after(() => { app.server.closeAllConnections(); return app.close(); });

async function call(method, path, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
const put = (token, path, data, merge = false) => call('PUT', `/db/${path}`, token, { data, merge });
const patch = (token, path, fields) => call('PATCH', `/db/${path}`, token, { fields });
const get = async (token, path) => (await call('GET', `/db/${path}`, token)).body.data;
const add = (...values) => ({ __op: 'arrayUnion', values });
const signup = async (email) => (await call('POST', '/auth/signup', null, { email, password: 'secret123' })).body.token;
const profile = (username, extra = {}) => ({ username, email: `${username.toLowerCase()}@example.test`, friends: [], friendRequests: [], duelInvites: [], decks: [], ...extra });
async function player(username) {
  const token = await signup(`${username.toLowerCase()}@example.test`);
  assert.equal((await put(token, `users/${username}`, profile(username))).status, 200);
  return token;
}
const upload = async (token, name, bytes, contentType = 'image/png') => {
  const res = await fetch(`${base}/files/${name}`, { method: 'PUT', headers: { 'Content-Type': contentType, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: bytes });
  return { status: res.status, body: await res.json() };
};
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

test('a new username has to fit the rules, whatever app asks', async () => {
  const token = await signup('shapes@example.test');
  for (const name of ['ab', 'a'.repeat(17), 'ann-Blue', 'has space', '1abc', '_abc', 'émile', 'a.b.c', 'ann~2']) {
    const made = await put(token, `users/${encodeURIComponent(name)}`, { username: name, email: 'shapes@example.test' });
    assert.ok(made.status === 403 || made.status === 400, `${name}: ${made.status}`);
    assert.equal(app.db.getDocument('users', name), null, name);
    // The same answer the sign-up screen gives.
    assert.ok(nameProblem(name) && usernameProblem(name), name);
  }
  assert.equal((await put(token, 'users/Shape_1', { username: 'Shape_1', email: 'shapes@example.test' })).status, 200);
});

test("a username can't be made that would own someone else's deck", async () => {
  const ann = await player('owner');
  assert.equal((await put(ann, 'decks/owner-Blue-Eyes', { mainDeck: ['mine'] })).status, 200);
  const thief = await signup('thief@example.test');
  // "owner-Blue" would be read as the owner of "owner-Blue-Eyes".
  assert.equal((await put(thief, 'users/owner-Blue', { username: 'owner-Blue', email: 'thief@example.test' })).status, 403);
  assert.equal((await put(thief, 'users/thief', { username: 'thief', email: 'thief@example.test' })).status, 200);
  assert.equal((await put(thief, 'decks/owner-Blue-Eyes', { mainDeck: ['stolen'] })).status, 403);
  assert.deepEqual(app.db.getDocument('decks', 'owner-Blue-Eyes'), { mainDeck: ['mine'] });

  // A player from before the rules has "-" in their name: nobody new can take the start of it.
  app.db.putDocument('users', 'old-timer', { username: 'old-timer', email: 'old@example.test', decks: ['Deck'] });
  app.db.putDocument('decks', 'old-timer-Deck', { mainDeck: ['theirs'] });
  const late = await signup('late@example.test');
  assert.equal((await put(late, 'users/old', { username: 'old', email: 'late@example.test' })).status, 403);
  assert.equal((await put(late, 'users/OLD', { username: 'OLD', email: 'late@example.test' })).status, 403);
  assert.equal((await put(late, 'users/older', { username: 'older', email: 'late@example.test' })).status, 200);
});

test("nobody becomes your friend by writing their own lists", async () => {
  const mallory = await player('mallory');
  const victim = await player('victim');
  assert.equal((await put(victim, 'decks/victim-Secret', { mainDeck: [{ id: 1, name: 'Dark Magician', quantity: 1 }] })).status, 200);
  await patch(victim, 'users/victim', { decks: add('Secret') });
  const isFriend = async () => (await call('GET', '/friends/victim/decks?username=mallory', mallory)).status === 200;
  const lists = () => { const p = app.db.getDocument('users', 'mallory'); return [p.friends, p.friendRequests]; };

  // "They asked me", then "yes": every way of writing it.
  await patch(mallory, 'users/mallory', { friendRequests: add('victim') });
  await patch(mallory, 'users/mallory', { friends: add('victim') });
  assert.deepEqual(lists(), [[], []]);
  await patch(mallory, 'users/mallory', { friendRequests: ['victim'], friends: ['victim'] });
  assert.deepEqual(lists(), [[], []]);
  await put(mallory, 'users/mallory', profile('mallory', { friends: ['victim'], friendRequests: ['victim'] }));
  await put(mallory, 'users/mallory', { friends: ['victim'] }, true);
  assert.deepEqual(lists(), [[], []]);
  // On their profile: only asking is allowed, and it isn't friendship.
  assert.equal((await patch(mallory, 'users/victim', { friends: add('mallory') })).status, 403);
  assert.equal((await patch(mallory, 'users/victim', { friendRequests: add('mallory') })).status, 200);
  assert.equal(await isFriend(), false);
  assert.equal((await patch(mallory, 'users/victim', { friends: add('mallory') })).status, 403);
  assert.equal(await isFriend(), false);
  // Nor do the rest of a profile's fields stop being saved along the way.
  assert.equal((await patch(mallory, 'users/mallory', { imageURL: 'pic', friends: add('victim') })).status, 200);
  assert.equal(app.db.getDocument('users', 'mallory').imageURL, 'pic');
  assert.deepEqual(lists(), [[], []]);

  // The victim says yes, the way the app does: now they are.
  assert.equal((await patch(victim, 'users/victim', { friends: add('mallory') })).status, 200);
  assert.equal((await patch(victim, 'users/mallory', { friends: add('victim') })).status, 200);
  assert.equal((await patch(victim, 'users/victim', { friendRequests: { __op: 'arrayRemove', values: ['mallory'] } })).status, 200);
  assert.equal(await isFriend(), true);
  // And saving your whole profile again afterwards keeps them.
  const whole = await get(mallory, 'users/mallory');
  assert.equal((await put(mallory, 'users/mallory', whole)).status, 200);
  assert.deepEqual(app.db.getDocument('users', 'mallory').friends, ['victim']);
});

test('a player who leaves takes everything with them, so the name starts from nothing', async () => {
  const stay = await player('stayer');
  const go = await player('leaver');
  assert.equal((await put(stay, 'decks/stayer-Secret', { mainDeck: ['stayer tech'] })).status, 200);
  await patch(stay, 'users/stayer', { decks: add('Secret') });
  assert.equal((await put(go, 'decks/leaver-Old', { mainDeck: ['old tech'] })).status, 200);
  await patch(go, 'users/leaver', { decks: add('Old') });
  assert.equal((await patch(go, 'users/stayer', { friendRequests: add('leaver') })).status, 200);
  assert.equal((await patch(stay, 'users/stayer', { friends: add('leaver') })).status, 200);
  assert.equal((await patch(stay, 'users/leaver', { friends: add('stayer') })).status, 200);
  // A deck each way, waiting; a request to someone else; an open room.
  assert.equal((await call('POST', '/decks/send', go, { from: 'leaver', deck: 'Old', to: 'stayer' })).status, 201);
  assert.equal((await call('POST', '/decks/send', stay, { from: 'stayer', deck: 'Secret', to: 'leaver' })).status, 201);
  const third = await player('thirdone');
  assert.equal((await patch(go, 'users/thirdone', { friendRequests: add('leaver') })).status, 200);
  assert.equal((await put(go, 'rooms/leaver', { opponent: '' })).status, 200);
  // A second room of theirs, known by its host field only; what the engine keeps for a room; and
  // an older player whose name starts with theirs.
  app.db.putDocument('rooms', 'elsewhere', { host: 'leaver', opponent: '' });
  app.db.putDocument('duelEngine', 'leaver', { kept: true });
  app.db.putDocument('users', 'leaver-x', { username: 'leaver-x', email: 'lx@example.test', decks: ['Deck'] });
  app.db.putDocument('decks', 'leaver-x-Deck', { mainDeck: ['neighbour'] });
  // Phones following the friend and the room are told.
  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${stay}`);
  const told = [];
  ws.on('message', (m) => told.push(JSON.parse(String(m))));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'subscribe', path: 'users/stayer' }));
  ws.send(JSON.stringify({ type: 'subscribe', path: 'rooms/leaver' }));
  const until = async (what) => { for (let i = 0; i < 200 && !what(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(what(), JSON.stringify(told).slice(0, 600)); };
  await until(() => told.filter((m) => m.type === 'snapshot').length >= 2);
  told.length = 0;

  assert.equal((await call('DELETE', '/db/users/leaver', go)).status, 200);
  await until(() => told.some((m) => m.path === 'users/stayer' && m.data && m.data.friends.length === 0) && told.some((m) => m.path === 'rooms/leaver' && !m.exists));
  ws.close();
  assert.equal(app.db.getDocument('rooms', 'elsewhere'), null);
  assert.equal(app.db.getDocument('duelEngine', 'leaver'), null);
  assert.deepEqual(app.db.getDocument('decks', 'leaver-x-Deck'), { mainDeck: ['neighbour'] }, "an older name that starts with theirs keeps its decks");
  app.db.deleteDocument('decks', 'leaver-x-Deck'); app.db.deleteDocument('users', 'leaver-x');
  assert.deepEqual(app.db.getDocument('users', 'stayer').friends, []);
  assert.deepEqual(app.db.getDocument('users', 'thirdone').friendRequests, []);
  assert.equal(app.db.getDocument('decks', 'leaver-Old'), null);
  assert.equal(app.db.getDocument('rooms', 'leaver'), null);
  assert.deepEqual(app.db.listDocuments('deckGifts'), []);
  assert.deepEqual(app.db.getDocument('decks', 'stayer-Secret'), { mainDeck: ['stayer tech'] }, "nobody else's decks go");
  assert.ok(third);

  // The name is kept for the player who left: their duels are still in other players' history under it.
  const next = await signup('next@example.test');
  assert.deepEqual((await call('GET', '/db/users/leaver')).body, { id: 'leaver', exists: true });
  assert.equal((await put(next, 'users/leaver', { username: 'leaver', email: 'next@example.test' })).status, 403);
  assert.equal((await put(next, 'users/LEAVER', { username: 'LEAVER', email: 'next@example.test' })).status, 403);
  assert.equal((await call('PATCH', '/auth/profile', next, { displayName: 'leaver' })).status, 409);
  assert.equal((await call('PATCH', '/auth/profile', go, { displayName: 'leaver' })).status, 200, 'their own old name');
  assert.equal(app.db.getDocument('users', 'leaver'), null);
  // They may come back to it themselves, with nothing they didn't earn again.
  assert.equal((await put(go, 'users/leaver', profile('leaver', { friends: ['stayer'], friendRequests: ['stayer'], badge: 'champion' }))).status, 403, 'a badge is earned');
  assert.equal((await put(go, 'users/leaver', profile('leaver', { friends: ['stayer'], friendRequests: ['stayer'] }))).status, 200);
  const lists = () => { const p = app.db.getDocument('users', 'leaver'); return [p.friends, p.friendRequests]; };
  assert.deepEqual(lists(), [[], []]);
  assert.equal((await patch(go, 'users/leaver', { friends: add('stayer') })).status, 200);
  assert.deepEqual(lists(), [[], []]);
  assert.equal((await patch(go, 'users/stayer', { friends: add('leaver') })).status, 403);
  assert.equal((await call('GET', '/friends/stayer/decks?username=leaver', go)).status, 403);
  assert.equal((await call('GET', '/db/decks/leaver-Old', go)).body.exists, false);
});

test("lists from before prove nothing: not theirs naming you, and not yours naming them", async () => {
  // "ghosted" lists "revenant", who is new.
  await player('ghosted');
  app.db.putDocument('users', 'ghosted', { ...app.db.getDocument('users', 'ghosted'), friends: ['revenant'], decks: ['Secret'] });
  const rev = await player('revenant');
  assert.equal((await patch(rev, 'users/revenant', { friends: add('ghosted') })).status, 200);
  assert.deepEqual(app.db.getDocument('users', 'revenant').friends, []);
  assert.equal((await call('GET', '/friends/ghosted/decks?username=revenant', rev)).status, 403);

  // "planter" wrote "target" into their own friends back when anyone could.
  const planter = await player('planter');
  await player('target');
  app.db.putDocument('users', 'planter', { ...app.db.getDocument('users', 'planter'), friends: ['target'] });
  assert.equal((await patch(planter, 'users/target', { friends: add('planter') })).status, 403);
  assert.equal((await call('GET', '/friends/target/decks?username=planter', planter)).status, 403);
});

test("a friend you took off your list can't put themselves back", async () => {
  const a = await player('clingy');
  const b = await player('mover');
  assert.equal((await patch(a, 'users/mover', { friendRequests: add('clingy') })).status, 200);
  assert.equal((await patch(b, 'users/mover', { friends: add('clingy') })).status, 200);
  assert.equal((await patch(b, 'users/clingy', { friends: add('mover') })).status, 200);
  // Said again, as when the answer got lost: fine, nothing changes.
  assert.equal((await patch(b, 'users/mover', { friendRequests: { __op: 'arrayRemove', values: ['clingy'] } })).status, 200);
  assert.equal((await patch(b, 'users/clingy', { friends: add('mover') })).status, 200);
  assert.deepEqual(app.db.getDocument('users', 'clingy').friends, ['mover']);
  // mover has had enough.
  assert.equal((await patch(b, 'users/mover', { friends: { __op: 'arrayRemove', values: ['clingy'] } })).status, 200);
  assert.equal((await patch(a, 'users/mover', { friends: add('clingy') })).status, 403);
  assert.deepEqual(app.db.getDocument('users', 'mover').friends, []);
});

test("a profile's email is the account's, letter for letter", async () => {
  const token = await player('capsy');
  assert.equal((await call('GET', '/stats?username=capsy', token)).status, 200);
  assert.equal((await put(token, 'users/capsy', profile('capsy', { email: 'CAPSY@Example.Test' }))).status, 200);
  assert.equal(app.db.getDocument('users', 'capsy').email, 'capsy@example.test');
  assert.equal((await call('GET', '/stats?username=capsy', token)).status, 200);
  assert.equal((await put(token, 'users/capsy', profile('capsy', { email: 'someone@else.test' }))).status, 403);
});

test("a player can't leave in the middle of a duel", async () => {
  const host = await player('midhost');
  const guest = await player('midguest');
  assert.equal((await put(host, 'rooms/midhost', { opponent: '' })).status, 200);
  assert.equal((await patch(guest, 'rooms/midhost', { opponent: 'midguest' })).status, 200);
  assert.equal((await call('DELETE', '/db/users/midguest', guest)).status, 403);
  assert.equal((await call('DELETE', '/db/users/midhost', host)).status, 403);
  assert.ok(app.db.getDocument('users', 'midguest') && app.db.getDocument('rooms', 'midhost'));
  // Nor from a second room of theirs that was opened without saying whose it is.
  const solo = await player('sidehost');
  assert.equal((await put(solo, 'rooms/sidehost~2', { opponent: '' })).status, 200);
  app.db.putDocument('rooms', 'sidehost~2', { opponent: 'midguest' });
  assert.equal((await call('DELETE', '/db/users/sidehost', solo)).status, 403);
  assert.ok(app.db.getDocument('users', 'sidehost') && app.db.getDocument('rooms', 'sidehost~2') && app.db.getDocument('formerPlayers', 'sidehost') === null);
});

test("friend lists that aren't lists of names are never saved", async () => {
  const me = await player('shapely');
  app.db.putDocument('users', 'v', { username: 'v', email: 'v@example.test', friends: [], friendRequests: [], decks: ['D'] });
  for (const bad of ['v', { 0: 'v', length: 1 }, [['v']], 7, null]) {
    await patch(me, 'users/shapely', { friendRequests: bad });
    await patch(me, 'users/shapely', { friends: bad });
    const p = app.db.getDocument('users', 'shapely');
    assert.deepEqual([p.friends, p.friendRequests], [[], []], JSON.stringify(bad));
    assert.equal((await patch(me, 'users/v', { friends: add('shapely') })).status, 403, JSON.stringify(bad));
  }
  // Stored that way from before: still not a request from anyone.
  for (const bad of ['vvv', { 0: 'v', length: 1 }, 7]) {
    app.db.putDocument('users', 'shapely', { ...app.db.getDocument('users', 'shapely'), friendRequests: bad, friends: bad });
    assert.equal((await patch(me, 'users/v', { friends: add('shapely') })).status, 403, JSON.stringify(bad));
  }
  app.db.putDocument('users', 'shapely', { ...app.db.getDocument('users', 'shapely'), friendRequests: [], friends: [] });
  app.db.putDocument('users', 'v', { ...app.db.getDocument('users', 'v'), friends: 'shapely and others' });
  assert.equal((await patch(me, 'users/v', { friends: add('shapely') })).status, 403, "a string in theirs isn't a list naming you");
  app.db.putDocument('users', 'v', { ...app.db.getDocument('users', 'v'), friends: [] });
  await patch(me, 'users/shapely', { 'friends.0': 'v', 'friendRequests.0': 'v' });
  assert.equal((await patch(me, 'users/v', { friends: add('shapely') })).status, 403);
  assert.equal((await call('GET', '/friends/v/decks?username=shapely', me)).status, 403);
});

test('ownFriendLists: what each list may gain', () => {
  const before = { friends: ['old'], friendRequests: ['asked'] };
  const out = ownFriendLists('me', before, { friends: ['old', 'asked', 'listsMe', 'stranger', 'me'], friendRequests: ['asked', 'stranger'], other: 1 });
  assert.deepEqual(out, { friends: ['old', 'asked'], friendRequests: ['asked'], other: 1 });
  // Lists may always shrink, and fields that aren't sent aren't added.
  assert.deepEqual(ownFriendLists('me', before, { friends: [], other: 2 }), { friends: [], other: 2 });
  // Not a list of names: nothing of it is kept.
  assert.deepEqual(ownFriendLists('me', before, { friends: 'old', friendRequests: { 0: 'asked' } }), { friends: [], friendRequests: [] });
  assert.deepEqual(ownFriendLists('me', before, { friends: ['old', 3, null, ['asked']] }), { friends: ['old'] });
  // A new profile has neither, whatever it says.
  assert.deepEqual(ownFriendLists('me', null, { friends: ['x'], friendRequests: ['x'] }), { friends: [], friendRequests: [] });
  assert.equal(ownFriendLists('me', before, null), null);
});

test('an email is plain characters, so a look-alike is not a second account for the same player', async () => {
  const keeper = await player('kelvin');
  assert.equal((await put(keeper, 'decks/kelvin-Main', { mainDeck: ['secret tech'] })).status, 200);
  // A Kelvin sign for "k", and a capital with an accent: both lower-case to the victim's address in JavaScript.
  for (const email of ['\u212Aelvin@example.test', 'kelv\u0130n@example.test', '\u00C9mile@example.test', 'kelvin@ex\u00E4mple.test', 'kel vin@example.test']) {
    const made = await call('POST', '/auth/signup', null, { email, password: 'secret123' });
    assert.equal(made.status, 400, email);
    assert.equal(made.body.token, undefined);
  }
  // Nor by changing an account's email to one afterwards.
  const other = await signup('plain@example.test');
  const changed = await call('POST', '/auth/email', other, { currentPassword: 'secret123', newEmail: '\u212Aelvin@example.test' });
  assert.ok(changed.status >= 400, String(changed.status));
  assert.equal((await call('GET', '/db/decks/kelvin-Main', other)).status, 403);
  // Ordinary addresses still work, capitals and all.
  assert.equal((await call('POST', '/auth/signup', null, { email: 'Some.One+tag@Example.test', password: 'secret123' })).status, 201);
});

test('the name check at sign-up says what the server will say', async () => {
  app.db.putDocument('users', 'elder-one', { username: 'elder-one', email: 'elder@example.test' });
  assert.deepEqual((await call('GET', '/db/users/elder')).body, { id: 'elder', exists: true });
  assert.deepEqual((await call('GET', '/db/users/ELDER')).body, { id: 'ELDER', exists: true });
  assert.deepEqual((await call('GET', '/db/users/elderly')).body, { id: 'elderly', exists: false });
  // Also a name no profile could have, for app versions that make the account before the profile.
  for (const bad of ['Al', '1abc', 'ann-Blue', 'a'.repeat(17)]) assert.equal((await call('GET', `/db/users/${bad}`)).body.exists, true, bad);
  assert.equal(nameShadows([{ id: 'a-b' }], 'A'), true);
  assert.equal(nameShadows([{ id: 'ab' }, { id: 'a_b' }], 'a'), false);
});

test("an older app sets the account's name first: a name no profile could have is refused there", async () => {
  const token = await signup('olderapp@example.test');
  const rename = (displayName) => call('PATCH', '/auth/profile', token, { displayName });
  for (const bad of ['Al', 'has space', 'ann-Blue', '1abc', 7, 'a'.repeat(17)]) assert.equal((await rename(bad)).status, 400, String(bad));
  assert.equal((await rename('kelvin')).status, 409, "someone else's");
  assert.equal((await rename('KELVIN')).status, 409, "someone else's, in capitals");
  app.db.putDocument('users', 'shown_as', { username: 'shown_as', email: 'shown@example.test', shownName: 'Nickname' });
  assert.equal((await rename('nickname')).status, 409, 'the name someone is shown by');
  assert.equal((await rename('elder')).status, 409, 'the start of an older name');
  assert.equal((await call('GET', '/auth/me', token)).body.user.displayName, null, 'still to choose: the app asks again');
  // One that fits, then the profile: the order those versions use.
  assert.equal((await rename('OlderApp')).status, 200);
  assert.equal((await put(token, 'users/OlderApp', { username: 'OlderApp', email: 'olderapp@example.test' }, true)).status, 200);
  // Saving a profile sets it again each time, also for a name from before the rules; a picture alone is fine.
  assert.equal((await rename('OlderApp')).status, 200);
  assert.equal((await call('PATCH', '/auth/profile', token, { photoURL: 'pic' })).status, 200);
  const old = await signup('hyphen@example.test');
  app.db.putDocument('users', 'hy-phen', { username: 'hy-phen', email: 'hyphen@example.test' });
  assert.equal((await call('PATCH', '/auth/profile', old, { displayName: 'hy-phen' })).status, 200);
  // Also when the profile has the email in other capitals than the account.
  const mixed = await signup('Mixed@Example.test');
  app.db.putDocument('users', 'mi-xed', { username: 'mi-xed', email: 'mixed@example.test' });
  assert.equal((await call('PATCH', '/auth/profile', mixed, { displayName: 'mi-xed' })).status, 200);
  assert.equal((await put(old, 'decks/hy-phen-Deck', { mainDeck: ['x'] })).status, 200);
  assert.deepEqual(await get(old, 'decks/hy-phen-Deck'), { mainDeck: ['x'] });
  assert.deepEqual((await call('GET', '/db/decks', old)).body.docs.map((d) => d.id), ['hy-phen-Deck']);
});

test('a deck is read by its owner only: one at a time, in a list, and live', async () => {
  const owner = await player('keeper');
  const other = await player('peeker');
  assert.equal((await put(owner, 'decks/keeper-Main', { mainDeck: ['secret tech'] })).status, 200);
  assert.equal((await put(other, 'decks/peeker-Main', { mainDeck: ['mine'] })).status, 200);

  assert.deepEqual(await get(owner, 'decks/keeper-Main'), { mainDeck: ['secret tech'] });
  const peek = await call('GET', '/db/decks/keeper-Main', other);
  assert.equal(peek.status, 403);
  assert.ok(!JSON.stringify(peek.body).includes('secret tech'));
  // One that isn't there says no more than one that is.
  assert.equal((await call('GET', '/db/decks/keeper-Nope', other)).status, 403);
  assert.equal((await call('GET', '/db/decks/keeper-Nope', owner)).body.exists, false);
  assert.equal((await call('GET', '/db/decks/keeper-Main')).status, 401);

  const listed = (await call('GET', '/db/decks', other)).body.docs;
  assert.deepEqual(listed.map((d) => d.id), ['peeker-Main']);
  const filtered = (await call('GET', `/db/decks?filters=${encodeURIComponent(JSON.stringify([{ field: 'mainDeck', op: 'array-contains', value: 'secret tech' }]))}`, other)).body.docs;
  assert.deepEqual(filtered, []);

  // Live: the owner is sent it, anyone else is told no and never sent it, also when it changes.
  const follow = async (token, path) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${token}`);
    const got = [];
    ws.on('message', (m) => got.push(JSON.parse(String(m))));
    await new Promise((r) => ws.on('open', r));
    ws.send(JSON.stringify({ type: 'subscribe', path }));
    return { ws, got };
  };
  const mine = await follow(owner, 'decks/keeper-Main');
  const theirs = await follow(other, 'decks/keeper-Main');
  const until = async (what) => { for (let i = 0; i < 200 && !what(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(what(), 'waited 2 seconds'); };
  await until(() => mine.got.length >= 1 && theirs.got.some((m) => m.type === 'error'));
  assert.equal((await patch(owner, 'decks/keeper-Main', { mainDeck: ['secret tech', 'more'] })).status, 200);
  await until(() => mine.got.some((m) => JSON.stringify(m).includes('more')));
  await new Promise((r) => setTimeout(r, 100));
  mine.ws.close(); theirs.ws.close();
  assert.ok(mine.got.some((m) => JSON.stringify(m).includes('more')));
  assert.ok(theirs.got.some((m) => m.type === 'error'), JSON.stringify(theirs.got));
  assert.ok(theirs.got.every((m) => !JSON.stringify(m).includes('secret tech')));

  assert.equal(canReadDeck({ email: 'a@x' }, [{ id: 'ann', data: { email: 'A@x' } }], 'ann-Deck'), true);
  assert.equal(canReadDeck({ email: 'b@x' }, [{ id: 'ann', data: { email: 'a@x' } }], 'ann-Deck'), false);
  assert.equal(canReadDeck({ email: 'a@x' }, [{ id: 'ann', data: { email: 'a@x' } }], 'ghost-Deck'), false);
  assert.equal(canReadDeck(null, [{ id: 'ann', data: { email: 'a@x' } }], 'ann-Deck'), false);
});

test("friends still see and copy each other's decks", async () => {
  const yugi = await player('sharer');
  const joey = await player('copier');
  const deck = { mainDeck: [{ id: 1, name: 'Dark Magician', type: 'Normal Monster', quantity: 3 }], extraDeck: [] };
  assert.equal((await put(yugi, 'decks/sharer-Magicians', deck)).status, 200);
  await patch(yugi, 'users/sharer', { decks: add('Magicians') });
  assert.equal((await call('GET', '/friends/sharer/decks?username=copier', joey)).status, 403, 'not friends yet');
  assert.equal((await patch(joey, 'users/sharer', { friendRequests: add('copier') })).status, 200);
  assert.equal((await patch(yugi, 'users/sharer', { friends: add('copier') })).status, 200);
  assert.equal((await patch(yugi, 'users/copier', { friends: add('sharer') })).status, 200);

  const seen = await call('GET', '/friends/sharer/decks?username=copier', joey);
  assert.equal(seen.status, 200);
  assert.ok(JSON.stringify(seen.body).includes('Magicians'));
  const copied = await call('POST', '/friends/sharer/decks/Magicians/copy', joey, { username: 'copier' });
  assert.equal(copied.status, 201, JSON.stringify(copied.body));
  const mine = (await get(joey, 'users/copier')).decks;
  assert.equal(mine.length, 1);
  assert.deepEqual((await get(joey, `decks/copier-${mine[0]}`)).mainDeck, deck.mainDeck);
  // Still not through the open door.
  assert.equal((await call('GET', '/db/decks/sharer-Magicians', joey)).status, 403);
});

test("a file that's there can't be replaced by someone else", async () => {
  const first = await signup('first@example.test');
  const second = await signup('second@example.test');
  const mine = Buffer.concat([PNG, Buffer.from('mine')]);
  const up = await upload(first, 'pic-1234.png', mine);
  assert.equal(up.status, 201);
  const read = async (url = up.body.url) => Buffer.from(await (await fetch(url)).arrayBuffer());
  const post = async (token, name, bytes) => (await fetch(`${base}/files/${name}`, { method: 'POST', headers: { 'Content-Type': 'image/png', Authorization: `Bearer ${token}` }, body: bytes })).status;
  // Someone else: answered as done (the app sends a card's picture without asking first), unchanged.
  const theirs = Buffer.concat([PNG, Buffer.from('theirs')]);
  assert.equal((await upload(second, 'pic-1234.png', theirs)).status, 201);
  assert.equal(await post(second, 'pic-1234.png', theirs), 201);
  assert.deepEqual(await read(), mine);
  // The one who sent it may send it again.
  const again = Buffer.concat([PNG, Buffer.from('mine, again')]);
  assert.equal(await post(first, 'pic-1234.png', again), 201);
  assert.deepEqual(await read(), again);
  // It goes with the account: still theirs after they change their email, and not whoever has the old address next.
  assert.equal((await call('POST', '/auth/email', first, { currentPassword: 'secret123', newEmail: 'first-moved@example.test' })).status, 200);
  const heir = await signup('first@example.test');
  assert.equal(await post(heir, 'pic-1234.png', theirs), 201);
  assert.deepEqual(await read(), again);
  const third = Buffer.concat([PNG, Buffer.from('mine, a third time')]);
  assert.equal(await post(first, 'pic-1234.png', third), 201);
  assert.deepEqual(await read(), third);

  // The note kept beside a file isn't a file to send: not after the file, and not before it either.
  assert.equal((await upload(second, 'pic-1234.png.meta.json', Buffer.from('{"contentType":"text/html"}'))).status, 201);
  assert.equal((await upload(second, 'later.png.meta.json', Buffer.from('{"contentType":"text/html","by":"x"}'))).status, 201);
  const later = await upload(first, 'later.png', mine);
  await upload(second, 'later.png.meta.json', Buffer.from('{"contentType":"text/html","by":"x"}'));
  await upload(second, 'later.png', theirs);
  for (const url of [up.body.url, later.body.url]) assert.equal((await fetch(url)).headers.get('content-type'), 'image/png');
  assert.deepEqual(await read(later.body.url), mine);
  assert.equal((await fetch(`${base}/files/pic-1234.png.meta.json`)).status, 404);
  // It says who sent the file without holding their email.
  const note = fs.readFileSync(path.join(uploads, 'pic-1234.png.meta.json'), 'utf8');
  assert.ok(/^[0-9a-f]{32}$/.test(JSON.parse(note).by) && !note.includes('@') && !note.includes('first'), note);
  assert.deepEqual(fs.readdirSync(uploads).filter((f) => f.endsWith('.part')), []);

  // A file nobody is noted as sending (from before, or a card picture copied in) is nobody's to replace.
  fs.writeFileSync(path.join(uploads, 'older.png'), mine);
  fs.writeFileSync(path.join(uploads, 'older.png.meta.json'), JSON.stringify({ contentType: 'image/png' }));
  assert.equal((await upload(first, 'older.png', theirs)).status, 201);
  assert.deepEqual(await read(`${base}/files/older.png`), mine);
  // One noted as something that isn't a picture, from before uploads were checked, is only a download now.
  fs.writeFileSync(path.join(uploads, 'olderpage.png'), Buffer.from('<script>alert(1)</script>'));
  fs.writeFileSync(path.join(uploads, 'olderpage.png.meta.json'), JSON.stringify({ contentType: 'text/html' }));
  const served = await fetch(`${base}/files/olderpage.png`);
  assert.equal(served.headers.get('content-type'), 'application/octet-stream');
  assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
  await served.arrayBuffer();
  assert.equal((await upload(null, 'new.png', mine)).status, 401);
});

test("a file is what its bytes say, not what its sender calls it", async () => {
  const token = await signup('types@example.test');
  const page = await upload(token, 'page.html', Buffer.from('<script>alert(1)</script>'), 'text/html');
  assert.equal(page.status, 201);
  assert.equal((await fetch(page.body.url)).headers.get('content-type'), 'application/octet-stream');
  const fake = await upload(token, 'fake.png', Buffer.from('<svg onload=alert(1)>'), 'image/svg+xml');
  assert.equal((await fetch(fake.body.url)).headers.get('content-type'), 'application/octet-stream');
  const real = await upload(token, 'real.bin', Buffer.concat([PNG, Buffer.from('x')]), 'text/html');
  assert.equal((await fetch(real.body.url)).headers.get('content-type'), 'image/png');

  // Each kind of picture comes back as what it is (iPhone photos are HEIC).
  for (const [bytes, type] of [[Buffer.from('GIF89a..'), 'image/gif'], [Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]), 'image/webp'], [Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic')]), 'image/heic'], [Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg']]) {
    const sent = await upload(token, `kind-${type.split('/')[1]}`, bytes, 'text/plain');
    const back = await fetch(sent.body.url);
    assert.equal(back.headers.get('content-type'), type);
    await back.arrayBuffer();
  }
  // A damaged note beside a file: the file is still served, as a download, and still isn't anyone's to replace.
  fs.writeFileSync(path.join(uploads, 'torn.png'), Buffer.from('kept'));
  fs.writeFileSync(path.join(uploads, 'torn.png.meta.json'), '{not json');
  assert.equal((await upload(token, 'torn.png', Buffer.from('replaced'))).status, 201);
  const torn = await fetch(`${base}/files/torn.png`);
  assert.equal(torn.status, 200);
  assert.equal(Buffer.from(await torn.arrayBuffer()).toString(), 'kept');

  assert.equal(pictureType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(pictureType(Buffer.from('GIF89a')), 'image/gif');
  assert.equal(pictureType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])), 'image/webp');
  assert.equal(pictureType(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic')])), 'image/heic');
  assert.equal(pictureType(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypisom')])), null);
  assert.equal(pictureType(Buffer.from('RIFFxxxxWAVE')), null);
  assert.equal(pictureType(Buffer.from([0x89, 0x50])), null);
  assert.equal(pictureType(Buffer.alloc(0)), null);
});

test("a card picture copied in is what its bytes say too", async () => {
  let reply;
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, fetchImpl: async () => reply() });
  const { port } = await local.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;
  try {
    const { token } = await (await fetch(`${url}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'copies@example.test', password: 'secret123' }) })).json();
    const mirror = (name) => fetch(`${url}/files/${name}/mirror`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ url: 'https://images.ygoprodeck.com/images/cards/1.jpg' }) });
    // Called a picture, but a page: refused, nothing saved.
    reply = () => new Response('<svg onload=alert(1)>', { status: 200, headers: { 'content-type': 'image/svg+xml' } });
    assert.equal((await mirror('page.jpg')).status, 502);
    assert.equal((await fetch(`${url}/files/page.jpg`)).status, 404);
    // A picture, whatever it was called on the way.
    reply = () => new Response(Buffer.concat([PNG, Buffer.from('x')]), { status: 200, headers: { 'content-type': 'text/html' } });
    assert.equal((await mirror('real.jpg')).status, 201);
    const back = await fetch(`${url}/files/real.jpg`);
    assert.equal(back.headers.get('content-type'), 'image/png');
    await back.arrayBuffer();
  } finally {
    local.server.closeAllConnections();
    await local.close();
  }
});

test('the practice bot keeps its older name: the one name let past the rules', async () => {
  const bot = { email: 'kaiba-bot@bot.local' };
  const make = (id, botName, profiles = []) => checkWrite({ me: bot, profiles, collection: 'users', id, method: 'PUT', body: { data: {} }, previous: null, next: { username: id, email: bot.email }, botName });
  assert.equal(make('kaiba-bot', 'kaiba-bot'), null);
  assert.throws(() => make('kaiba-bot', 'other-bot'), /can't be used/);
  assert.throws(() => make('kaiba-bot', null), /can't be used/);
  assert.throws(() => make('kaiba', 'kaiba', [{ id: 'kaiba-old', data: { email: 'x@y.z' } }]), /taken/, 'still not the start of an older name');

  // Over HTTP, as the bot signs in the first time: the account's name, then the profile.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-holes-bot-'));
  fs.writeFileSync(path.join(dir, 'bot-account.json'), JSON.stringify({ username: 'kaiba-bot', email: bot.email, password: 'x' }));
  const local = createServer({ dataDir: dir, log: { error() {}, log() {} }, startBot: () => ({ exitCode: null, killed: false, kill() {}, on() {} }) });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, p, token, body) => (await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })).status;
  try {
    const invite = (await import('../src/invites.js')).createInvites(local.db);
    const join = async (email) => (await (await fetch(`http://127.0.0.1:${port}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'secret123', inviteCode: invite.create('test') }) })).json()).token;
    const token = await join(bot.email);
    assert.equal(await go('PATCH', '/auth/profile', token, { displayName: 'kaiba-bot' }), 200);
    assert.equal(await go('PUT', '/db/users/kaiba-bot', token, { data: { username: 'kaiba-bot', email: bot.email } }), 200);
    const other = await join('someone@example.test');
    assert.equal(await go('PATCH', '/auth/profile', other, { displayName: 'other-bot' }), 400);
    assert.equal(await go('PUT', '/db/users/other-bot', other, { data: { username: 'other-bot', email: 'someone@example.test' } }), 403);
  } finally {
    local.server.closeAllConnections();
    await local.close();
  }
});
