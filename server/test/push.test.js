import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createServer } from '../src/server.js';
import { createApnsSender, duelInviteNotification } from '../src/push.js';

const PHONE_A = 'a'.repeat(64);
const PHONE_B = 'b'.repeat(64);

test('duel invites are pushed to the invited friend\'s phones, only for a real invite', async () => {
  const pushes = [];
  let configured = true;
  let answer = () => ({ ok: true });
  const push = {
    configured: () => configured,
    send: async (tokens, message) => tokens.map((token) => { pushes.push({ token, message }); return { token, ...answer(token) }; }),
  };
  const limits = { invitePushPerPair: { max: 2, windowMs: 60_000 } };
  const local = createServer({ dataDir: ':memory:', log: { error() {} }, limits, push });
  const { port } = await local.listen(0, '127.0.0.1');
  const go = async (method, url, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const player = async (username) => {
    const email = `${username}@example.test`;
    const { token } = (await go('POST', '/auth/signup', { email, password: 'secret123' })).body;
    assert.equal((await go('PUT', `/db/users/${username}`, { data: { username, email } }, token)).status, 200);
    return token;
  };
  try {
    const host = await player('host');
    const friend = await player('friend');
    const other = await player('other');

    // Phones register for the player signed in on them, and only for their own account.
    assert.equal((await go('POST', '/push/register', { token: PHONE_A, username: 'friend' }, friend)).status, 200);
    assert.equal((await go('POST', '/push/register', { token: PHONE_B, username: 'friend' }, host)).status, 403);
    assert.equal((await go('POST', '/push/register', { token: 'not-hex', username: 'friend' }, friend)).status, 400);
    assert.equal((await go('POST', '/push/register', { token: PHONE_B, username: 'friend' })).status, 401);
    assert.equal((await go('POST', '/push/register', { token: PHONE_B.toUpperCase(), username: 'friend' }, friend)).status, 200);

    // No push without an open room that invites that friend.
    assert.equal((await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, host)).status, 409);
    await go('PUT', '/db/rooms/host', { data: { hostUsername: 'host', opponent: '', invited: 'friend', inviteDeclined: false } }, host);
    assert.equal((await go('POST', '/push/duel-invite', { from: 'host', to: 'other' }, host)).status, 409);
    // ...and only from the host's own account.
    assert.equal((await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, other)).status, 403);
    assert.equal(pushes.length, 0);

    // A real invite reaches both of the friend's phones.
    const sent = await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, host);
    assert.deepEqual(sent.body, { ok: true, sent: 2 });
    assert.deepEqual(pushes.map((p) => p.token).sort(), [PHONE_A, PHONE_B]);
    assert.deepEqual(pushes[0].message, duelInviteNotification('host'));
    assert.match(pushes[0].message.body, /host invited you to a duel/);
    const match = duelInviteNotification('host', true);
    assert.equal(match.title, 'Match invite');
    assert.match(match.body, /host invited you to a Match \(best of 3\)/);
    assert.deepEqual(match.data, pushes[0].message.data);

    // A phone Apple says is gone is forgotten.
    answer = (token) => (token === PHONE_B ? { ok: false, status: 410, reason: 'Unregistered', gone: true } : { ok: true });
    assert.equal((await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, host)).body.sent, 1);
    // Limit of 2 per pair here: the third is skipped quietly, not an error for the app.
    pushes.length = 0;
    assert.deepEqual((await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, host)).body, { ok: true, sent: 0, limited: true });
    assert.equal(pushes.length, 0);

    // Signing out on a phone stops its pushes; someone else can't remove it.
    assert.equal((await go('POST', '/push/unregister', { token: PHONE_A, username: 'friend' }, host)).status, 403);
    assert.equal((await go('POST', '/push/unregister', { token: PHONE_A, username: 'friend' }, friend)).status, 200);

    // A declined or answered invite isn't pushed again.
    await go('PATCH', '/db/rooms/host', { fields: { inviteDeclined: true } }, host);
    assert.equal((await go('POST', '/push/duel-invite', { from: 'host', to: 'friend' }, host)).status, 409);

    // Without Apple's key set up, invites still work and nothing is pushed.
    configured = false;
    await go('PATCH', '/db/rooms/host', { fields: { inviteDeclined: false, invited: 'other' } }, host);
    assert.deepEqual((await go('POST', '/push/duel-invite', { from: 'host', to: 'other' }, host)).body, { ok: true, sent: 0, pushOff: true });
  } finally {
    await local.close();
  }
});

test('the Apple sender signs its token with the push key and talks to the right service', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apns-'));
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.writeFileSync(path.join(dir, 'AuthKey_TEST.p8'), privateKey.export({ type: 'pkcs8', format: 'pem' }));
  const configFile = path.join(dir, 'apns.json');
  const errors = [];
  const hosts = [];
  const requests = [];
  // Answers like Apple: 200 for the good phone, 410 for one that was removed.
  const connect = (url) => {
    hosts.push(url);
    const client = new EventEmitter();
    client.closed = false;
    client.destroyed = false;
    client.close = () => { client.closed = true; };
    client.request = (headers) => {
      const req = new EventEmitter();
      req.setEncoding = () => {};
      req.setTimeout = () => {};
      req.end = (body) => {
        requests.push({ headers, body: JSON.parse(body) });
        const gone = headers[':path'].endsWith(PHONE_B);
        setImmediate(() => {
          req.emit('response', { ':status': gone ? 410 : 200 });
          if (gone) req.emit('data', JSON.stringify({ reason: 'Unregistered' }));
          req.emit('end');
        });
      };
      return req;
    };
    return client;
  };
  const sender = createApnsSender(configFile, { log: { error: (m) => errors.push(m) }, connect });
  try {
    // No settings file: off, quietly.
    assert.equal(sender.configured(), false);
    assert.deepEqual(await sender.send([PHONE_A], duelInviteNotification('host')), []);
    // A broken one: off, and the owner is told why.
    fs.writeFileSync(configFile, JSON.stringify({ keyId: 'TESTKEY123' }));
    assert.equal(sender.configured(), false);
    assert.match(errors.at(-1), /needs "teamId"/);

    fs.writeFileSync(configFile, JSON.stringify({ keyId: 'TESTKEY123', teamId: 'TEAM123456', bundleId: 'com.example.dice', keyFile: 'AuthKey_TEST.p8' }));
    // A new modification time, in case the two writes landed in the same millisecond.
    fs.utimesSync(configFile, new Date(), new Date(Date.now() + 5000));
    assert.equal(sender.configured(), true);
    const results = await sender.send([PHONE_A, PHONE_B], duelInviteNotification('host'));
    assert.deepEqual(results, [
      { token: PHONE_A, ok: true },
      { token: PHONE_B, ok: false, status: 410, reason: 'Unregistered', gone: true },
    ]);
    // Production unless told otherwise, one connection for both.
    assert.deepEqual(hosts, ['https://api.push.apple.com']);

    // Notifications about one duel replace each other on the phone.
    await sender.send([PHONE_A], { title: 'T', body: 'B', collapse: 'duel-1' });
    assert.equal(requests[2].headers['apns-collapse-id'], 'duel-1');
    assert.equal(requests[2].body.aps['thread-id'], 'duel-1');
    assert.ok(!('apns-collapse-id' in requests[0].headers), 'an invite has none');

    const { headers, body } = requests[0];
    assert.equal(headers[':path'], `/3/device/${PHONE_A}`);
    assert.equal(headers['apns-topic'], 'com.example.dice');
    assert.equal(headers['apns-push-type'], 'alert');
    assert.deepEqual(body, { aps: { alert: { title: 'Duel invite', body: 'host invited you to a duel. Tap to join.' }, sound: 'default' }, type: 'duelInvite', from: 'host', body: { type: 'duelInvite', from: 'host' } });

    // The bearer token is a JWT Apple can check with the key's public half.
    const [head, claims, signature] = headers.authorization.replace(/^bearer /, '').split('.');
    assert.deepEqual(JSON.parse(Buffer.from(head, 'base64url')), { alg: 'ES256', kid: 'TESTKEY123' });
    assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).iss, 'TEAM123456');
    assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
    // The same token is reused rather than signed for every push.
    assert.equal(requests[1].headers.authorization, headers.authorization);
  } finally {
    sender.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
