// What the server writes down for looking into a problem afterwards (src/evidence.js, M0).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from '../src/server.js';
import { census, codeOf, createEvidence, ROOM_FORMAT } from '../src/evidence.js';
import { openDatabase } from '../src/db.js';
import { readEvidence } from '../scripts/evidence.js';

const empty = () => ({ card: { exists: false, defenseMode: false } });
const row = (n = 6) => Array.from({ length: n }, empty);
const card = (n, o = {}) => ({ id: 100 + n, name: `Card ${n}`, type: 'Normal Monster', desc: '', atk: 1000, def: 1000, level: 4, uid: `uid${n}`, exists: true, ...o });
const board = (o = {}) => ({ m1: row(), st: row(7), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...o });
const stored = (from, n = 5) => ({ startedAt: 1, deck: 'Test', mainDeck: Array.from({ length: n }, (_, i) => card(from + i)), extraDeck: [] });
const start = () => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board({ hand: [card(1), card(2)], deckCount: 5 }), guestBoard: board({ deckCount: 5 }), duel: { startedAt: 1, turn: 2, turnPlayer: 'yugi', phase: 'main1', log: [] } });

test('where every copy is', () => {
  const r = start();
  const decks = { host: stored(10), guest: stored(50) };
  const found = census(r, decks);
  assert.equal(found.size, 12);
  assert.deepEqual(found.get('uid1'), [{ id: 101, name: 'Card 1', token: false, at: 'hostBoard.hand' }]);
  assert.deepEqual(found.get('uid10').map((p) => p.at), ['host Deck']);
  // An Xyz material is under its monster; a Token is marked; a card with no uid yet isn't counted.
  const token = card(90, { isToken: true }), xyz = card(91, { xyzMaterials: [card(1)] });
  const field = { ...r, hostBoard: { ...r.hostBoard, hand: [card(2), { id: 5, name: 'No uid' }], m1: [{ card: token }, { card: xyz }, ...row(4)] } };
  const after = census(field, decks);
  assert.deepEqual(after.get('uid1').map((p) => p.at), ['hostBoard.m1 (material)']);
  assert.equal(after.get('uid90')[0].token, true);
  assert.equal(after.size, 14);
  // In two places.
  assert.deepEqual(census({ ...r, hostBoard: { ...r.hostBoard, graveyard: [card(1)] } }, decks).get('uid1').map((p) => p.at), ['hostBoard.hand', 'hostBoard.graveyard']);
});

test('a copy that is lost or doubled is written down once it has lasted, not while a card is on its way', () => {
  let t = 1000;
  const said = [];
  const ev = createEvidence({ db: openDatabase(':memory:'), dataDir: ':memory:', now: () => t, log: { warn: (l) => said.push(l), error: (...a) => said.push(a.join(' ')) } });
  const decks = { host: stored(10), guest: stored(50) };
  const less = { ...decks, host: { ...decks.host, mainDeck: decks.host.mainDeck.slice(1) } };
  let rev = 0;
  const at = (o = {}, duel = {}) => ({ ...start(), ...o, rev: ++rev, duel: { ...start().duel, ...duel } });
  const check = (room, d = decks, by = 'yugi', route = 'update') => { ev.wrote('yugi', null, room, { by, code: 'b56 built-in', route, parts: ['hostBoard.hand'] }); return ev.cards('yugi', room, d); };
  const hand = (...cards) => ({ hostBoard: { ...start().hostBoard, hand: cards } });
  assert.deepEqual(check(at()), []);
  // Taken from the Deck (nowhere for a moment), then put in the hand: nothing.
  t += 500; assert.deepEqual(check(at(), less, 'yugi', 'deck take'), []);
  t += 500; assert.deepEqual(check(at(hand(card(1), card(2), card(10))), less), []);
  // Put back in the Deck (in both for a moment), then out of the hand: nothing.
  t += 500; assert.deepEqual(check(at(hand(card(1), card(2), card(10))), decks, 'yugi', 'deck put'), []);
  t += 500; assert.deepEqual(check(at(), decks), []);
  // A Token comes and goes.
  const token = card(90, { isToken: true });
  t += 500; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, m1: [{ card: token }, ...row(5)] } })), []);
  t += 500; assert.deepEqual(check(at()), []);
  t += 120_000; assert.deepEqual(check(at()), []);

  // Card 1 leaves the hand and goes nowhere. Not said at once...
  t += 500; assert.deepEqual(check(at(hand(card(2))), decks, 'kaiba'), []);
  const lostAt = { t, rev };
  t += 30_000; assert.deepEqual(check(at(hand(card(2)))), []);
  // ...but once it has lasted, with the change it began at.
  t += 31_000;
  const [lost, ...none] = check(at(hand(card(2))));
  assert.deepEqual(none, []);
  assert.deepEqual({ ...lost, since: { ...lost.since } }, { at: t, room: 'yugi', duel: 1, kind: 'lost', uid: 'uid1', id: 101, name: 'Card 1', was: 'hostBoard.hand', why: 'it lasted', rev,
    since: { at: lostAt.t, rev: lostAt.rev, turn: 2, phase: 'main1', by: 'guest', code: 'b56 built-in', route: 'update', parts: ['hostBoard.hand'] } });
  // Said once.
  t += 90_000; assert.deepEqual(check(at(hand(card(2)))), []);
  // It turns up again: a second line says so.
  t += 1000;
  assert.deepEqual(check(at(hand(card(2)), {}), decks).length, 0);
  const back = check(at({ hostBoard: { ...start().hostBoard, hand: [card(2)], graveyard: [card(1)] } }));
  assert.deepEqual(back.map((e) => [e.kind, e.name, e.mended, e.after]), [['lost', 'Card 1', true, t - lostAt.t]]);

  // Doubled, and the turn passes before it is put right: written down at once.
  t += 1000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [card(2)], graveyard: [card(1), card(2)] } })), []);
  t += 1000;
  const twice = check(at({ hostBoard: { ...start().hostBoard, hand: [card(2)], graveyard: [card(1), card(2)] } }, { turn: 3, turnPlayer: 'kaiba' }));
  assert.deepEqual(twice.map((e) => [e.kind, e.name, e.in, e.why]), [['doubled', 'Card 2', ['hostBoard.hand', 'hostBoard.graveyard'], 'the turn passed']]);
  // Lost, and the duel ends or the room closes first.
  t += 1000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [], graveyard: [card(1), card(2)] } }, { turn: 3 })).map((e) => e.mended), [true]);
  t += 1000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [], graveyard: [card(2)] } }, { turn: 3 })), []);
  t += 1000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [], graveyard: [card(2)] } }, { turn: 3, result: { winner: 'yugi' } })).map((e) => [e.name, e.why]), [['Card 1', 'the duel ended']]);
  // Another duel starts its own count: what the last one held isn't missing from it.
  t += 1000; assert.deepEqual(check(at({}, { startedAt: 2 })), []);
  t += 1000; assert.deepEqual(check(at(hand(card(1)), { startedAt: 2 }), decks), []);
  ev.forgetCards('yugi');
  assert.deepEqual(ev.recent.cards.at(-1).why, 'the room closed');
  assert.equal(ev.recent.cards.filter((e) => !e.mended).length, 4);
  assert.equal(said.filter((l) => /^Cards: /.test(l)).length, 4);
  assert.ok(!JSON.stringify(ev.recent.cards).includes('kaiba'), 'no names: host or guest');
});

test("what a phone may say of its code", () => {
  assert.equal(codeOf('b56 2027-01-02T07:56Z'), 'b56 2027-01-02T07:56Z');
  assert.equal(codeOf('b56 built-in'), 'b56 built-in');
  for (const bad of ['', 'x'.repeat(49), 'a\nb', '<script>', 5, null, { a: 1 }]) assert.equal(codeOf(bad), null);
});

async function serve(dataDir = ':memory:') {
  const said = [];
  const app = createServer({ dataDir, log: { log() {}, warn: (...a) => said.push(a.join(' ')), error: (...a) => said.push(a.join(' ')) } });
  const { port } = await app.listen(0, '127.0.0.1');
  const tokens = {};
  const call = async (who, method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(tokens[who] ? { Authorization: `Bearer ${tokens[who]}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  for (const name of ['yugi', 'kaiba']) {
    const { body } = await call(null, 'POST', '/auth/signup', { email: `${name}@example.com`, password: 'secret123' });
    tokens[name] = body.token;
    app.db.putDocument('users', name, { username: name, email: `${name}@example.com` });
  }
  app.db.putDocument('rooms', 'yugi', start());
  app.db.putDocument('duelDecks', 'yugi~yugi', stored(10));
  app.db.putDocument('duelDecks', 'yugi~kaiba', stored(50));
  const patch = (who, fields, _write) => call(who, 'PATCH', '/db/rooms/yugi', { fields, ...(_write ? { _write } : {}) });
  return { app, call, patch, said, room: () => app.db.getDocument('rooms', 'yugi') };
}
let n = 0;
const w = (code) => ({ id: `write-${String(++n).padStart(4, '0')}`, seen: null, app: 2, ...(code === undefined ? {} : { code }) });

test('every change: who made it, with which code, and what it changed; the room says its format', async () => {
  const { app, call, patch, room } = await serve();
  try {
    assert.equal((await patch('yugi', { 'duel.phase': 'battle' }, w('b56 2027-01-02T07:56Z'))).status, 200);
    assert.equal(room().v, ROOM_FORMAT);
    // The name comes from the account, whatever the phone writes; a code that isn't plain is dropped.
    assert.equal((await patch('kaiba', { 'guestBoard.lifePoints': 7000, 'duel.by': 'yugi' }, w('<b>'))).status, 200);
    // An app from before codes; a phone that writes the format itself.
    assert.equal((await patch('kaiba', { 'guestBoard.lifePoints': 6000, v: 99 })).status, 200);
    assert.equal(room().v, ROOM_FORMAT);
    // A screen saying it is still there changes nothing worth a line.
    assert.equal((await patch('yugi', { lastSeen: 1798880000000 }, w('b56 built-in'))).status, 200);
    const rows = app.evidence.writesOf('yugi').reverse();
    assert.deepEqual(rows.map((r) => [r.who, r.role, r.code, r.route, r.rev]), [['yugi', 'host', 'b56 2027-01-02T07:56Z', 'update', 1], ['kaiba', 'guest', null, 'update', 2], ['kaiba', 'guest', null, 'update', 3]]);
    assert.ok(rows[0].parts.includes('duel.phase'));
    assert.ok(rows[1].parts.includes('guestBoard.lifePoints'));
    assert.ok(rows.every((r) => Number.isInteger(r.at)));
    // Not something a phone can read or write.
    assert.notEqual((await call('yugi', 'GET', '/db/room_writes/yugi')).body.exists, true);
    // A deleted account takes its lines with it.
    app.evidence.forgetPlayer('kaiba', []);
    assert.deepEqual(app.evidence.writesOf('yugi').map((r) => r.who), ['yugi']);
  } finally { await app.close(); }
});

test('over the network: the change that loses a card still goes through, and is written down when the turn passes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  const { app, patch, said, room } = await serve(dir);
  try {
    // The first change is what later ones are compared with.
    assert.equal((await patch('yugi', { 'duel.phase': 'battle' }, w('b56 built-in'))).status, 200);
    // Card 1 leaves the hand and goes nowhere.
    assert.equal((await patch('yugi', { 'hostBoard.hand': [room().hostBoard.hand[1]] }, w('b56 built-in'))).status, 200);
    assert.equal(room().hostBoard.hand.length, 1, 'nothing is refused');
    const lostRev = room().rev;
    assert.deepEqual(app.evidence.recent.cards, []);
    assert.equal((await patch('yugi', { 'duel.turn': 3, 'duel.turnPlayer': 'kaiba', 'duel.phase': 'draw' }, w('b56 built-in'))).status, 200);
    const found = app.evidence.recent.cards;
    assert.deepEqual(found.map((c) => [c.kind, c.name, c.was, c.why, c.since.rev, c.since.by, c.since.code, c.since.route]), [['lost', 'Card 1', 'hostBoard.hand', 'the turn passed', lostRev, 'host', 'b56 built-in', 'update']]);
    assert.ok(found[0].since.parts.includes('hostBoard.hand'));
    assert.equal(said.filter((l) => /^Cards: /.test(l)).length, 1);
    // On disk, and read back by the script.
    const read = readEvidence({ dataDir: dir, room: 'yugi' });
    assert.deepEqual(read.cards.map((c) => c.name), ['Card 1']);
    assert.equal(read.writes.length, 3);
    assert.deepEqual(readEvidence({ dataDir: dir, room: 'someone-else' }).cards, []);
  } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an error that was no answer to a request is written down with the room, who and their code', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  const { app, patch, call, room } = await serve(dir);
  const was = console.error; console.error = () => {};
  try {
    assert.equal((await patch('kaiba', { 'duel.phase': 'battle' }, w('b55 built-in'))).status, 200);
    // A room a card rule throws on.
    app.db.putDocument('rooms', 'yugi', { ...room(), duel: { ...room().duel, locks: 5 } });
    assert.equal((await patch('kaiba', { 'duel.phase': 'main2' }, w('b55 built-in'))).status, 500);
    // Refusals and missing things are answers, not errors.
    assert.equal((await call('kaiba', 'GET', '/db/rooms/nobody')).status, 200);
    assert.equal((await call(null, 'GET', '/db/rooms/yugi')).status, 401);
    // The surrender goes through, and says which rule failed.
    assert.equal((await patch('kaiba', { 'duel.surrender': 'kaiba' }, w('b55 built-in'))).status, 200);
    assert.equal(room().duel.result.winner, 'yugi');
    const errors = app.evidence.recent.errors;
    assert.deepEqual(errors.map((e) => [e.where, e.room, e.by, e.code]), [['PATCH /db/rooms', 'yugi', 'guest', 'b55 built-in'], ['card rules, on a surrender', 'yugi', 'guest', 'b55 built-in']]);
    assert.match(errors[0].message, /some is not a function/);
    assert.ok(errors[0].stack.length > 1 && errors[0].stack.every((l) => !l.includes(os.homedir())), 'the stack, without this computer\'s folders');
    assert.ok(!JSON.stringify(errors).includes('kaiba'));
    assert.deepEqual(readEvidence({ dataDir: dir }).errors.map((e) => e.where), errors.map((e) => e.where));
  } finally { console.error = was; await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the files are turned over when they grow, and a folder that cannot be written stops nothing', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  const { app } = await serve(dir);
  try {
    fs.writeFileSync(path.join(dir, 'server-errors.jsonl'), `${'x'.repeat(2 * 1024 * 1024 + 10)}\n`);
    app.evidence.error(new Error('one more'), { where: 'test' });
    assert.ok(fs.statSync(path.join(dir, 'server-errors.jsonl.1')).size > 2 * 1024 * 1024);
    assert.match(fs.readFileSync(path.join(dir, 'server-errors.jsonl'), 'utf8'), /one more/);
    fs.rmSync(path.join(dir, 'server-errors.jsonl'));
    fs.mkdirSync(path.join(dir, 'server-errors.jsonl'));
    assert.ok(app.evidence.error(new Error('nowhere to write'), { where: 'test' }), 'still kept in memory');
    assert.equal(app.evidence.error(undefined).message, 'undefined');
  } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('an error nobody caught is written down before the server stops', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  try {
    const url = (f) => JSON.stringify(new URL(f, import.meta.url).href);
    const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
      import { watchForCrashes } from ${url('../src/crashes.js')};
      import { openDatabase } from ${url('../src/db.js')};
      import { createEvidence } from ${url('../src/evidence.js')};
      const evidence = createEvidence({ db: openDatabase(':memory:'), dataDir: ${JSON.stringify(dir)} });
      watchForCrashes(process, { error() {} }, (err, where) => evidence.error(err, { where }));
      setTimeout(() => { throw new Error('nobody caught this'); }, 5);
      setTimeout(() => {}, 5000);
    `], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    const [entry] = readEvidence({ dataDir: dir }).errors;
    assert.deepEqual([entry.where, entry.message], ['an error nobody caught: the server stopped', 'nobody caught this']);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
