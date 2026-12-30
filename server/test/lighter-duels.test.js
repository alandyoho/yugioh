// What a duel's changes send over the network: short answers, compressed, cards without extras.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import zlib from 'node:zlib';
import { createServer } from '../src/server.js';
import { applyDeckRequest, forDuel } from '../src/duelDecks.js';

let app, port;
before(async () => { app = createServer({ dataDir: ':memory:', log: { error() {} } }); ({ port } = await app.listen(0, '127.0.0.1')); });
after(() => app.close());

// Plain http, so the test sees the bytes as sent.
const ask = (method, path, { token, body, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ port, host: '127.0.0.1', method, path, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers } }, (res) => {
    const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, bytes: Buffer.concat(parts) }));
  });
  req.on('error', reject); req.end(body && JSON.stringify(body));
});
const cards = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, name: `Card ${i}`, desc: 'A long enough effect text. '.repeat(5) }));
let token;
test('a change is answered without the document', async () => {
  const signed = await ask('POST', '/auth/signup', { body: { email: 'light@example.test', password: 'secret123' } });
  token = JSON.parse(signed.bytes).token;
  assert.equal((await ask('PUT', '/db/users/light', { token, body: { data: { username: 'light', email: 'light@example.test' } } })).status, 200);
  const put = await ask('PUT', '/db/decks/light-Big', { token, body: { data: { mainDeck: cards, extraDeck: [] } } });
  assert.deepEqual(JSON.parse(put.bytes), { id: 'light-Big', exists: true });
  const patch = await ask('PATCH', '/db/decks/light-Big', { token, body: { fields: { token: null } } });
  assert.deepEqual(JSON.parse(patch.bytes), { id: 'light-Big', exists: true });
});

test('large answers are compressed only for those who accept it', async () => {
  const plain = await ask('GET', '/db/decks/light-Big', { token });
  const small = await ask('GET', '/db/decks/light-Big', { token, headers: { 'Accept-Encoding': 'gzip, deflate' } });
  const refused = await ask('GET', '/db/decks/light-Big', { token, headers: { 'Accept-Encoding': 'gzip;q=0' } });
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal(refused.headers['content-encoding'], undefined);
  assert.equal(small.headers['content-encoding'], 'gzip');
  assert.equal(Number(small.headers['content-length']), small.bytes.length);
  assert.ok(small.headers['x-took']);
  assert.ok(small.bytes.length < plain.bytes.length / 3);
  assert.deepEqual(JSON.parse(zlib.gunzipSync(small.bytes)), JSON.parse(plain.bytes));
  assert.equal((await ask('GET', '/health', { headers: { 'Accept-Encoding': 'gzip' } })).headers['content-encoding'], undefined);
});

test('live updates arrive whole, compressed through the public address only', async () => {
  for (const [headers, options, compressed] of [[{ 'X-Forwarded-For': '203.0.113.9' }, {}, true], [{ 'X-Forwarded-For': '203.0.113.9' }, { perMessageDeflate: false }, false], [{}, {}, false]]) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/realtime?token=${encodeURIComponent(token)}`, { headers, ...options });
    await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
    assert.equal(/permessage-deflate/.test(ws.extensions), compressed);
    const got = new Promise((resolve) => ws.on('message', (m) => resolve(JSON.parse(m))));
    ws.send(JSON.stringify({ type: 'subscribe', path: 'decks/light-Big' }));
    assert.deepEqual((await got).data.mainDeck, cards);
    ws.close();
  }
});

test('cards are dealt into a duel without their set lists and prices', () => {
  const card = { id: 7, name: 'Dupe Frog', type: 'Effect Monster', desc: 'x', atk: 100, level: 2, quantity: 3, card_images: [{ id: 7 }], card_sets: [{}], card_prices: [{}], misc_info: [{}], banlist_info: {}, ygoprodeck_url: 'x' };
  const kept = { id: 7, name: 'Dupe Frog', type: 'Effect Monster', desc: 'x', atk: 100, level: 2, quantity: 3, card_images: [{ id: 7 }] };
  assert.deepEqual(forDuel(card), kept);
  const room = { host: 'a', opponent: 'b', duel: { startedAt: 1 }, hostBoard: {}, guestBoard: {} };
  const { stored } = applyDeckRequest({ room, stored: null, username: 'a', request: { op: 'start', deck: 'D' }, rules: () => [],
    loadDeck: () => ({ mainDeck: [card, { ...card, id: 8, name: 'Swap Frog' }], extraDeck: [{ ...card, id: 9, name: 'X', quantity: 1 }] }) });
  const all = [...room.hostBoard.hand, ...stored.mainDeck, ...stored.extraDeck];
  assert.equal(all.length, 7);
  for (const c of all) for (const k of ['card_sets', 'card_prices', 'misc_info', 'banlist_info', 'ygoprodeck_url']) assert.equal(k in c, false);
  assert.ok(all.every((c) => c.card_images && c.desc));
});
