// What the server writes down for looking into a problem afterwards (src/evidence.js, M0).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from '../src/server.js';
import { census, codeOf, createEvidence, withoutFolders, KEEP_WRITES_MS, ROOM_FORMAT } from '../src/evidence.js';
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
  // The Extra Deck is counted too.
  const extra = census(r, { ...decks, guest: { ...decks.guest, extraDeck: [card(70), card(1)] } });
  assert.deepEqual(extra.get('uid70').map((p) => p.at), ['guest Extra Deck']);
  assert.deepEqual(extra.get('uid1').map((p) => p.at), ['hostBoard.hand', 'guest Extra Deck']);
});

test('another duel beginning, and a player who left the server: what had lasted is written down, and their rooms go', () => {
  let t = 1000, rev = 0;
  const db = openDatabase(':memory:');
  const ev = createEvidence({ db, dataDir: ':memory:', now: () => t, log: {} });
  const decks = { host: stored(10), guest: stored(50) };
  const at = (hand, duel = {}) => ({ ...start(), hostBoard: { ...start().hostBoard, hand }, rev: ++rev, duel: { ...start().duel, ...duel } });
  assert.deepEqual(ev.cards('yugi', at([card(1), card(2)]), decks), []);
  t += 1000; assert.deepEqual(ev.cards('yugi', at([card(2)]), decks), []);
  // A minute on, with nothing saved in between, the next duel begins: the loss is written down with the duel it was in.
  t += 61_000;
  assert.deepEqual(ev.cards('yugi', at([card(1), card(2)], { startedAt: 2 }), decks).map((e) => [e.name, e.kind, e.why, e.duel]), [['Card 1', 'lost', 'the duel ended', 1]]);
  // The rooms an account took with it are named by the server: their lines go as well.
  ev.wrote('kaiba', null, { host: 'kaiba', opponent: 'joey', rev: 1 }, { by: 'joey', route: 'update', parts: ['duel.phase'] });
  ev.wrote('mai', null, { host: 'mai', opponent: 'joey', rev: 1 }, { by: 'joey', route: 'update', parts: ['duel.phase'] });
  ev.forgetPlayer('tea', ['kaiba']);
  assert.deepEqual([ev.writesOf('kaiba').length, ev.writesOf('mai').length], [0, 1]);
  db.close();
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
  // A result is no reason by itself (a card may be on its way when the other player surrenders)...
  t += 1000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [], graveyard: [card(2)] } }, { turn: 3, result: { winner: 'yugi' } })), []);
  // ...it is written down when it has lasted, as in a duel still going.
  t += 61_000; assert.deepEqual(check(at({ hostBoard: { ...start().hostBoard, hand: [], graveyard: [card(2)] } }, { turn: 3, result: { winner: 'yugi' } })).map((e) => [e.name, e.why]), [['Card 1', 'it lasted']]);
  // Another duel starts its own count: what the last one held isn't missing from it.
  t += 1000; assert.deepEqual(check(at({}, { startedAt: 2 })), []);
  // A card on its way when the room closes is dropped; one that has lasted is written down.
  t += 1000; assert.deepEqual(check(at(hand(card(1)), { startedAt: 2 }), decks), []);
  ev.forgetCards('yugi');
  assert.equal(ev.recent.cards.filter((e) => !e.mended).length, 3);
  t += 1000; assert.deepEqual(check(at({}, { startedAt: 3 })), []);
  t += 1000; assert.deepEqual(check(at(hand(card(1)), { startedAt: 3 }), decks), []);
  t += 61_000;
  ev.forgetCards('yugi');
  assert.deepEqual(ev.recent.cards.at(-1).why, 'the room closed');
  assert.equal(ev.recent.cards.filter((e) => !e.mended).length, 4);
  assert.equal(said.filter((l) => /^Cards: /.test(l)).length, 4);
  assert.ok(!JSON.stringify(ev.recent.cards).includes('kaiba'), 'no names: host or guest');
});

test('a card the screen holds while it asks something, a player leaving, and the first look at a duel', () => {
  let t = 1000, rev = 0;
  const ev = createEvidence({ db: openDatabase(':memory:'), dataDir: ':memory:', now: () => t, log: {} });
  const decks = { host: stored(10), guest: stored(50) };
  const less = { ...decks, host: { ...decks.host, mainDeck: decks.host.mainDeck.slice(1) } };
  const at = (o = {}, duel = {}) => ({ ...start(), ...o, rev: ++rev, duel: { ...start().duel, ...duel } });
  const check = (room, d = decks, route = 'update', parts = ['hostBoard.hand']) => { ev.wrote('yugi', null, room, { by: 'yugi', code: 'b56 built-in', route, parts }); return ev.cards('yugi', room, d); };
  const hand = (...cards) => ({ hostBoard: { ...start().hostBoard, hand: cards } });
  assert.deepEqual(check(at()), []);
  // Taken from the Deck, and the screen asks where to put it: over a minute, with the room saved meanwhile.
  t += 500; assert.deepEqual(check(at(), less, 'deck take'), []);
  t += 70_000; assert.deepEqual(check(at(), less, 'update', ['duel.log']), []);
  t += 5_000; assert.deepEqual(check(at(hand(card(1), card(2), card(10))), less), []);
  // Taken and never put down: said when the turn passes.
  t += 500; assert.deepEqual(check(at(hand(card(1), card(2), card(10))), { ...less, host: { ...less.host, mainDeck: less.host.mainDeck.slice(1) } }, 'deck take'), []);
  t += 70_000; assert.deepEqual(check(at(hand(card(1), card(2), card(10))), { ...less, host: { ...less.host, mainDeck: less.host.mainDeck.slice(1) } }, 'update', ['duel.turn'])
    .map((e) => [e.name, e.why, e.since.route]), []);
  t += 500;
  assert.deepEqual(check(at(hand(card(1), card(2), card(10)), { turn: 3 }), { ...less, host: { ...less.host, mainDeck: less.host.mainDeck.slice(1) } }, 'update', ['duel.turn'])
    .map((e) => [e.name, e.why, e.since.route]), [['Card 11', 'the turn passed', 'deck take']]);
  // The guest leaves with a card on its way: the count starts again, and nothing is said of it.
  t += 500; assert.deepEqual(check(at(hand(card(1), card(2)), { turn: 3 }), decks).map((e) => [e.name, e.mended]), [['Card 11', true]]);
  const before = ev.recent.cards.length;
  t += 500; assert.deepEqual(check(at(hand(card(2)), { turn: 3 }), decks), []);
  t += 500; assert.deepEqual(check(at({ ...hand(card(2)), opponent: null }, { turn: 3 }), decks), []);
  assert.equal(ev.recent.cards.length, before);

  // The server starts again in the middle of a duel (or a duel begins with a card in two places):
  // what is wrong at the first look is written down without naming a change for it.
  const again = createEvidence({ db: openDatabase(':memory:'), dataDir: ':memory:', now: () => t, log: {} });
  const twice = at({ hostBoard: { ...start().hostBoard, hand: [card(1), card(2)], graveyard: [card(2)] } }, { turn: 5 });
  again.wrote('yugi', null, twice, { by: 'kaiba', code: 'b56 built-in', route: 'update', parts: ['duel.phase'] });
  assert.deepEqual(again.cards('yugi', twice, decks), []);
  t += 61_000;
  const [line] = again.cards('yugi', { ...twice, rev: ++rev }, decks);
  assert.deepEqual([line.kind, line.name, line.why], ['doubled', 'Card 2', 'it lasted']);
  assert.deepEqual([line.since.by, line.since.route, line.since.parts, line.since.unknown], [null, null, [], 'already so when the server first looked']);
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
  app.base = `http://127.0.0.1:${port}`;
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

test('the other requests that change a room are written down under the player who asked, each by its name', async () => {
  const { app, call, room } = await serve();
  try {
    app.db.putDocument('users', 'joey', { username: 'joey', email: 'joey@example.com' });
    const joey = (await call(null, 'POST', '/auth/signup', { email: 'joey@example.com', password: 'secret123' })).body.token;
    const as = async (token, method, url, body) => { const r = await fetch(`${app.base}${url}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }); return r.status; };
    // Joining: not yet a player of the room, so the rules see no writer, but the line names them.
    app.db.putDocument('rooms', 'yugi', { ...room(), opponent: null, duel: null });
    assert.equal(await as(joey, 'PATCH', '/db/rooms/yugi', { fields: { opponent: 'joey' }, _write: w('b56 built-in') }), 200);
    assert.deepEqual(app.evidence.writesOf('yugi', 1).map((r) => [r.who, r.role, r.code, r.route]), [['joey', 'guest', 'b56 built-in', 'update']]);
    app.db.putDocument('rooms', 'yugi', { ...start(), rev: room().rev });
    assert.equal((await call('kaiba', 'POST', '/duel/draw', { host: 'yugi', username: 'kaiba', action: 'offer' })).status, 200);
    assert.equal((await call('yugi', 'POST', '/duel/draw', { host: 'yugi', username: 'yugi', action: 'decline' })).status, 200);
    assert.equal((await call('kaiba', 'POST', '/duel/nudge', { host: 'yugi', username: 'kaiba' })).status, 200);
    assert.equal((await call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'kaiba' }, _write: w('b56 built-in') })).status, 200);
    assert.equal((await call('kaiba', 'POST', '/duel/rematch', { host: 'yugi', username: 'kaiba' })).status, 200);
    const rows = app.evidence.writesOf('yugi', 5).reverse().map((r) => [r.who, r.role, r.route]);
    assert.deepEqual(rows, [['kaiba', 'guest', 'draw offer'], ['yugi', 'host', 'draw offer'], ['kaiba', 'guest', 'nudge'], ['kaiba', 'guest', 'update'], ['kaiba', 'guest', 'rematch']]);
  } finally { await app.close(); }
});

test('what is kept of a change is bounded, and read in the order it was written', () => {
  let t = 1_000_000;
  const db = openDatabase(':memory:');
  const ev = createEvidence({ db, dataDir: ':memory:', now: () => t, log: {} });
  // A phone chooses the names of the parts it writes: only plain ones are kept, and not many.
  const junk = Array.from({ length: 60 }, (_, i) => `junk.${i} ${'x y '.repeat(5000)}`);
  ev.wrote('yugi', null, { host: 'yugi', rev: 1 }, { by: 'yugi', route: 'update', parts: ['duel.phase', ...junk, 'hostBoard.hand'] });
  assert.deepEqual(ev.writesOf('yugi')[0].parts, ['duel.phase', '?', 'hostBoard.hand']);
  ev.wrote('yugi', null, { host: 'yugi', rev: 2 }, { by: 'yugi', route: 'update', parts: Array.from({ length: 90 }, (_, i) => `part${i}`) });
  assert.equal(ev.writesOf('yugi')[0].parts.length, 41);
  assert.equal(ev.writesOf('yugi')[0].parts.at(-1), '+50');
  assert.ok(db.raw.prepare('SELECT max(length(parts)) AS n FROM room_writes').get().n < 2500);
  // The host leaves and opens the room again: it starts at 1 again, and its changes are still the latest.
  for (let rev = 3; rev <= 50; rev += 1) ev.wrote('yugi', null, { host: 'yugi', rev }, { by: 'yugi', route: 'old', parts: ['duel.phase'] });
  ev.forgetCards('yugi');
  for (let rev = 1; rev <= 5; rev += 1) { t += 1000; ev.wrote('yugi', null, { host: 'yugi', rev }, { by: 'yugi', route: 'new', parts: ['duel.phase'] }); }
  assert.deepEqual(ev.writesOf('yugi', 5).map((r) => [r.route, r.rev]), [['new', 5], ['new', 4], ['new', 3], ['new', 2], ['new', 1]]);
  // Old lines go.
  t += KEEP_WRITES_MS + 3600_001;
  ev.wrote('kaiba', null, { host: 'kaiba', rev: 1 }, { by: 'kaiba', route: 'update', parts: ['duel.phase'] });
  assert.deepEqual(ev.writesOf('yugi'), []);
  // Finding a player's lines does not read the whole table.
  assert.match(db.raw.prepare('EXPLAIN QUERY PLAN DELETE FROM room_writes WHERE who = ?').all('yugi').map((r) => r.detail).join(' '), /room_writes_who/);
  db.close();
});

test('a deleted account leaves nothing: its lines, its rooms (closed ones too), in the table and in both files', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  let t = 1000;
  const db = openDatabase(':memory:');
  try {
    const ev = createEvidence({ db, dataDir: dir, now: () => t, log: {} });
    const lose = (room) => {
      const r = { ...start(), host: room.split('~')[0], rev: 1 };
      ev.cards(room, r, {});
      t += 1000; ev.cards(room, { ...r, rev: 2, hostBoard: { ...r.hostBoard, hand: [card(2)] } }, {});
      t += 61_000; ev.cards(room, { ...r, rev: 3, hostBoard: { ...r.hostBoard, hand: [card(2)] } }, {});
    };
    for (const room of ['yugi', 'yugi~2', 'yugioh', 'y_gi', 'kaiba']) {
      ev.wrote(room, null, { host: room.split('~')[0], opponent: 'joey', rev: 1 }, { by: 'joey', route: 'update', parts: ['duel.phase'] });
      lose(room);
      ev.error(new Error('broke'), { where: 'PATCH /db/rooms', room, who: 'joey' });
    }
    ev.wrote('kaiba', null, { host: 'kaiba', opponent: 'yugi', rev: 2 }, { by: 'yugi', route: 'update', parts: ['duel.phase'] });
    // An older copy of a file, and a line that is not JSON.
    fs.copyFileSync(path.join(dir, 'card-problems.jsonl'), path.join(dir, 'card-problems.jsonl.1'));
    fs.appendFileSync(path.join(dir, 'server-errors.jsonl'), 'not json\n');
    // yugi closed both rooms before deleting the account: none is listed.
    ev.forgetPlayer('yugi', []);
    const left = db.raw.prepare('SELECT room, who FROM room_writes ORDER BY rowid').all().map((r) => `${r.room}:${r.who}`);
    assert.deepEqual(left, ['yugioh:joey', 'y_gi:joey', 'kaiba:joey']);
    for (const f of ['card-problems.jsonl', 'card-problems.jsonl.1', 'server-errors.jsonl']) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.ok(!/"room":"yugi(~2)?"/.test(text), `${f} still names the room`);
      for (const other of ['yugioh', 'y_gi', 'kaiba']) assert.ok(text.includes(`"room":"${other}"`), `${f} keeps ${other}`);
    }
    assert.ok(fs.readFileSync(path.join(dir, 'server-errors.jsonl'), 'utf8').includes('not json'));
    assert.deepEqual([...new Set(ev.recent.cards.map((e) => e.room))], ['yugioh', 'y_gi', 'kaiba']);
    assert.deepEqual([...new Set(ev.recent.errors.map((e) => e.room))], ['yugioh', 'y_gi', 'kaiba']);
    // A name with the letters a pattern gives a meaning to.
    ev.wrote('a*b~2', null, { host: 'a*b', rev: 1 }, { by: 'joey', route: 'update', parts: ['duel.phase'] });
    ev.wrote('axxb~2', null, { host: 'axxb', rev: 1 }, { by: 'joey', route: 'update', parts: ['duel.phase'] });
    ev.forgetPlayer('a*b', []);
    assert.deepEqual(ev.writesOf('a*b~2'), []);
    assert.equal(ev.writesOf('axxb~2').length, 1);
    ev.forgetPlayer('', []); ev.forgetPlayer(null, []);
    assert.equal(ev.writesOf('kaiba').length, 1);
  } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('over the network: closing a room keeps its lines for a while; deleting the account takes them', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-'));
  const { app, call, patch } = await serve(dir);
  try {
    assert.equal((await patch('kaiba', { 'duel.phase': 'battle' }, w('b55 built-in'))).status, 200);
    // A request that says no code is written down with the code of that player's last change.
    assert.equal((await call('kaiba', 'POST', '/duel/draw', { host: 'yugi', username: 'kaiba', action: 'offer' })).status, 200);
    assert.deepEqual(app.evidence.writesOf('yugi', 1).map((r) => [r.who, r.route, r.code]), [['kaiba', 'draw offer', 'b55 built-in']]);
    app.evidence.error(new Error('broke'), { where: 'test', room: 'yugi', who: 'kaiba' });
    assert.equal((await call('yugi', 'DELETE', '/db/rooms/yugi')).status, 200);
    assert.equal(app.evidence.writesOf('yugi').length, 2, 'a problem is often looked into after the room has closed');
    assert.equal((await call('yugi', 'DELETE', '/db/users/yugi')).status, 200);
    assert.deepEqual(app.evidence.writesOf('yugi'), []);
    assert.ok(!fs.readFileSync(path.join(dir, 'server-errors.jsonl'), 'utf8').includes('"room":"yugi"'));
    assert.deepEqual(app.evidence.recent.errors, []);
  } finally { await app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("an error's stack and message are kept without this computer's folders", () => {
  const at = { root: '/home/alan/yugioh-server', home: '/home/alan' };
  assert.equal(withoutFolders('at save (file:///home/alan/yugioh-server/src/writes.js:10:5)', at), 'at save (src/writes.js:10:5)');
  assert.equal(withoutFolders('at file:///home/alan/yugioh-server/src/server.js:1:1', at), 'at src/server.js:1:1');
  assert.equal(withoutFolders('at Module._compile (/home/alan/yugioh-server/node_modules/ws/lib/x.js:1:1)', at), 'at Module._compile (node_modules/ws/lib/x.js:1:1)');
  assert.equal(withoutFolders("ENOENT: no such file or directory, open '/home/alan/other/mail.json'", at), "ENOENT: no such file or directory, open '~/other/mail.json'");
  assert.equal(withoutFolders('at run (node:internal/process/task_queues:105:5)', at), 'at run (node:internal/process/task_queues:105:5)');
  assert.equal(withoutFolders('x /home/alan/a', { root: '/', home: '' }), 'x /home/alan/a');
  // As the server uses it: its own frames start at src/.
  const ev = createEvidence({ db: openDatabase(':memory:'), dataDir: ':memory:', log: {} });
  const e = ev.error(new Error(`could not read ${path.join(os.homedir(), 'secret', 'mail.json')}`), { where: 'test' });
  assert.ok(!JSON.stringify(e).includes(os.homedir()), 'no home folder');
  assert.ok(e.stack.some((l) => /\(?test\/evidence\.test\.js:\d+/.test(l) && !l.includes('file://')), e.stack.join(' | '));
});

test('a change that cannot be written down stops nothing, unless the database undid the whole move', () => {
  const said = [];
  const db = openDatabase(':memory:');
  const ev = createEvidence({ db, dataDir: ':memory:', log: { error: (...a) => said.push(a.join(' ')) } });
  db.raw.exec('DROP TABLE room_writes');
  // Outside a transaction, and inside one that is still open afterwards: the move goes on.
  ev.wrote('yugi', null, { host: 'yugi', rev: 1 }, { by: 'yugi', parts: ['duel.phase'] });
  db.transaction(() => { ev.wrote('yugi', null, { host: 'yugi', rev: 2 }, { by: 'yugi', parts: ['duel.phase'] }); db.putDocument('rooms', 'yugi', { host: 'yugi', rev: 2 }); });
  assert.equal(db.getDocument('rooms', 'yugi').rev, 2);
  assert.equal(said.length, 2);
  // SQLite ended the transaction by itself (as on a full disk): the caller hears of it.
  assert.throws(() => db.transaction(() => {
    const real = db.raw.prepare;
    db.raw.exec('ROLLBACK');
    ev.wrote('yugi', null, { host: 'yugi', rev: 3 }, { by: 'yugi', parts: ['duel.phase'] });
    db.putDocument('rooms', 'yugi', { host: 'yugi', rev: 3 });
    return real;
  }));
  db.close();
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
      Promise.reject(new Error('a promise failed'));
      setTimeout(() => { throw new Error('nobody caught this'); }, 50);
      setTimeout(() => {}, 5000);
    `], { encoding: 'utf8' });
    assert.equal(run.status, 1, run.stderr);
    // A promise that failed is written down and the server goes on; the other stops it.
    assert.deepEqual(readEvidence({ dataDir: dir }).errors.map((e) => [e.where, e.message]), [['a promise nobody handled', 'a promise failed'], ['an error nobody caught: the server stopped', 'nobody caught this']]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
