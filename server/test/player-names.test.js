import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { shownName, withShownNames } from '../shared/player-names.js';
import { nameProblem, nameTaken } from '../src/playerNames.js';
import { createServer } from '../src/server.js';

let app, base;
const sent = [];
before(async () => {
  app = createServer({ dataDir: ':memory:', log: { error() {}, log() {} }, push: { configured: () => true, send: async (tokens, message) => { sent.push(message); return tokens.map(() => ({ ok: true })); } } });
  const { port } = await app.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
});
after(() => app.close());
async function call(method, path, token, body) {
  const res = await fetch(base + path, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
}
async function player(username) {
  const email = `${username.toLowerCase()}@example.test`;
  const { body } = await call('POST', '/auth/signup', null, { email, password: 'secret123' });
  const made = await call('PUT', `/db/users/${username}`, body.token, { data: { username, email, friends: [], decks: [] } });
  return { token: body.token, made: made.status, email };
}

test('usernames in a text, as whole words', () => {
  const names = { ann: 'Yugi_Muto', 'bob-b': 'Kaiba' };
  assert.equal(withShownNames("ann summoned Joanna's ann-bot. bob-b's turn, ann.", names), "Yugi_Muto summoned Joanna's ann-bot. Kaiba's turn, Yugi_Muto.");
  assert.equal(withShownNames('Ann', names), 'Ann');
  assert.equal(withShownNames(undefined, names), undefined);
  assert.equal(withShownNames('ann', {}), 'ann');
  assert.equal(shownName('ann', names), 'Yugi_Muto');
  assert.equal(shownName('constructor', names), 'constructor');
  assert.equal(withShownNames('ann beat bob', { ann: 'Zed', bob: 'Al' }), 'Zed beat Al');
});

test('which names are allowed', () => {
  for (const good of ['Yugi_Muto', 'abc', 'A234567890123456']) assert.equal(nameProblem(good), null, good);
  for (const bad of ['ab', 'A2345678901234567', '1abc', 'a b', 'a.b', '', null]) assert.ok(nameProblem(bad), String(bad));
  const all = [{ id: 'ann', data: { shownName: 'Yugi' } }, { id: 'bob', data: {} }];
  assert.ok(nameTaken(all, 'yugi') && nameTaken(all, 'ANN') && nameTaken(all, 'bob'));
  assert.ok(!nameTaken(all, 'Ann', 'ann') && !nameTaken(all, 'carl'));
});

test('changing it in the middle of a duel changes nothing but the label', async () => {
  const ann = await player('nameann'), bob = await player('namebob');
  const rename = (token, name, username = 'nameann') => call('POST', '/players/rename', token, { username, name });
  await call('PUT', '/db/rooms/nameann', ann.token, { data: { host: 'nameann', opponent: '', hostBoard: {}, guestBoard: {} } });
  const room = (await call('GET', '/db/rooms/nameann', ann.token)).body.data;

  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${bob.token}`);
  const heard = [];
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.type === 'names') heard.push(m.names); });
  await new Promise((resolve) => ws.once('open', resolve));

  assert.equal((await rename(bob.token, 'Mine')).status, 403, "not someone else's");
  assert.equal((await rename(ann.token, 'NameBob')).status, 409, 'taken, whatever the capitals');
  assert.equal((await rename(ann.token, 'no spaces')).status, 400);
  const done = await rename(ann.token, ' Yugi_Muto ');
  assert.deepEqual([done.status, done.body], [200, { name: 'Yugi_Muto' }]);

  const profile = (await call('GET', '/db/users/nameann', ann.token)).body.data;
  assert.deepEqual([profile.username, profile.shownName], ['nameann', 'Yugi_Muto']);
  assert.deepEqual((await call('GET', '/db/rooms/nameann', ann.token)).body.data, room, 'the duel is untouched');
  for (let i = 0; i < 50 && !(heard.at(-1) || {}).nameann; i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(heard.at(-1).nameann, 'Yugi_Muto', 'phones hear it at once');
  ws.close();

  assert.equal((await rename(bob.token, 'yugi_muto', 'namebob')).status, 409);
  assert.equal((await call('GET', '/db/users/yugi_muto')).body.exists, true, 'taken for a new account too');
  assert.equal((await player('Yugi_muto')).made, 403);
  assert.equal((await call('PATCH', '/db/users/nameann', ann.token, { fields: { shownName: 'namebob' } })).status, 403, 'only from the profile');
  assert.equal((await rename(ann.token, 'nameann')).status, 200, 'back to the first one');
  assert.equal((await call('GET', '/db/users/nameann', ann.token)).body.data.shownName, undefined);
});

test('notifications use the shown name', async () => {
  const ann = await player('pushann'), bob = await player('pushbob');
  assert.equal((await call('POST', '/push/register', bob.token, { token: 'ab'.repeat(32), username: 'pushbob' })).status, 200);
  await call('POST', '/players/rename', ann.token, { username: 'pushann', name: 'Kaiba' });
  await call('PUT', '/db/rooms/pushann', ann.token, { data: { host: 'pushann', opponent: '', invited: 'pushbob', hostBoard: {}, guestBoard: {} } });
  const res = await call('POST', '/push/duel-invite', ann.token, { from: 'pushann', to: 'pushbob' });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(sent.at(-1).body, 'Kaiba invited you to a duel. Tap to join.');
  assert.equal(sent.at(-1).data.from, 'pushann');
  assert.ok(bob.token);
});
