// Nothing a phone sends may stop the server: not a message that isn't what the app sends, not an
// address that can't be read, not a broken connection, not a download it walks away from. (One
// error nobody catches ends the process, and with it every duel's live connection.)
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createServer } from '../src/server.js';
import { sendFile } from '../src/sendFile.js';

let app, base, port, token;
const errors = [];
const uncaught = [];
const note = (err) => uncaught.push(err);
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

before(async () => {
  process.on('uncaughtException', note);
  app = createServer({ dataDir: ':memory:', log: { error: (...a) => errors.push(a), warn() {}, info() {}, log() {} } });
  ({ port } = await app.listen(0, '127.0.0.1'));
  base = `http://127.0.0.1:${port}`;
  const made = await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'bad@example.com', password: 'secret12' }) });
  ({ token } = await made.json());
  await fetch(`${base}/db/users/badann`, { method: 'PUT', headers: headers(), body: JSON.stringify({ data: { username: 'badann', email: 'bad@example.com', decks: [], friends: [] } }) });
});
after(async () => { await app.close(); process.off('uncaughtException', note); });
beforeEach(() => { errors.length = 0; uncaught.length = 0; });

const pause = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const alive = async () => (await fetch(`${base}/health`)).status;
const until = async (check, ms = 2000) => { for (let i = 0; i < ms / 10 && !check(); i++) await pause(10); return check(); };
const open = async () => {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${token}`);
  ws.heard = [];
  ws.on('message', (raw) => ws.heard.push(JSON.parse(raw)));
  ws.on('error', () => {});
  await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
  ws.of = (type) => ws.heard.filter((m) => m.type === type);
  return ws;
};
const follow = (path, more = {}) => JSON.stringify({ type: 'subscribe', path, ...more });
const handshake = (target) => `GET ${target} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${Buffer.from('0123456789abcdef').toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`;
// One request written by hand, for what fetch and ws would refuse to send.
const raw = (text, then) => new Promise((resolve) => {
  const socket = net.connect(port, '127.0.0.1', () => socket.write(text));
  let got = '';
  socket.on('data', (d) => { got += d; if (then && then(got, socket) === false) then = null; });
  socket.on('error', () => resolve(got));
  socket.on('close', () => resolve(got));
  setTimeout(() => { socket.destroy(); resolve(got); }, 400);
});

test("a message the app wouldn't send is ignored, and the connection goes on working", async () => {
  const ws = await open();
  for (const text of ['null', '5', '"subscribe"', '[]', '[null]', 'true', '{}', 'not json', '{"type":"subscribe"}',
    '{"type":"subscribe","path":5}', '{"type":"subscribe","path":{"a":1}}', '{"type":"subscribe","path":null}',
    '{"type":"unsubscribe","path":"rooms/none"}', '{"type":7,"path":"users/badann"}', '{"path":"users/badann"}']) ws.send(text);
  ws.send(Buffer.from([0, 255, 254, 1]));
  ws.send(Buffer.from(follow('users/badann')), { binary: true }); // the app sends text
  await pause();
  assert.equal(await alive(), 200);
  assert.deepEqual(uncaught, []);
  assert.deepEqual(errors, [], 'none of them is the server going wrong');
  assert.deepEqual(ws.heard.filter((m) => m.type !== 'names'), [], 'and none is answered');

  // A path that isn't one document is answered, so a mistake in the app shows.
  for (const path of ['rooms', 'nowhere/x', 'users/badann/more']) ws.send(follow(path));
  assert.ok(await until(() => ws.of('error').length === 3));
  assert.deepEqual(ws.of('error').map((m) => m.path), ['rooms', 'nowhere/x', 'users/badann/more']);
  assert.equal(ws.of('snapshot').length, 0);
  assert.deepEqual(errors, []);

  ws.send(follow('users/badann'));
  assert.ok(await until(() => ws.of('snapshot').length === 1));
  assert.equal(ws.of('snapshot')[0].data.username, 'badann', 'still answers a real one');
  ws.close();
});

test('what a connection follows goes on arriving after it sent something wrong', async () => {
  const ws = await open();
  ws.send(follow('users/badann'));
  assert.ok(await until(() => ws.of('snapshot').length === 1));
  for (const text of ['null', '[]', 'not json', follow('users/badann/more')]) ws.send(text);
  await pause();
  const changed = await fetch(`${base}/db/users/badann`, { method: 'PATCH', headers: headers(), body: JSON.stringify({ fields: { note: 'x' } }) });
  assert.equal(changed.status, 200);
  assert.ok(await until(() => ws.of('snapshot').length === 2), 'the change arrives');
  assert.equal(ws.of('snapshot')[1].data.note, 'x');
  assert.deepEqual([uncaught, errors], [[], []]);
  ws.close();
});

test('a message over 16 KB closes that connection only', { timeout: 10_000 }, async () => {
  const sized = (bytes) => { const empty = follow('users/badann', { filler: '' }); return follow('users/badann', { filler: 'x'.repeat(bytes - Buffer.byteLength(empty)) }); };
  const ok = await open();
  ok.send(sized(16 * 1024));
  assert.ok(await until(() => ok.of('snapshot').length === 1), 'exactly the limit is taken');

  const ws = await open();
  const closed = new Promise((resolve) => ws.once('close', (code) => resolve(code)));
  ws.send(sized(16 * 1024 + 1));
  assert.equal(await Promise.race([closed, pause(3000).then(() => 'still open')]), 1009, 'one byte more is too big');
  assert.equal(ws.of('snapshot').length, 0);
  assert.equal(await alive(), 200);
  assert.deepEqual(uncaught, []);
  ok.send(follow('users/badann'));
  assert.ok(await until(() => ok.of('snapshot').length === 2), 'other connections are untouched');
  ok.close();
});

test('a connection that breaks the rules is dropped without taking the server with it', async () => {
  let sent = false;
  await raw(handshake(`/realtime?token=${token}`), (got, socket) => {
    if (sent || !got.includes('\r\n\r\n')) return;
    sent = true;
    assert.match(got, /^HTTP\/1\.1 101/);
    socket.write(Buffer.from([0xa1, 0x80, 1, 2, 3, 4])); // a reserved bit set: not a frame a phone sends
    return false;
  });
  assert.ok(sent, 'the connection was opened');
  await pause();
  assert.equal(await alive(), 200);
  assert.deepEqual(uncaught, []);
});

test("an address that can't be read is a bad request, for a live connection and for a request", async () => {
  for (const [target, status] of [['//', 400], ['http://[', 400], ['//realtime?token=x', 401], ['/realtime?token=%E0%A4%A', 401], ['/elsewhere', 401]]) {
    assert.match(await raw(handshake(target)), new RegExp(`^HTTP/1\\.1 ${status}`), `${target} gets ${status}`);
    assert.equal(await alive(), 200, target);
  }
  for (const target of ['//', '/db/users/%E0%A4%A', '/db/%']) {
    assert.match(await raw(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 400/, `${target} is a bad request`);
  }
  assert.deepEqual(uncaught, []);
  assert.deepEqual(errors, [], 'and none of it is written down as the server going wrong');
});

test('a phone that hangs up while sending is not written down as the server going wrong', async () => {
  await raw('POST /auth/login HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 500\r\n\r\n{"em', (got, socket) => socket.destroy());
  const socket = net.connect(port, '127.0.0.1', () => { socket.write('POST /auth/login HTTP/1.1\r\nHost: x\r\nContent-Length: 500\r\n\r\n{"em'); setTimeout(() => socket.destroy(), 30); });
  socket.on('error', () => {});
  await pause(150);
  assert.equal(await alive(), 200);
  assert.deepEqual([uncaught, errors], [[], []]);
});

test('when something goes wrong inside the server on a live connection, it is written down and the server goes on', async () => {
  const ws = await open();
  ws.send(follow('users/badann'));
  assert.ok(await until(() => ws.of('snapshot').length === 1));

  // Reading a document fails while a message is handled.
  const { getDocument } = app.db;
  app.db.getDocument = (collection, id) => { if (id === 'broken') throw new Error('the read failed'); return getDocument.call(app.db, collection, id); };
  try {
    ws.send(follow('users/broken'));
    assert.ok(await until(() => errors.length === 1));
    assert.match(String(errors[0][0]), /a message/);
  } finally { app.db.getDocument = getDocument; }
  assert.equal(await alive(), 200);

  // A connection that can't be written to doesn't fail the change, or the other connections.
  const other = await open();
  other.send(follow('users/badann'));
  assert.ok(await until(() => other.of('snapshot').length === 1));
  errors.length = 0;
  const { send } = WebSocket.prototype;
  let broke = 0;
  // (The server's side of a connection is the one that knows its user.)
  WebSocket.prototype.send = function (...args) { if (this.user && !broke++) throw new Error("can't write"); return send.apply(this, args); };
  let changed;
  try {
    changed = await fetch(`${base}/db/users/badann`, { method: 'PATCH', headers: headers(), body: JSON.stringify({ fields: { note: 'y' } }) });
    await until(() => ws.of('snapshot').length + other.of('snapshot').length === 3);
  } finally { WebSocket.prototype.send = send; }
  assert.equal(changed.status, 200, 'the change went through');
  assert.equal(ws.of('snapshot').length + other.of('snapshot').length, 3, 'and the connection that works heard of it');
  assert.equal(errors.length, 1);
  assert.match(String(errors[0][0]), /Couldn't send an update/);
  assert.deepEqual(uncaught, []);
  ws.close(); other.close();
});

test("a connection that can't be set up is closed, so the app tries again", async () => {
  const { listDocuments } = app.db;
  let failed = false;
  app.db.listDocuments = (collection, ...rest) => { if (collection === 'users' && !failed) { failed = true; throw new Error('the read failed'); } return listDocuments.call(app.db, collection, ...rest); };
  const ws = new WebSocket(`${base.replace('http', 'ws')}/realtime?token=${token}`);
  ws.on('error', () => {});
  try {
    const closed = await Promise.race([new Promise((resolve) => ws.once('close', () => resolve('closed'))), pause(3000).then(() => 'left open')]);
    assert.equal(closed, 'closed');
  } finally { app.db.listDocuments = listDocuments; }
  assert.ok(failed);
  assert.equal(errors.length, 1);
  assert.deepEqual(uncaught, []);
  const next = await open();
  next.send(follow('users/badann'));
  assert.ok(await until(() => next.of('snapshot').length === 1), 'the next one works');
  next.close();
});

test('a connection may follow only so many things, and one that stops reading is closed', { timeout: 20_000 }, async () => {
  const ws = await open();
  for (let i = 0; i < 201; i++) ws.send(follow(`cards/made-up-${i}`));
  assert.ok(await until(() => ws.of('snapshot').length + ws.of('error').length === 201));
  assert.deepEqual([ws.of('snapshot').length, ws.of('error').length], [200, 1], 'the 201st is refused');
  ws.send(follow('cards/made-up-7'));
  assert.ok(await until(() => ws.of('snapshot').length === 201), 'one it already follows is sent again');
  ws.close();

  // A big document, asked for again and again by a connection that never reads the answers.
  const big = await fetch(`${base}/db/decks/badann-Big`, { method: 'PUT', headers: headers(), body: JSON.stringify({ data: { filler: 'x'.repeat(1024 * 1024) } }) });
  assert.equal(big.status, 200);
  const closed = await new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(handshake(`/realtime?token=${token}`)));
    socket.pause(); // never reads
    const text = Buffer.from(follow('decks/badann-Big')), mask = Buffer.from([1, 2, 3, 4]);
    const frame = Buffer.concat([Buffer.from([0x81, 0x80 | text.length]), mask, text.map((b, i) => b ^ mask[i % 4])]);
    // (A socket that never reads isn't told the other end closed: writing to it is how it finds out.)
    const asking = setInterval(() => { for (let i = 0; i < 20; i++) socket.write(frame); }, 100);
    const done = (how) => { clearInterval(asking); socket.destroy(); resolve(how); };
    socket.on('error', () => done('closed'));
    setTimeout(() => done('left open'), 8000);
  });
  assert.equal(closed, 'closed', 'the server let go of it');
  assert.equal(await alive(), 200);
  assert.deepEqual(uncaught, []);
});

test("a download the phone walks away from doesn't leave the file open", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'send-file-')), file = path.join(dir, 'big.bin');
  fs.writeFileSync(file, Buffer.alloc(2 * 1024 * 1024, 7));
  const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Length': fs.statSync(req.url === '/gone' ? file : file).size }); sendFile(req.url === '/gone' ? path.join(dir, 'gone.bin') : file, res); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const at = server.address().port, openFiles = () => fs.readdirSync('/dev/fd').length;
  const walkAway = (target) => new Promise((resolve) => {
    const socket = net.connect(at, '127.0.0.1', () => socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\n\r\n`));
    socket.once('data', () => socket.destroy());
    socket.on('error', () => {});
    socket.on('close', resolve);
  });
  try {
    const whole = await fetch(`http://127.0.0.1:${at}/big`);
    assert.equal((await whole.arrayBuffer()).byteLength, 2 * 1024 * 1024, 'a download that is read arrives whole');
    await pause();
    const start = openFiles();
    for (let i = 0; i < 40; i++) await walkAway('/big');
    await pause(150);
    assert.ok(openFiles() <= start + 3, `40 abandoned downloads left ${openFiles() - start} files open`);
    // A file that can't be read ends that answer, not the server.
    await new Promise((resolve) => { const socket = net.connect(at, '127.0.0.1', () => socket.write('GET /gone HTTP/1.1\r\nHost: x\r\n\r\n')); socket.on('error', () => {}); socket.on('close', resolve); socket.resume(); setTimeout(() => socket.destroy(), 500); });
    assert.deepEqual(uncaught, []);
  } finally { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an error nobody caught: a failed promise is written down and the server goes on; anything else stops it', () => {
  const crashes = fileURLToPath(new URL('../src/crashes.js', import.meta.url));
  const run = (body) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { watchForCrashes } from ${JSON.stringify(crashes)}; watchForCrashes(); ${body}`], { encoding: 'utf8', timeout: 10_000 });
  const went = run("Promise.reject(new Error('a push failed')); setTimeout(() => console.log('still here'), 100);");
  assert.equal(went.status, 0);
  assert.match(went.stdout, /still here/);
  assert.match(went.stderr, /A promise failed and nobody handled it:[\s\S]*a push failed/);
  const stopped = run("setTimeout(() => { throw new Error('half made'); }, 10); setTimeout(() => console.log('still here'), 300);");
  assert.equal(stopped.status, 1, 'so the service starts it again');
  assert.doesNotMatch(stopped.stdout, /still here/);
  assert.match(stopped.stderr, /Stopping after an error nobody caught:[\s\S]*half made/);
});
