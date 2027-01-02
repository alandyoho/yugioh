import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';

let app;
let base;

before(async () => {
  app = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
});
after(() => app.close());

async function call(method, path, { token, body, raw, contentType } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (contentType) headers['Content-Type'] = contentType;
  const res = await fetch(base + path, { method, headers, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
}

let counter = 0;
async function newUser() {
  counter += 1;
  const email = `duelist${counter}@example.test`;
  const { status, body } = await call('POST', '/auth/signup', { body: { email, password: 'secret123' } });
  assert.equal(status, 201);
  return { email, token: body.token, uid: body.user.uid };
}

// A signed-up player with their own profile, users/<username>.
async function newPlayer(username) {
  const player = await newUser();
  const made = await call('PUT', `/db/users/${username}`, { token: player.token, body: { data: { username, email: player.email } } });
  assert.equal(made.status, 200);
  return { ...player, username };
}

test('sign up, log in, profile and log out', async () => {
  const { email, token } = await newUser();
  assert.equal((await call('POST', '/auth/signup', { body: { email, password: 'secret123' } })).body.error.code, 'auth/email-already-in-use');
  assert.equal((await call('POST', '/auth/signup', { body: { email: 'x@example.test', password: '123' } })).body.error.code, 'auth/weak-password');
  assert.equal((await call('POST', '/auth/signup', { body: { email: 'nope', password: 'secret123' } })).body.error.code, 'auth/invalid-email');

  const bad = await call('POST', '/auth/login', { body: { email, password: 'wrong-password' } });
  assert.equal(bad.status, 401);
  assert.equal(bad.body.error.code, 'auth/invalid-credential');

  const login = await call('POST', '/auth/login', { body: { email: email.toUpperCase(), password: 'secret123' } });
  assert.equal(login.status, 200);

  const profile = await call('PATCH', '/auth/profile', { token, body: { displayName: 'Yugi', photoURL: 'http://x/y.png' } });
  assert.equal(profile.body.user.displayName, 'Yugi');
  assert.equal((await call('GET', '/auth/me', { token: login.body.token })).body.user.photoURL, 'http://x/y.png');

  await call('POST', '/auth/logout', { token });
  assert.equal((await call('GET', '/auth/me', { token })).status, 401);
});

test('changing the password needs the old one and signs out other devices', async () => {
  const { email, token } = await newUser();
  const other = (await call('POST', '/auth/login', { body: { email, password: 'secret123' } })).body.token;
  assert.equal((await call('POST', '/auth/password', { token, body: { currentPassword: 'nope', newPassword: 'another1' } })).status, 401);
  assert.equal((await call('POST', '/auth/password', { token, body: { currentPassword: 'secret123', newPassword: 'another1' } })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token })).status, 200);
  assert.equal((await call('GET', '/auth/me', { token: other })).status, 401);
  assert.equal((await call('POST', '/auth/login', { body: { email, password: 'another1' } })).status, 200);
});

test('signed-out clients can only check whether a username exists', async () => {
  const { token } = await newPlayer('kaiba');
  assert.deepEqual((await call('GET', '/db/users/kaiba')).body, { id: 'kaiba', exists: true });
  assert.deepEqual((await call('GET', '/db/users/nobody')).body, { id: 'nobody', exists: false });
  assert.equal((await call('GET', '/db/decks/kaiba-deck')).status, 401);
  assert.equal((await call('PUT', '/db/users/kaiba', { body: { data: {} } })).status, 401);
  assert.equal((await call('GET', '/db/users')).status, 401);
  assert.equal((await call('GET', '/db/secrets/x', { token })).status, 404);
});

test('set, merge, update with dotted paths and array operations, delete', async () => {
  const { token } = await newPlayer('yugi');
  const put = (data, merge) => call('PUT', '/db/rooms/yugi', { token, body: { data, merge } });
  const patch = (fields) => call('PATCH', '/db/rooms/yugi', { token, body: { fields } });

  await put({ host: 'yugi', opponent: '', hostBoard: { hand: [1, 2], graveyard: [] }, friends: ['a'] });
  await put({ hostBoard: { banished: [] }, friends: { __op: 'arrayUnion', values: ['b', 'a'] } }, true);
  let doc = (await call('GET', '/db/rooms/yugi', { token })).body.data;
  assert.deepEqual(doc.hostBoard, { hand: [1, 2], graveyard: [], banished: [] });
  assert.deepEqual(doc.friends, ['a', 'b']);

  await patch({ 'hostBoard.hand': [3], 'guestBoard.requestingAccessToHand': { popupVisible: true, approved: false }, invited: 'joey' });
  await patch({ friends: { __op: 'arrayRemove', values: ['a'] } });
  doc = (await call('GET', '/db/rooms/yugi', { token })).body.data;
  assert.deepEqual(doc.hostBoard.hand, [3]);
  assert.deepEqual(doc.hostBoard.graveyard, []);
  assert.equal(doc.guestBoard.requestingAccessToHand.popupVisible, true);
  assert.equal(doc.invited, 'joey');
  assert.deepEqual(doc.friends, ['b']);

  // arrayUnion/arrayRemove compare objects by content, regardless of key order
  await patch({ deck: { __op: 'arrayUnion', values: [{ id: 1, q: 1 }] } });
  await patch({ deck: { __op: 'arrayUnion', values: [{ q: 1, id: 1 }, { id: 2, q: 1 }] } });
  await patch({ deck: { __op: 'arrayRemove', values: [{ q: 1, id: 1 }] } });
  assert.deepEqual((await call('GET', '/db/rooms/yugi', { token })).body.data.deck, [{ id: 2, q: 1 }]);

  assert.equal((await call('PATCH', '/db/rooms/missing', { token, body: { fields: { a: 1 } } })).status, 404);
  assert.equal((await call('PATCH', '/db/rooms/yugi', { token, body: { fields: { '__proto__.polluted': 1 } } })).status, 400);

  await call('DELETE', '/db/rooms/yugi', { token });
  assert.equal((await call('GET', '/db/rooms/yugi', { token })).body.exists, false);
});

test('passwords are never stored in user documents', async () => {
  const { token, email } = await newUser();
  await call('PUT', '/db/users/joey', { token, body: { data: { username: 'joey', email, password: 'hunter2' } } });
  await call('PATCH', '/db/users/joey', { token, body: { fields: { password: 'hunter3', name: 'Joey' } } });
  const doc = (await call('GET', '/db/users/joey', { token })).body.data;
  assert.deepEqual(doc, { username: 'joey', email, name: 'Joey' });
});

test('collection queries', async () => {
  const { token } = await newUser();
  for (const name of ['mai', 'marik', 'bakura']) await newPlayer(name);
  const filters = encodeURIComponent(JSON.stringify([{ field: 'username', op: '>=', value: 'mar' }]));
  const names = (await call('GET', `/db/users?filters=${filters}`, { token })).body.docs.map(d => d.data.username);
  assert.ok(names.includes('marik'));
  assert.ok(!names.includes('mai') && !names.includes('bakura'));
  const limited = await call('GET', `/db/users?filters=${filters}&limit=1`, { token });
  assert.equal(limited.body.docs.length, 1);
});

test('file upload and download', async () => {
  const { token } = await newUser();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  assert.equal((await call('PUT', '/files/avatar.png', { raw: png, contentType: 'image/png' })).status, 401);
  const up = await call('PUT', '/files/avatar.png', { token, raw: png, contentType: 'image/png' });
  assert.equal(up.status, 201);
  assert.match(up.body.url, /\/files\/avatar\.png$/);
  const down = await fetch(up.body.url);
  assert.equal(down.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await down.arrayBuffer()), png);
  assert.equal((await call('PUT', '/files/..%2Fescape', { token, raw: png })).status, 400);
});

test('live updates over WebSocket', async () => {
  const { token } = await newPlayer('wsjoey');
  await call('PUT', '/db/rooms/wsjoey', { token, body: { data: { opponent: '' } } });

  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${token}`);
  const snapshots = [];
  let wake;
  ws.on('message', (m) => {
    snapshots.push(JSON.parse(m.toString()));
    if (wake) wake();
  });
  const waitFor = (n) => new Promise((resolve) => {
    wake = () => snapshots.length >= n && resolve();
    wake();
  });
  await new Promise((resolve) => ws.on('open', resolve));
  ws.send(JSON.stringify({ type: 'subscribe', path: 'rooms/wsjoey' }));
  await waitFor(1);
  assert.deepEqual(snapshots[0], { type: 'snapshot', path: 'rooms/wsjoey', exists: true, data: { opponent: '', rev: 1, v: 1 } });

  await call('PATCH', '/db/rooms/wsjoey', { token, body: { fields: { invited: 'yugi' } } });
  await waitFor(2);
  assert.equal(snapshots[1].data.invited, 'yugi');

  await call('DELETE', '/db/rooms/wsjoey', { token });
  await waitFor(3);
  assert.equal(snapshots[2].exists, false);
  ws.close();

  const rejected = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=bad`);
  await new Promise((resolve) => rejected.on('error', resolve));
});

test('card image mirror only copies from YGOPRODeck', async () => {
  const requested = [];
  const fakeFetch = async (url) => {
    requested.push(String(url));
    return new Response(Buffer.from([0xff, 0xd8, 0xff]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, fetchImpl: fakeFetch });
  const { port } = await local.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;
  try {
    const signup = await (await fetch(`${url}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'mirror@example.test', password: 'secret123' }) })).json();
    const mirror = (source) => fetch(`${url}/files/46986414.jpg/mirror`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signup.token}` },
      body: JSON.stringify({ url: source }),
    });
    const ok = await mirror('https://images.ygoprodeck.com/images/cards/46986414.jpg');
    assert.equal(ok.status, 201);
    const { url: copy } = await ok.json();
    const image = await fetch(copy);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.equal((await mirror('https://images.ygoprodeck.com/images/cards/46986414.jpg')).status, 201);
    assert.equal(requested.length, 1, 'already-copied images are not downloaded again');

    assert.equal((await mirror('http://169.254.169.254/latest/meta-data')).status, 400);
    assert.equal((await mirror('https://evil.example/x.jpg')).status, 400);
    assert.equal((await mirror('http://images.ygoprodeck.com/images/cards/1.jpg')).status, 400);
    assert.equal(requested.length, 1);
  } finally {
    await local.close();
  }
});

test('password reset command signs the player out and sets a new password', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { createAuth } = await import('../src/auth.js');
  const db = openDatabase(':memory:');
  const auth = createAuth(db);
  const { token } = auth.signUp('forgetful@example.test', 'oldpass1');
  assert.ok(auth.userForToken(token));
  auth.resetPassword('Forgetful@example.test', 'newpass1');
  assert.equal(auth.userForToken(token), null, 'existing sessions end');
  assert.throws(() => auth.signIn('forgetful@example.test', 'oldpass1'), /invalid|incorrect/i);
  assert.ok(auth.signIn('forgetful@example.test', 'newpass1').token);
  assert.throws(() => auth.resetPassword('nobody@example.test', 'newpass1'), /No account/);
  db.raw.close();
});

test('serverTimestamp writes the server clock, and /health reports it', async () => {
  const { applySet, applyUpdate } = await import('../src/documents.js');
  const before = Date.now();
  const created = applySet(undefined, { host: 'a', lastSeen: { __op: 'serverTimestamp' } });
  assert.ok(created.lastSeen >= before && created.lastSeen <= Date.now());
  const updated = applyUpdate({ host: 'a', lastSeen: 1 }, { lastSeen: { __op: 'serverTimestamp' } });
  assert.ok(updated.lastSeen >= before);

  const local = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  try {
    const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
    assert.ok(Math.abs(health.time - Date.now()) < 5000);
  } finally {
    await local.close();
  }
});

test('Master Rule 2: a new face-up Field Spell sends the other player\'s to their graveyard', async () => {
  const { token } = await newPlayer('fieldtest');
  const empty = () => ({ card: { defenseMode: false, exists: false } });
  const row = () => Array.from({ length: 7 }, empty);
  const board = () => ({ st: row(), m1: row(), graveyard: [], hand: [] });
  const field = (name, user, extra = {}) => ({ id: name.length, name, user, type: 'Spell Card', race: 'Field', exists: true, ...extra });
  await call('PUT', '/db/rooms/fieldtest', { token, body: { data: { host: 'fieldtest', hostBoard: board(), guestBoard: board() } } });
  const room = async () => (await call('GET', '/db/rooms/fieldtest', { token })).body.data;
  const setZone = (b, zone) => call('PATCH', '/db/rooms/fieldtest', { token, body: { fields: { [`${b}.st`]: zone } } });

  // The host plays a Field Spell: nothing else to destroy.
  let st = row(); st[6] = field('Yami', 'host');
  await setZone('hostBoard', st);
  let r = await room();
  assert.equal(r.hostBoard.st[6].name, 'Yami');

  // The guest sets one face-down: the host's stays.
  st = row(); st[6] = field('Sogen', 'guest', { set: true });
  await setZone('guestBoard', st);
  r = await room();
  assert.equal(r.hostBoard.st[6].name, 'Yami');
  assert.equal(r.hostBoard.graveyard.length, 0);

  // The guest flips it face-up (stored the { card } way, like the tap-to-play screen does): the
  // host's Field Spell is destroyed and goes to the host's graveyard.
  st = row(); st[6] = { card: field('Sogen', 'guest') };
  await setZone('guestBoard', st);
  r = await room();
  assert.equal(r.hostBoard.st[6].card.exists, false);
  assert.deepEqual(r.hostBoard.graveyard.map((c) => [c.name, c.exists, c.set]), [['Yami', false, false]]);
  assert.equal(r.guestBoard.st[6].card.name, 'Sogen');

  // A later change to the guest's row that leaves Sogen in place destroys nothing more.
  st[1] = field('Pot of Greed', 'guest');
  await setZone('guestBoard', st);
  r = await room();
  assert.equal(r.guestBoard.st[6].card.name, 'Sogen');
  assert.equal(r.hostBoard.graveyard.length, 1);

  // Other collections are left alone.
  await call('PUT', '/db/decks/fieldtest-deck', { token, body: { data: { hostBoard: { st: [0, 0, 0, 0, 0, 0, field('A', 'x')] }, guestBoard: { st: [0, 0, 0, 0, 0, 0, field('B', 'y')] } } } });
  const deck = (await call('GET', '/db/decks/fieldtest-deck', { token })).body.data;
  assert.equal(deck.hostBoard.st[6].name, 'A');
});

test('an Xyz Monster that leaves the Monster Zones sends its materials to the graveyard', async () => {
  const { token } = await newPlayer('xyztest');
  const empty = () => ({ card: { defenseMode: false, exists: false } });
  const row = () => Array.from({ length: 7 }, empty);
  const mat = (name) => ({ id: name.length, name, type: 'Normal Monster', level: 4, exists: false });
  const utopia = { id: 84013237, name: 'Number 39: Utopia', frameType: 'xyz', exists: true, xyzMaterials: [mat('Gagaga Magician'), mat('Goblindbergh')] };
  const m1 = row(); m1[3] = utopia;
  await call('PUT', '/db/rooms/xyztest', { token, body: { data: { hostBoard: { m1, st: row(), graveyard: [], banishedZone: [], hand: [] }, guestBoard: { m1: row(), st: row(), graveyard: [] } } } });
  const room = async () => (await call('GET', '/db/rooms/xyztest', { token })).body.data;
  const patch = (fields) => call('PATCH', '/db/rooms/xyztest', { token, body: { fields } });

  // Moving it to another Monster Zone keeps the materials.
  const moved = row(); moved[1] = utopia;
  await patch({ 'hostBoard.m1': moved });
  let r = await room();
  assert.equal(r.hostBoard.m1[1].xyzMaterials.length, 2);
  assert.equal(r.hostBoard.graveyard.length, 0);

  // Sending it to the graveyard before the Monster Zone is saved (the screens do either order):
  // its materials follow it, and the card itself no longer carries them.
  await patch({ 'hostBoard.graveyard': [{ ...utopia, exists: false }] });
  r = await room();
  assert.deepEqual(r.hostBoard.graveyard.map((c) => c.name), ['Number 39: Utopia', 'Gagaga Magician', 'Goblindbergh']);
  assert.equal(r.hostBoard.graveyard[0].xyzMaterials, undefined);
  await patch({ 'hostBoard.m1': row() });
  r = await room();
  assert.equal(r.hostBoard.graveyard.length, 3);

  // Banishing one, or returning it to the hand, works the same way.
  const banished = { ...utopia, name: 'Utopia 2', exists: false };
  await patch({ 'hostBoard.banishedZone': [banished], 'hostBoard.hand': [{ ...utopia, name: 'Utopia 3', exists: false, xyzMaterials: [mat('Kuriboh')] }] });
  r = await room();
  assert.deepEqual(r.hostBoard.banishedZone.map((c) => [c.name, c.xyzMaterials]), [['Utopia 2', undefined]]);
  assert.equal(r.hostBoard.hand[0].xyzMaterials, undefined);
  assert.deepEqual(r.hostBoard.graveyard.slice(3).map((c) => [c.name, c.exists]), [['Gagaga Magician', false], ['Goblindbergh', false], ['Kuriboh', false]]);
});

test('the host of an open room can invite the practice bot, once', async () => {
  const started = [], levels = [];
  const fakeBot = () => ({ exitCode: null, killed: false, kill() { this.exitCode = 0; } });
  const local = createServer({ dataDir: ':memory:', log: { error() {}, log() {} }, startBot: (host, apiUrl, { level }) => { started.push([host, apiUrl]); levels.push(level); return fakeBot(); } });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, p, { token, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const signup = async (email) => (await go('POST', '/auth/signup', { body: { email, password: 'secret123' } })).body.token;
    const alice = await signup('alice@example.test');
    const mallory = await signup('mallory@example.test');
    await go('PUT', '/db/users/alice', { token: alice, body: { data: { username: 'alice', email: 'alice@example.test' } } });

    assert.equal((await go('POST', '/bot/invite', { body: { username: 'alice' } })).status, 401);
    assert.equal((await go('POST', '/bot/invite', { token: mallory, body: { username: 'alice' } })).status, 403);
    assert.equal((await go('POST', '/bot/invite', { token: alice, body: { username: 'alice' } })).status, 404);

    await go('PUT', '/db/rooms/alice', { token: alice, body: { data: { host: 'alice', opponent: '' } } });
    assert.equal((await go('POST', '/bot/invite', { token: alice, body: { username: 'alice', level: 'impossible' } })).status, 400);
    assert.equal((await go('POST', '/bot/invite', { token: alice, body: { username: 'alice', level: 'hard' } })).status, 202);
    // The room remembers it, for when the bot has to come back.
    assert.deepEqual(levels, ['hard']);
    assert.equal((await go('GET', '/db/rooms/alice', { token: alice })).body.data.botLevel, 'hard');
    assert.deepEqual(started, [['alice', `http://127.0.0.1:${port}`]]);
    const again = await go('POST', '/bot/invite', { token: alice, body: { username: 'alice' } });
    assert.equal(again.status, 200);
    assert.equal(again.body.alreadyRunning, true);
    assert.equal(started.length, 1);

    // Other rooms get their own bot, up to four at once.
    for (const name of ['bob', 'carol', 'dave', 'erin']) {
      const t = await signup(`${name}@example.test`);
      await go('PUT', `/db/users/${name}`, { token: t, body: { data: { username: name, email: `${name}@example.test` } } });
      await go('PUT', `/db/rooms/${name}`, { token: t, body: { data: { host: name, opponent: '' } } });
      const answer = await go('POST', '/bot/invite', { token: t, body: { username: name } });
      if (name === 'erin') {
        assert.equal(answer.status, 409);
        assert.match(answer.body.error.message, /already in 4 duels/);
      } else assert.equal(answer.status, 202);
    }
    assert.deepEqual(started.map(([h]) => h), ['alice', 'bob', 'carol', 'dave']);
    assert.deepEqual(levels.slice(1), ['normal', 'normal', 'normal']); // an app that doesn't ask

    // Once someone joins, there's no room for the bot.
    await go('PUT', '/db/users/mallory', { token: mallory, body: { data: { username: 'mallory', email: 'mallory@example.test' } } });
    assert.equal((await go('PATCH', '/db/rooms/alice', { token: mallory, body: { fields: { opponent: 'mallory' } } })).status, 200);
    assert.equal((await go('POST', '/bot/invite', { token: alice, body: { username: 'alice' } })).status, 409);
  } finally {
    await local.close();
  }
});

test('on start, the server resumes the bot in a duel it was in', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { openDatabase } = await import('../src/db.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yugioh-resume-'));
  fs.writeFileSync(path.join(dir, 'bot-account.json'), JSON.stringify({ username: 'kaiba-bot', email: 'kaiba-bot@bot.local', password: 'x' }));
  const seed = openDatabase(path.join(dir, 'yugioh.sqlite'));
  seed.putDocument('rooms', 'yugi', { opponent: 'kaiba-bot', lastSeen: Date.now(), duel: { turn: 3 } });
  seed.putDocument('rooms', 'old', { opponent: 'kaiba-bot', lastSeen: Date.now() - 8 * 24 * 60 * 60 * 1000, duel: { turn: 3 } });
  seed.putDocument('rooms', 'done', { opponent: 'kaiba-bot', lastSeen: Date.now(), duel: { result: { winner: 'done' } } });
  seed.close();
  const started = [];
  const local = createServer({ dataDir: dir, log: { error() {}, log() {} }, startBot: (host) => { started.push(host); return { exitCode: null, killed: false, kill() {} }; } });
  await local.listen(0, '127.0.0.1');
  await local.close();
  assert.deepEqual(started, ['yugi']);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a player coming back to a duel with the bot brings the bot back', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { openDatabase } = await import('../src/db.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yugioh-rejoin-'));
  fs.writeFileSync(path.join(dir, 'bot-account.json'), JSON.stringify({ username: 'kaiba-bot', email: 'kaiba-bot@bot.local', password: 'x' }));
  // Duels with the bot, left too long ago for the server to resume them when it starts.
  const old = Date.now() - 8 * 24 * 60 * 60 * 1000;
  const seed = openDatabase(path.join(dir, 'yugioh.sqlite'));
  seed.putDocument('rooms', 'yugi', { host: 'yugi', opponent: 'kaiba-bot', lastSeen: old, duel: { turn: 3, startedAt: 1, log: [] } });
  seed.putDocument('rooms', 'joey', { host: 'joey', opponent: 'kaiba-bot', lastSeen: old, duel: { turn: 9, result: { winner: 'joey' }, startedAt: 1, log: [] } });
  seed.close();
  const started = [];
  const local = createServer({ dataDir: dir, log: { error() {}, log() {} }, startBot: (host) => {
    started.push(host);
    return { exitCode: null, killed: false, kill() {}, on() {} };
  } });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, p, { token, body } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${p}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    assert.deepEqual(started, []);
    const signup = async (name) => {
      const t = (await go('POST', '/auth/signup', { body: { email: `${name}@example.test`, password: 'secret123' } })).body.token;
      await go('PUT', `/db/users/${name}`, { token: t, body: { data: { username: name, email: `${name}@example.test` } } });
      return t;
    };
    const yugi = await signup('yugi');
    const joey = await signup('joey');
    // Opening the room again (the duel screen's heartbeat) brings the bot back, once.
    assert.equal((await go('PATCH', '/db/rooms/yugi', { token: yugi, body: { fields: { lastSeen: Date.now() } } })).status, 200);
    await go('PATCH', '/db/rooms/yugi', { token: yugi, body: { fields: { lastSeen: Date.now() } } });
    assert.deepEqual(started, ['yugi']);
    // A finished duel doesn't.
    await go('PATCH', '/db/rooms/joey', { token: joey, body: { fields: { lastSeen: Date.now() } } });
    assert.deepEqual(started, ['yugi']);
  } finally {
    await local.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('downloads: a read-only folder of files for testers', async () => {
  const fsm = await import('node:fs');
  const pathm = await import('node:path');
  const dir = fsm.mkdtempSync(pathm.join(process.env.TMPDIR || '/tmp', 'yugioh-downloads-'));
  fsm.writeFileSync(pathm.join(dir, 'app.ipa'), 'not really an app');
  fsm.writeFileSync(pathm.join(dir, '.hidden'), 'secret');
  const server = createServer({ dataDir: ':memory:', downloadsDir: dir, log: { error() {} } });
  const { port } = await server.listen(0, '127.0.0.1');
  try {
    const at = (p, init) => fetch(`http://127.0.0.1:${port}${p}`, init);
    const page = await at('/downloads');
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes('href="/downloads/app.ipa"') && !html.includes('hidden'));
    const file = await at('/downloads/app.ipa');
    assert.equal(file.headers.get('content-disposition'), 'attachment; filename="app.ipa"');
    assert.equal(await file.text(), 'not really an app');
    assert.equal((await at('/downloads/.hidden')).status, 404);
    assert.equal((await at('/downloads/..%2Fyugioh.sqlite')).status, 404);
    assert.equal((await at('/downloads/app.ipa', { method: 'PUT', body: 'x' })).status, 404);
    assert.equal(fsm.readFileSync(pathm.join(dir, 'app.ipa'), 'utf8'), 'not really an app');
  } finally {
    server.close();
  }
});

test('an invite-only server needs a valid, unused invite code to sign up', async () => {
  const { createInvites } = await import('../src/invites.js');
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, inviteOnly: true });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (body) => {
    const res = await fetch(`http://127.0.0.1:${port}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  try {
    const none = await go({ email: 'a@example.test', password: 'secret123' });
    assert.equal(none.status, 403);
    assert.equal(none.body.error.code, 'auth/invalid-invite');
    assert.equal((await go({ email: 'a@example.test', password: 'secret123', inviteCode: 'AAAA-BBBB-CCCC' })).body.error.code, 'auth/invalid-invite');

    const code = createInvites(local.db).create('for a');
    // Typed in lower case without dashes still counts.
    const ok = await go({ email: 'a@example.test', password: 'secret123', inviteCode: code.toLowerCase().replace(/-/g, '') });
    assert.equal(ok.status, 201);
    assert.ok(ok.body.token);
    // Each code works once.
    assert.equal((await go({ email: 'b@example.test', password: 'secret123', inviteCode: code })).body.error.code, 'auth/invalid-invite');
    // A failed signup (weak password) doesn't use up the code.
    const second = createInvites(local.db).create();
    assert.equal((await go({ email: 'b@example.test', password: '123', inviteCode: second })).body.error.code, 'auth/weak-password');
    assert.equal((await go({ email: 'b@example.test', password: 'secret123', inviteCode: second })).status, 201);
    const listed = createInvites(local.db).list();
    assert.deepEqual(listed.map((i) => i.usedBy), ['a@example.test', 'b@example.test']);
    // Used codes can't be revoked; unused ones can.
    assert.equal(createInvites(local.db).revoke(code), false);
    const third = createInvites(local.db).create();
    assert.equal(createInvites(local.db).revoke(third), true);
    assert.equal((await go({ email: 'c@example.test', password: 'secret123', inviteCode: third })).body.error.code, 'auth/invalid-invite');
  } finally {
    await local.close();
  }
});

test('repeated wrong passwords and signups are slowed down', async () => {
  const limits = {
    loginPerEmail: { max: 3, windowMs: 60_000 },
    loginPerAddress: { max: 5, windowMs: 60_000 },
    signupPerAddress: { max: 4, windowMs: 60_000 },
    passwordPerAccount: { max: 2, windowMs: 60_000 },
  };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, limits });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, path, body, { token, forwardedFor } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers, body: JSON.stringify(body) });
    return { status: res.status, retryAfter: res.headers.get('retry-after'), body: await res.json() };
  };
  try {
    const { token } = (await go('POST', '/auth/signup', { email: 'p@example.test', password: 'secret123' })).body;
    // Wrong passwords for one account: three are allowed, then even the right one waits.
    for (let i = 0; i < 3; i++) assert.equal((await go('POST', '/auth/login', { email: 'p@example.test', password: 'wrong' })).status, 401);
    const locked = await go('POST', '/auth/login', { email: 'P@example.test ', password: 'secret123' });
    assert.equal(locked.status, 429);
    assert.equal(locked.body.error.code, 'auth/too-many-requests');
    assert.ok(Number(locked.retryAfter) > 0);

    // Another account from the same address still works, and a right password clears its count.
    await go('POST', '/auth/signup', { email: 'q@example.test', password: 'secret123' });
    assert.equal((await go('POST', '/auth/login', { email: 'q@example.test', password: 'wrong' })).status, 401);
    assert.equal((await go('POST', '/auth/login', { email: 'q@example.test', password: 'secret123' })).status, 200);
    // That address has now had 4 wrong passwords; one more uses up its 5.
    assert.equal((await go('POST', '/auth/login', { email: 'q@example.test', password: 'wrong' })).status, 401);
    assert.equal((await go('POST', '/auth/login', { email: 'q@example.test', password: 'secret123' })).status, 429);
    // Through a local proxy (Funnel), the forwarded address is counted instead.
    assert.equal((await go('POST', '/auth/login', { email: 'q@example.test', password: 'secret123' }, { forwardedFor: '203.0.113.9' })).status, 200);

    // Signups per address: 2 used above, 2 more allowed.
    assert.equal((await go('POST', '/auth/signup', { email: 'r@example.test', password: 'secret123' })).status, 201);
    assert.equal((await go('POST', '/auth/signup', { email: 'bad', password: 'secret123' })).status, 400);
    assert.equal((await go('POST', '/auth/signup', { email: 's@example.test', password: 'secret123' })).status, 429);

    // Wrong current password when changing the password.
    for (let i = 0; i < 2; i++) assert.equal((await go('POST', '/auth/password', { currentPassword: 'nope', newPassword: 'another123' }, { token })).status, 401);
    assert.equal((await go('POST', '/auth/password', { currentPassword: 'secret123', newPassword: 'another123' }, { token })).status, 429);
  } finally {
    await local.close();
  }
});

test('through Funnel, picture links use the public address and the downloads page is hidden', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const downloadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-'));
  fs.writeFileSync(path.join(downloadsDir, 'app.ipa'), 'x');
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, downloadsDir });
  const { port } = await local.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const funnel = { 'X-Forwarded-For': '198.51.100.7', 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'pi.example.ts.net' };
  try {
    const { token } = await (await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'f@example.test', password: 'secret123' }) })).json();
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    await fetch(`${base}/db/users/fay`, { method: 'PUT', headers: auth, body: JSON.stringify({ data: { username: 'fay', email: 'f@example.test' } }) });
    const data = {
      own: 'http://127.0.0.1:4000/files/a.jpg',
      tailnet: 'http://pi.example.ts.net/files/b.jpg',
      elsewhere: 'https://images.ygoprodeck.com/images/cards/1.jpg',
    };
    await fetch(`${base}/db/decks/fay-1`, { method: 'PUT', headers: auth, body: JSON.stringify({ data }) });

    const direct = await (await fetch(`${base}/db/decks/fay-1`, { headers: auth })).json();
    assert.equal(direct.data.own, `${base}/files/a.jpg`);
    assert.equal(direct.data.elsewhere, data.elsewhere);

    const outside = await (await fetch(`${base}/db/decks/fay-1`, { headers: { ...auth, ...funnel } })).json();
    assert.equal(outside.data.own, 'https://pi.example.ts.net/files/a.jpg');
    assert.equal(outside.data.tailnet, 'https://pi.example.ts.net/files/b.jpg');
    assert.equal(outside.data.elsewhere, data.elsewhere);
    // What's stored doesn't change.
    assert.equal(local.db.getDocument('decks', 'fay-1').own, data.own);

    assert.equal((await fetch(`${base}/downloads`)).status, 200);
    assert.equal((await fetch(`${base}/downloads`, { headers: funnel })).status, 404);
    assert.equal((await fetch(`${base}/downloads/app.ipa`, { headers: funnel })).status, 404);
  } finally {
    await local.close();
  }
});

test('the player list shows names and pictures only, and how each player relates to you', async () => {
  const local = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  const json = { 'Content-Type': 'application/json' };
  const signup = async (email) => (await (await fetch(`${base}/auth/signup`, { method: 'POST', headers: json, body: JSON.stringify({ email, password: 'secret123' }) })).json()).token;
  try {
    const [ann, bob, cyd, dee] = await Promise.all(['ann', 'bob', 'cyd', 'dee'].map((n) => signup(`${n}@example.test`)));
    const profile = (username, extra = {}) => ({ username, email: `${username}@example.test`, imageURL: null, friends: [], friendRequests: [], decks: ['secret deck'], ...extra });
    const put = (token, username, data) => fetch(`${base}/db/users/${username}`, { method: 'PUT', headers: { ...json, Authorization: `Bearer ${token}` }, body: JSON.stringify({ data }) });
    await put(ann, 'ann', profile('ann'));
    await put(bob, 'bob', profile('bob'));
    await put(cyd, 'cyd', profile('cyd'));
    await put(dee, 'Dee', profile('Dee', { email: 'dee@example.test', imageURL: 'https://images.example/dee.jpg' }));
    // Friends and requests the way the app makes them: ask on the other player's profile, and say yes on both.
    const patch = (token, username, fields) => fetch(`${base}/db/users/${username}`, { method: 'PATCH', headers: { ...json, Authorization: `Bearer ${token}` }, body: JSON.stringify({ fields }) });
    const add = (name) => ({ __op: 'arrayUnion', values: [name] });
    assert.equal((await patch(bob, 'ann', { friendRequests: add('bob') })).status, 200);
    assert.equal((await patch(ann, 'ann', { friends: add('bob') })).status, 200);
    assert.equal((await patch(ann, 'bob', { friends: add('ann') })).status, 200);
    assert.equal((await patch(ann, 'ann', { friendRequests: { __op: 'arrayRemove', values: ['bob'] } })).status, 200);
    assert.equal((await patch(cyd, 'ann', { friendRequests: add('cyd') })).status, 200);
    assert.equal((await patch(ann, 'Dee', { friendRequests: add('ann') })).status, 200);

    assert.equal((await fetch(`${base}/players`)).status, 401);
    const { players } = await (await fetch(`${base}/players`, { headers: { Authorization: `Bearer ${ann}` } })).json();
    assert.deepEqual(players, [
      { username: 'bob', imageURL: null, rank: null, friend: true, requestSent: false, requestReceived: false },
      { username: 'cyd', imageURL: null, rank: null, friend: false, requestSent: false, requestReceived: true },
      { username: 'Dee', imageURL: 'https://images.example/dee.jpg', rank: null, friend: false, requestSent: true, requestReceived: false },
    ]);
  } finally {
    await local.close();
  }
});

test('card search uses the card library: names first, then card text, filtered by deck section', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
  const file = path.join(dir, 'cards.json');
  const card = (id, name, type, desc, extra = {}) => ({ id, name, type, desc, frameType: 'effect', race: 'Warrior', card_images: [{ image_url: `https://img/${id}.jpg`, image_url_small: `https://img/s/${id}.jpg` }], ...extra });
  fs.writeFileSync(file, JSON.stringify([
    card(1, 'Dark Hole', 'Spell Card', 'Destroy all monsters on the field.', { race: 'Normal' }),
    card(2, 'Raigeki', 'Spell Card', "Destroy all monsters your opponent controls.", { race: 'Normal' }),
    card(3, 'Dark Magician', 'Normal Monster', 'The ultimate wizard.', { race: 'Spellcaster', frameType: 'normal', attribute: 'DARK', level: 7, atk: 2500, def: 2100, archetype: 'Dark Magician' }),
    card(4, 'Dark Magician Girl', 'Effect Monster', 'Gains 300 ATK for every Dark Magician in the GY.', { race: 'Spellcaster', attribute: 'DARK', level: 6, atk: 2000, def: 1700, archetype: 'Dark Magician' }),
    card(5, 'Blue-Eyes White Dragon', 'Normal Monster', 'This legendary dragon...', { race: 'Dragon', frameType: 'normal', attribute: 'LIGHT', level: 8, atk: 3000, def: 2500, archetype: 'Blue-Eyes' }),
    card(6, 'Blue-Eyes Ultimate Dragon', 'Fusion Monster', '"Blue-Eyes White Dragon" x3', { race: 'Dragon', frameType: 'fusion', attribute: 'LIGHT', level: 12, atk: 4500, def: 3800, archetype: 'Blue-Eyes' }),
    card(7, 'Sheep Token', 'Token', 'Dark token.', { frameType: 'token' }),
    card(8, 'Mirror Force', 'Trap Card', 'When an opponent attacks: destroy all their Attack Position monsters.', { race: 'Normal' }),
  ]));
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, cardLibraryFile: file });
  const missing = createServer({ dataDir: ':memory:', log: { error() {} } });
  const { port } = await local.listen(0, '127.0.0.1');
  const other = await missing.listen(0, '127.0.0.1');
  try {
    const signup = async (p) => (await (await fetch(`http://127.0.0.1:${p}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 's@example.test', password: 'secret123' }) })).json()).token;
    const token = await signup(port);
    const find = async (q, type) => {
      const res = await fetch(`http://127.0.0.1:${port}/cards/search?q=${encodeURIComponent(q)}${type ? `&type=${type}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
      return (await res.json()).cards.map((c) => c.name);
    };
    assert.equal((await fetch(`http://127.0.0.1:${port}/cards/search?q=dark`)).status, 401);
    // Exact name first, then names starting with it, then card text; tokens never.
    assert.deepEqual(await find('dark magician'), ['Dark Magician', 'Dark Magician Girl']);
    assert.deepEqual(await find('dark'), ['Dark Hole', 'Dark Magician', 'Dark Magician Girl']);
    // Punctuation and case don't matter.
    assert.deepEqual(await find('blue eyes'), ['Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon']);
    // Card text, type and race.
    assert.deepEqual(await find('destroy all', 'spells'), ['Dark Hole', 'Raigeki']);
    assert.deepEqual(await find('destroy all'), ['Dark Hole', 'Mirror Force', 'Raigeki']);
    assert.deepEqual(await find('spellcaster'), ['Dark Magician', 'Dark Magician Girl']);
    // Deck sections.
    assert.deepEqual(await find('dragon', 'extra'), ['Blue-Eyes Ultimate Dragon']);
    assert.deepEqual(await find('mirror', 'monsters'), []);
    // Each result is the whole card, as the deck builder needs it.
    const res = await fetch(`http://127.0.0.1:${port}/cards/search?q=raigeki`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal((await res.json()).cards[0].card_images[0].image_url_small, 'https://img/s/2.jpg');

    // Filters, with or without words.
    const filtered = async (params) => {
      const res = await fetch(`http://127.0.0.1:${port}/cards/search?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
      return (await res.json()).cards.map((c) => c.name);
    };
    assert.deepEqual(await filtered({ race: 'Spellcaster' }), ['Dark Magician', 'Dark Magician Girl']);
    assert.deepEqual(await filtered({ attribute: 'LIGHT', type: 'monsters' }), ['Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon']);
    assert.deepEqual(await filtered({ minAtk: '3500', type: 'monsters' }), ['Blue-Eyes Ultimate Dragon']);
    assert.deepEqual(await filtered({ q: 'dark', minLevel: '7', maxLevel: '7' }), ['Dark Magician']);
    assert.deepEqual(await filtered({ archetype: 'blue eyes' }), ['Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon']);
    // Spells have no ATK, so an ATK filter leaves them out.
    assert.deepEqual(await filtered({ q: 'dark', minAtk: '0' }), ['Dark Magician', 'Dark Magician Girl']);
    // Raigeki is Forbidden on the April 2014 list.
    assert.deepEqual(await filtered({ q: 'destroy all', type: 'spells', hideForbidden: '1' }), ['Dark Hole']);
    // Only "hide Forbidden" isn't a search on its own.
    assert.deepEqual(await filtered({ hideForbidden: '1' }), []);
    // Sorting happens before the limit, so "highest ATK" really is the highest.
    assert.deepEqual(await filtered({ type: 'monsters', minAtk: '0', sort: 'atk' }), ['Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon', 'Dark Magician', 'Dark Magician Girl']);
    assert.deepEqual(await filtered({ type: 'monsters', minAtk: '0', sort: 'atk', limit: '1' }), ['Blue-Eyes Ultimate Dragon']);
    assert.deepEqual(await filtered({ q: 'dark', sort: 'level' }), ['Dark Magician', 'Dark Magician Girl', 'Dark Hole']);
    assert.deepEqual(await filtered({ q: 'dark', sort: 'def' }), ['Dark Magician', 'Dark Magician Girl', 'Dark Hole']);
    assert.deepEqual(await filtered({ race: 'Dragon', sort: 'name' }), ['Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon']);
    const opts = await (await fetch(`http://127.0.0.1:${port}/cards/filters?type=monsters`, { headers: { Authorization: `Bearer ${token}` } })).json();
    assert.deepEqual(opts, { attributes: ['DARK', 'LIGHT'], races: ['Dragon', 'Spellcaster'], archetypes: ['Blue-Eyes', 'Dark Magician'], kinds: ['Normal', 'Effect', 'Fusion'] });

    // Card type: from the typeline, or the type when a card has none.
    assert.deepEqual(await filtered({ kind: 'Fusion' }), ['Blue-Eyes Ultimate Dragon']);
    assert.deepEqual(await filtered({ kind: 'Normal', type: 'monsters' }), ['Blue-Eyes White Dragon', 'Dark Magician']);
    assert.deepEqual(await filtered({ q: 'dark', kind: 'Effect' }), ['Dark Magician Girl']);

    // Pages: offset carries on where the last page stopped, and total counts every match.
    const page = async (params) => (await (await fetch(`http://127.0.0.1:${port}/cards/search?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } })).json());
    const first = await page({ type: 'monsters', minAtk: '0', sort: 'atk', limit: '3' });
    assert.equal(first.total, 4);
    assert.equal(first.cards.length, 3);
    const rest = await page({ type: 'monsters', minAtk: '0', sort: 'atk', limit: '3', offset: '3' });
    assert.deepEqual(rest.cards.map((c) => c.name), ['Dark Magician Girl']);
    assert.equal(rest.total, 4);
    assert.deepEqual((await page({ q: 'dark', offset: '99' })).cards, []);

    // No card library: the app is told to search elsewhere.
    const t2 = await signup(other.port);
    const none = await fetch(`http://127.0.0.1:${other.port}/cards/search?q=dark`, { headers: { Authorization: `Bearer ${t2}` } });
    assert.equal(none.status, 503);
  } finally {
    await local.close();
    await missing.close();
  }
});

test("other players' profiles come without their email, over HTTP and live updates", async () => {
  const alice = await newUser();
  const bob = await newPlayer('bob_p');
  await call('PUT', '/db/users/alice_p', { token: alice.token, body: { data: { username: 'alice_p', email: alice.email, uid: alice.uid, friends: [], imageURL: 'pic' } } });
  // Your own profile is whole.
  assert.equal((await call('GET', '/db/users/alice_p', { token: alice.token })).body.data.email, alice.email);
  // Someone else's has no email or account id, but everything else.
  const seen = (await call('GET', '/db/users/alice_p', { token: bob.token })).body.data;
  assert.deepEqual(seen, { username: 'alice_p', friends: [], imageURL: 'pic' });
  // Writing to someone's profile (a friend request) doesn't hand back their email either.
  const written = await call('PATCH', '/db/users/alice_p', { token: bob.token, body: { fields: { friendRequests: { __op: 'arrayUnion', values: ['bob_p'] } } } });
  assert.equal(written.status, 200);
  assert.deepEqual(written.body, { id: 'alice_p', exists: true });
  const after = (await call('GET', '/db/users/alice_p', { token: bob.token })).body.data;
  assert.equal(after.email, undefined);
  assert.deepEqual(after.friendRequests, ['bob_p']);
  assert.equal((await call('GET', '/db/users/alice_p', { token: alice.token })).body.data.email, alice.email, 'the email is still stored');
  // Lists, and no looking players up by email.
  const list = (await call('GET', '/db/users', { token: bob.token })).body.docs.find((d) => d.id === 'alice_p');
  assert.equal(list.data.email, undefined);
  const byEmail = await call('GET', `/db/users?filters=${encodeURIComponent(JSON.stringify([{ field: 'email', op: '==', value: alice.email }]))}`, { token: bob.token });
  assert.equal(byEmail.status, 400);
  // Signed out: still only whether the name is taken.
  assert.deepEqual((await call('GET', '/db/users/alice_p')).body, { id: 'alice_p', exists: true });

  // Live updates: alice gets her profile whole, bob without the email.
  const watch = async (token) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${token}`);
    const got = [];
    let wake;
    ws.on('message', (m) => { got.push(JSON.parse(m.toString())); if (wake) wake(); });
    await new Promise((resolve) => ws.on('open', resolve));
    ws.send(JSON.stringify({ type: 'subscribe', path: 'users/alice_p' }));
    const waitFor = (n) => new Promise((resolve) => { wake = () => got.length >= n && resolve(); wake(); });
    return { ws, got, waitFor };
  };
  const a = await watch(alice.token);
  const b = await watch(bob.token);
  await a.waitFor(1); await b.waitFor(1);
  assert.equal(a.got[0].data.email, alice.email);
  assert.equal(b.got[0].data.email, undefined);
  await call('PATCH', '/db/users/alice_p', { token: alice.token, body: { fields: { imageURL: 'new' } } });
  await a.waitFor(2); await b.waitFor(2);
  assert.equal(a.got[1].data.email, alice.email);
  assert.equal(b.got[1].data.email, undefined);
  assert.equal(b.got[1].data.imageURL, 'new');
  a.ws.close(); b.ws.close();
});

test('starter decks: list, preview and copy into your decks', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { decks } = JSON.parse(fs.readFileSync(new URL('../src/starter-decks.json', import.meta.url)));
  // A card library holding every card the starter decks need.
  const names = [...new Set(decks.flatMap((d) => d.cards.map((c) => c.name)))];
  const extraNames = new Set(decks.flatMap((d) => d.cards.filter((c) => c.extra).map((c) => c.name)));
  const extraFrame = (n) => (extraNames.has(n) ? 'xyz' : 'effect');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starter-'));
  const file = path.join(dir, 'cards.json');
  fs.writeFileSync(file, JSON.stringify(names.map((name, i) => ({ id: 1000 + i, name, type: 'Effect Monster', frameType: extraFrame(name), desc: '', card_sets: [{}], card_prices: [{}], card_images: [{ id: 1000 + i, image_url: `https://img/${i}.jpg`, image_url_small: `https://img/s/${i}.jpg` }] }))));
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, cardLibraryFile: file });
  const { port } = await local.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;
  try {
    const signup = await (await fetch(`${url}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'starter@example.test', password: 'secret123' }) })).json();
    const go = (method, p, body) => fetch(url + p, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${signup.token}` }, body: body && JSON.stringify(body) });
    await go('PUT', '/db/users/rookie', { data: { username: 'rookie', email: 'starter@example.test', decks: ['Mine'], friends: [] } });
    assert.equal((await fetch(`${url}/starter-decks`)).status, 401);

    const list = (await (await go('GET', '/starter-decks')).json()).decks;
    assert.equal(list.length, 20);
    const saga = list.find((d) => d.id === 'sdbe');
    assert.equal(saga.title, 'Saga of Blue-Eyes White Dragon');
    assert.equal(saga.cover.name, 'Blue-Eyes White Dragon');
    assert.deepEqual(saga.swaps, [{ out: 'Monster Reborn', in: "Silver's Cry" }]);
    assert.equal(saga.mainCount + saga.extraCount, 41);
    for (const d of list) assert.ok(d.mainCount >= 40 && d.mainCount <= 60, `${d.title} has ${d.mainCount}`);

    const preview = await (await go('GET', '/starter-decks/sdbe')).json();
    assert.equal(preview.cards.find((c) => c.name === "Silver's Cry").qty, 2);
    assert.equal(preview.cards.some((c) => c.name === 'Monster Reborn'), false);
    assert.equal((await go('GET', '/starter-decks/nope')).status, 404);

    // Copy it twice: the second copy gets "(2)".
    const first = await go('POST', '/starter-decks/sdbe/copy', {});
    assert.equal(first.status, 201);
    assert.deepEqual(await first.json(), { deck: 'Saga of Blue-Eyes White Dragon' });
    assert.deepEqual(await (await go('POST', '/starter-decks/sdbe/copy', {})).json(), { deck: 'Saga of Blue-Eyes White Dragon (2)' });
    assert.deepEqual(await (await go('POST', '/starter-decks/ysyr/copy', { name: 'My Yugi' })).json(), { deck: 'My Yugi' });

    const me = (await (await go('GET', '/db/users/rookie')).json()).data;
    assert.deepEqual(me.decks, ['Mine', 'Saga of Blue-Eyes White Dragon', 'Saga of Blue-Eyes White Dragon (2)', 'My Yugi']);
    assert.equal(me.hasUpdates, true);
    const deck = (await (await go('GET', '/db/decks/rookie-Saga%20of%20Blue-Eyes%20White%20Dragon')).json()).data;
    const total = (cards) => cards.reduce((n, c) => n + c.quantity, 0);
    assert.equal(total(deck.mainDeck) + total(deck.extraDeck), 41);
    assert.equal(deck.mainDeck.find((c) => c.name === "Silver's Cry").quantity, 2);
    assert.equal(deck.mainDeck[0].card_prices, undefined, 'price lists are left out');
    assert.equal(deck.mainDeck[0].set, false);
  } finally {
    await local.close();
  }
});

test('password reset by emailed code: request, wrong tries, expiry, limits, and signing in', async () => {
  const sent = [];
  let configured = true;
  const mailer = { configured: () => configured, send: async (message) => { sent.push(message); } };
  const limits = {
    resetRequestPerEmail: { max: 3, windowMs: 60_000 },
    resetRequestPerAddress: { max: 8, windowMs: 60_000 },
    resetConfirmPerAddress: { max: 9, windowMs: 60_000 },
  };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, limits, mailer });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (path, body, { token, forwardedFor } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const me = async (token) => (await fetch(`http://127.0.0.1:${port}/auth/me`, { headers: { Authorization: `Bearer ${token}` } })).status;
  const codeIn = (message) => /(\d{6})/.exec(message.subject)[1];
  const settle = () => new Promise((r) => setTimeout(r, 20));
  try {
    const { token: oldToken } = (await go('/auth/signup', { email: 'forgetful@example.test', password: 'secret123' })).body;

    // An email with no account gets the same answer, and no email is sent.
    assert.deepEqual((await go('/auth/reset/request', { email: 'nobody@example.test' })).body, { ok: true });
    await settle();
    assert.equal(sent.length, 0);
    assert.equal((await go('/auth/reset/request', { email: 'not an email' })).status, 400);

    // A real account gets a 6-digit code at its own address.
    assert.equal((await go('/auth/reset/request', { email: ' Forgetful@example.test ' })).status, 200);
    await settle();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'forgetful@example.test');
    assert.match(sent[0].text, /works for 15 minutes/);
    const first = codeIn(sent[0]);

    // Asking again replaces the code: the first one stops working.
    await go('/auth/reset/request', { email: 'forgetful@example.test' });
    await settle();
    const second = codeIn(sent[1]);
    if (first !== second) {
      assert.equal((await go('/auth/reset/confirm', { email: 'forgetful@example.test', code: first, newPassword: 'brandnew1' })).body.error.code, 'auth/invalid-code');
    }
    // A weak new password is refused before the code is checked, so it doesn't use up a try.
    assert.equal((await go('/auth/reset/confirm', { email: 'forgetful@example.test', code: second, newPassword: '123' })).body.error.code, 'auth/weak-password');

    // The right code sets the password, signs this device in and signs the old one out.
    const wrong = second === '000000' ? '111111' : '000000';
    assert.equal((await go('/auth/reset/confirm', { email: 'forgetful@example.test', code: wrong, newPassword: 'brandnew1' })).status, 400);
    const done = await go('/auth/reset/confirm', { email: 'forgetful@example.test', code: `${second.slice(0, 3)} ${second.slice(3)}`, newPassword: 'brandnew1' });
    assert.equal(done.status, 200);
    assert.equal(done.body.user.email, 'forgetful@example.test');
    assert.equal(await me(done.body.token), 200);
    assert.equal(await me(oldToken), 401);
    assert.equal((await go('/auth/login', { email: 'forgetful@example.test', password: 'secret123' })).status, 401);
    assert.equal((await go('/auth/login', { email: 'forgetful@example.test', password: 'brandnew1' })).status, 200);
    // A code works once.
    assert.equal((await go('/auth/reset/confirm', { email: 'forgetful@example.test', code: second, newPassword: 'again1234' })).body.error.code, 'auth/invalid-code');

    // Three codes per email per hour (limit set to 3 here): the fourth request waits.
    assert.equal((await go('/auth/reset/request', { email: 'forgetful@example.test' })).status, 200);
    assert.equal((await go('/auth/reset/request', { email: 'forgetful@example.test' })).status, 429);

    // Five wrong tries end a code, even if the right one comes next.
    await go('/auth/signup', { email: 'guessed@example.test', password: 'secret123' });
    await go('/auth/reset/request', { email: 'guessed@example.test' }, { forwardedFor: '198.51.100.7' });
    await settle();
    const target = codeIn(sent[sent.length - 1]);
    const miss = target === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      assert.equal((await go('/auth/reset/confirm', { email: 'guessed@example.test', code: miss, newPassword: 'brandnew1' }, { forwardedFor: '198.51.100.7' })).status, 400);
    }
    assert.equal((await go('/auth/reset/confirm', { email: 'guessed@example.test', code: target, newPassword: 'brandnew1' }, { forwardedFor: '198.51.100.8' })).body.error.code, 'auth/invalid-code');
    // That address has now had 5 wrong codes; with a limit of 9, four more are allowed.
    for (let i = 0; i < 4; i++) await go('/auth/reset/confirm', { email: 'guessed@example.test', code: miss, newPassword: 'brandnew1' }, { forwardedFor: '198.51.100.7' });
    assert.equal((await go('/auth/reset/confirm', { email: 'guessed@example.test', code: miss, newPassword: 'brandnew1' }, { forwardedFor: '198.51.100.7' })).status, 429);

    // Without email set up, the app is told to ask the owner instead.
    configured = false;
    const off = await go('/auth/reset/request', { email: 'forgetful@example.test' }, { forwardedFor: '192.0.2.1' });
    assert.equal(off.status, 503);
    assert.equal(off.body.error.code, 'auth/reset-unavailable');
  } finally {
    await local.close();
  }
});

test('a reset code stops working after 15 minutes', async () => {
  const { openDatabase } = await import('../src/db.js');
  const { createAuth } = await import('../src/auth.js');
  let clock = 1_000_000;
  const auth = createAuth(openDatabase(':memory:'), { now: () => clock });
  auth.signUp('late@example.test', 'secret123');
  const { code } = auth.createResetCode('late@example.test');
  assert.equal(auth.createResetCode('nobody@example.test'), null);
  clock += 15 * 60_000 + 1;
  assert.throws(() => auth.confirmReset('late@example.test', code, 'brandnew1'), { code: 'auth/invalid-code' });
  // Expired codes are removed, so asking again gives a fresh one that works.
  const fresh = auth.createResetCode('late@example.test').code;
  assert.ok(auth.confirmReset('late@example.test', fresh, 'brandnew1').token);
});

test('watching a duel: hands and face-down cards are hidden from anyone not playing; friends\' duels are listed', async () => {
  const host = await newPlayer('watchhost');
  const guest = await newPlayer('watchguest');
  const fan = await newPlayer('watchfan');
  const empty = () => ({ card: { exists: false } });
  const row = (o) => Array.from({ length: 7 }, (_, i) => o[i] || empty());
  const secret = { id: 44095762, name: 'Mirror Force', type: 'Trap Card', exists: true, set: true };
  const board = (who) => ({ hand: [{ id: 1, name: `${who}'s Pot of Greed` }, { id: 2, name: `${who}'s Raigeki` }], m1: row({ 1: { id: 3, name: 'Dark Magician', exists: true }, 2: { id: 4, name: 'Man-Eater Bug', exists: true, set: true, defensePosition: true } }), st: row({ 1: secret }), graveyard: [{ id: 5, name: 'Kuriboh' }], lifePoints: 8000 });
  assert.equal((await call('PUT', '/db/rooms/watchhost', { token: host.token, body: { data: { host: 'watchhost', opponent: '', hostBoard: board('host'), guestBoard: board('guest') } } })).status, 200);
  assert.equal((await call('PATCH', '/db/rooms/watchhost', { token: guest.token, body: { fields: { opponent: 'watchguest' } } })).status, 200);
  await call('PATCH', '/db/rooms/watchhost', { token: host.token, body: { fields: { duel: { turn: 3, turnPlayer: 'watchhost', phase: 'main1', log: [] } } } });

  const asPlayer = (await call('GET', '/db/rooms/watchhost', { token: guest.token })).body.data;
  assert.equal(asPlayer.hostBoard.hand[0].name, "host's Pot of Greed", 'a player sees the room as it is');
  const asFan = (await call('GET', '/db/rooms/watchhost', { token: fan.token })).body.data;
  for (const b of [asFan.hostBoard, asFan.guestBoard]) {
    assert.equal(b.hand.length, 2);
    assert.ok(b.hand.every((c) => c.hidden && !/Pot|Raigeki/.test(c.name)));
    assert.equal(b.m1[1].name, 'Dark Magician', 'face-up cards are shown');
    assert.ok(b.m1[2].hidden && b.m1[2].set && b.m1[2].defensePosition && b.m1[2].name !== 'Man-Eater Bug');
    assert.ok(b.st[1].hidden && b.st[1].name !== 'Mirror Force');
    assert.equal(b.graveyard[0].name, 'Kuriboh');
  }
  assert.ok(!JSON.stringify(asFan).includes('Mirror Force') && !JSON.stringify(asFan).includes('Raigeki'));

  // Live updates too.
  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${encodeURIComponent(fan.token)}`);
  const snaps = [];
  ws.on('message', (m) => snaps.push(JSON.parse(String(m))));
  await new Promise((r) => ws.on('open', r));
  ws.send(JSON.stringify({ type: 'subscribe', path: 'rooms/watchhost' }));
  await new Promise((r) => setTimeout(r, 150));
  await call('PATCH', '/db/rooms/watchhost', { token: host.token, body: { fields: { 'hostBoard.hand': [{ id: 9, name: 'Monster Reborn' }] } } });
  await new Promise((r) => setTimeout(r, 150));
  ws.close();
  assert.ok(snaps.length >= 2);
  assert.ok(snaps.every((s) => !JSON.stringify(s).includes('Monster Reborn') && !JSON.stringify(s).includes('Mirror Force')));

  // The list: only friends' duels.
  assert.deepEqual((await call('GET', '/duel/live?username=watchfan', { token: fan.token })).body.duels, []);
  // Friends the way the app makes them: one asks, the other says yes on both profiles.
  const add = (name) => ({ __op: 'arrayUnion', values: [name] });
  assert.equal((await call('PATCH', '/db/users/watchguest', { token: fan.token, body: { fields: { friendRequests: add('watchfan') } } })).status, 200);
  assert.equal((await call('PATCH', '/db/users/watchguest', { token: guest.token, body: { fields: { friends: add('watchfan') } } })).status, 200);
  assert.equal((await call('PATCH', '/db/users/watchfan', { token: guest.token, body: { fields: { friends: add('watchguest') } } })).status, 200);
  assert.deepEqual((await call('GET', '/duel/live?username=watchfan', { token: fan.token })).body.duels, [{ room: 'watchhost', host: 'watchhost', opponent: 'watchguest', turn: 3, turnPlayer: 'watchhost' }]);
});

test("the card library's own pictures replace YGOPRODeck's, everywhere the server sends them", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-pictures-'));
  const db = 'https://images.ygoprodeck.com/images';
  const images = (id) => [{ id, image_url: `${db}/cards/${id}.jpg`, image_url_small: `${db}/cards_small/${id}.jpg`, image_url_cropped: `${db}/cards_cropped/${id}.jpg` }];
  const card = (id, name) => ({ id, name, type: 'Normal Monster', desc: '', card_images: images(id) });
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify([card(11, 'Saved Dragon'), card(12, 'Missing Dragon')]));
  for (const size of ['full', 'small']) {
    fs.mkdirSync(path.join(dir, size));
    fs.writeFileSync(path.join(dir, size, '11.jpg'), `${size} picture`);
  }
  let asked = 0;
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, cardLibraryFile: path.join(dir, 'cards.json'), fetchImpl: async () => { asked += 1; throw new Error('no network'); } });
  const { port } = await local.listen(0, '127.0.0.1');
  const url = `http://127.0.0.1:${port}`;
  let ws;
  try {
    const post = (where, body, token, method = 'POST') => fetch(url + where, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    const { token } = await (await post('/auth/signup', { email: 'pic@example.test', password: 'secret123' })).json();
    const own = { id: 11, image_url: `${url}/files/11.jpg`, image_url_small: `${url}/files/11_small.jpg`, image_url_cropped: `${db}/cards_cropped/11.jpg` };

    // Card search: its own link for a picture it has, YGOPRODeck's for one it doesn't.
    const { cards } = await (await fetch(`${url}/cards/search?q=dragon`, { headers: { Authorization: `Bearer ${token}` } })).json();
    const found = Object.fromEntries(cards.map((c) => [c.name, c.card_images]));
    assert.deepEqual(found['Saved Dragon'], [own]);
    assert.deepEqual(found['Missing Dragon'], images(12));

    // The files themselves, without copies in uploads.
    for (const [link, text] of [[own.image_url, 'full picture'], [own.image_url_small, 'small picture']]) {
      const res = await fetch(link);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/jpeg');
      assert.equal(await res.text(), text);
    }
    assert.equal((await fetch(`${url}/files/12.jpg`)).status, 404);

    // Adding a card to a deck asks for a copy of whichever link search gave: nothing is downloaded.
    for (const source of [own.image_url, `${db}/cards/11.jpg`]) {
      const res = await post('/files/11.jpg/mirror', { url: source }, token);
      assert.equal(res.status, 201);
      assert.equal((await res.json()).url, own.image_url);
    }
    assert.equal(asked, 0);
    assert.equal((await post('/files/12.jpg/mirror', { url: 'https://evil.example/x.jpg' }, token)).status, 400);

    // Decks saved earlier with YGOPRODeck links, read and watched live.
    assert.equal((await post('/db/users/pic', { data: { username: 'pic', email: 'pic@example.test' } }, token, 'PUT')).status, 200);
    assert.equal((await post('/db/decks/pic-one', { data: { mainDeck: [card(11, 'Saved Dragon')], extraDeck: [] } }, token, 'PUT')).status, 200);
    const read = await (await fetch(`${url}/db/decks/pic-one`, { headers: { Authorization: `Bearer ${token}` } })).json();
    assert.deepEqual(read.data.mainDeck[0].card_images, [own]);
    ws = new WebSocket(`${url.replace('http', 'ws')}/realtime?token=${token}`);
    const seen = [];
    let wake = () => {};
    ws.on('message', (m) => { const d = JSON.parse(m); if (d.type === 'snapshot') { seen.push(d); wake(); } });
    const until = async (n) => { while (seen.length < n) await new Promise((r) => { wake = r; }); return seen[n - 1]; };
    await new Promise((r, no) => { ws.on('open', r); ws.on('error', no); });
    ws.send(JSON.stringify({ type: 'subscribe', path: 'decks/pic-one' }));
    assert.deepEqual((await until(1)).data.mainDeck[0].card_images, [own]);
    assert.equal((await post('/db/decks/pic-one', { fields: { extraDeck: [card(11, 'Saved Dragon')] } }, token, 'PATCH')).status, 200);
    assert.deepEqual((await until(2)).data.extraDeck[0].card_images, [own]);
  } finally {
    if (ws) ws.close();
    await local.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
