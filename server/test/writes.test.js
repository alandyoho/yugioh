import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { openDatabase } from '../src/db.js';
import { createWrites, reverts, undoes, writtenParts, KEEP_ACTIONS_MS } from '../src/writes.js';
import { applyRoomRules } from '../src/rules.js';

const mon = (uid, o = {}) => ({ id: 7, name: 'Skull', type: 'Normal Monster', desc: '', atk: 2500, def: 1200, exists: true, uid, ...o });
const empty = { card: { exists: false, defenseMode: false } };
const row = (o = {}) => [0, 1, 2, 3, 4, 5].map((i) => o[i] || empty);
const board = (o = {}) => ({ m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...o });
const room = (o = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 2, phase: 'main1' }, ...o });
const quiet = { log() {}, warn() {}, error() {} };
const setup = () => { let at = 1_000_000; const db = openDatabase(':memory:'); const w = createWrites({ db, now: () => at, log: quiet }); return { db, w, tick: (ms) => { at += ms; } }; };
const change = (r, fields) => { const out = structuredClone(r); for (const [k, v] of Object.entries(fields)) { const [a, b] = k.split('.'); if (b) out[a][b] = v; else out[a] = v; } return out; };

test('every change gives the room the next number', () => {
  const { w } = setup();
  let r = w.save('yugi', null, room(), {});
  assert.equal(r.rev, 1);
  r = w.save('yugi', r, { ...r, rev: 900 }, { by: 'yugi' });
  assert.equal(r.rev, 2, 'not the number an app writes');
});

test('two players changing one zone at once: noted; different zones, or one after seeing the other: not', () => {
  const { w } = setup();
  let r = w.save('yugi', null, room({ hostBoard: board({ m1: row({ 1: mon('a'), 2: mon('b') }) }) }), {});
  const send = (by, fields, seen) => { r = w.save('yugi', r, change(r, fields), { by, fields, seen, app: 2 }); };
  const seen = r.rev;
  send('kaiba', { 'hostBoard.m1': row({ 1: mon('a') }) }, seen); // Kaiba destroys b
  send('yugi', { 'hostBoard.hand': [mon('c')] }, seen);
  assert.equal(w.conflicts.length, 0);
  send('yugi', { 'hostBoard.m1': row({ 1: mon('a', { defensePosition: true }), 2: mon('b') }) }, seen); // Yugi still has b
  assert.equal(w.conflicts.length, 1);
  assert.deepEqual([w.conflicts[0].by, w.conflicts[0].changedBy, w.conflicts[0].outdated, w.conflicts[0].reverts], ['host', ['guest'], ['hostBoard.m1'], ['hostBoard.m1']]);
  assert.doesNotMatch(JSON.stringify(w.conflicts), /yugi|kaiba|Skull/, 'no names or cards');
  send('kaiba', { 'hostBoard.m1': row({ 1: mon('a') }) }, r.rev);
  assert.equal(w.conflicts.length, 1);
});

test("a player's own changes, one right after another, aren't conflicts", () => {
  const { w } = setup();
  let r = w.save('yugi', null, room(), {});
  const seen = r.rev;
  for (const fields of [{ 'hostBoard.m1': row({ 1: mon('a') }) }, { 'hostBoard.m1': row({ 1: mon('a'), 2: mon('b') }) }, { 'duel.phase': 'battle' }, { 'duel.phase': 'main2' }]) r = w.save('yugi', r, change(r, fields), { by: 'yugi', fields, seen });
  assert.equal(w.conflicts.length, 0);
});

test('an effect that started on an older room is noted even when the screen has seen the new one', () => {
  const { w, tick } = setup();
  let r = w.save('yugi', null, room({ hostBoard: board({ hand: [mon('a'), mon('b')] }) }), {});
  const hit = { 'hostBoard.hand': [mon('b')], 'hostBoard.graveyard': [mon('a')] };
  r = w.save('yugi', r, change(r, hit), { by: 'kaiba', fields: hit, seen: r.rev });
  const stale = { 'hostBoard.hand': [mon('a')] };
  w.save('yugi', r, change(r, stale), { by: 'yugi', fields: stale, seen: r.rev });
  assert.deepEqual(w.conflicts.map((c) => [c.outdated, c.reverts]), [[[], ['hostBoard.hand']]]);
  tick(10 * 60_000);
  w.save('yugi', r, change(r, stale), { by: 'yugi', fields: stale, seen: r.rev });
  assert.equal(w.conflicts.length, 1, 'a card that comes back later is just a card coming back');
});

test('what counts as putting something back', () => {
  assert.equal(reverts('hostBoard.m1', row({ 1: mon('a') }), row(), row({ 1: mon('a') })), true);
  assert.equal(reverts('hostBoard.m1', row({ 1: mon('a') }), row(), row({ 2: mon('c') })), false);
  assert.equal(reverts('hostBoard.hand', [mon('a')], [], [mon('a')]), true);
  assert.equal(reverts('hostBoard.hand', [], [mon('a')], []), false, 'it was played');
  assert.equal(reverts('hostBoard.m1', row(), row({ 1: mon('a') }), row()), false, 'it was destroyed');
  assert.equal(reverts('duel.phase', 'main1', 'battle', 'main1'), false);
  assert.deepEqual(writtenParts({ 'duel.log': { __op: 'arrayUnion', values: [] }, lastSeen: { __op: 'serverTimestamp' }, 'hostBoard.m1': [], 'duel.pendingAttack.status': 'x' }, room()), ['hostBoard.m1', 'duel.pendingAttack']);
});

test('a change is remembered for ten minutes, for the account that made it', () => {
  const { w, tick } = setup();
  w.remember('a@x', 'change-0001', { hand: [1] });
  assert.deepEqual(w.done('a@x', 'change-0001'), { result: { hand: [1] } });
  assert.equal(w.done('b@x', 'change-0001'), null);
  assert.equal(w.done('a@x', null), null);
  tick(KEEP_ACTIONS_MS + 1);
  w.remember('a@x', 'change-0002');
  assert.equal(w.done('a@x', 'change-0001'), null);
});

test('over HTTP: a change or a draw sent twice happens once, and older apps still work', async () => {
  const app = createServer({ dataDir: ':memory:', log: quiet, startBot: () => ({ on() {}, kill() {}, exitCode: 0, killed: true }) });
  const { port } = await app.listen(0, '127.0.0.1');
  const send = async (method, path, body, token) => { const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    const tokens = {};
    for (const name of ['yugi', 'kaiba']) {
      tokens[name] = (await send('POST', '/auth/signup', { email: `${name}@test.local`, password: 'secret123' })).body.token;
      app.db.putDocument('users', name, { username: name, email: `${name}@test.local`, decks: ['d'], friends: [] });
app.db.putDocument('duelDecks', `yugi~${name}`, { startedAt: 5, deck: 'd', extraDeck: [], mainDeck: Array.from({ length: 10 }, (_, i) => ({ id: 100 + i, uid: `${name}${i}`, name: `Card ${i}`, type: 'Normal Monster', atk: 1, def: 1, desc: '' })) });
    }
    app.db.putDocument('rooms', 'yugi', room({ duel: { startedAt: 5, turn: 2, turnPlayer: 'yugi', phase: 'main1', log: [] } }));
    const now = () => app.db.getDocument('rooms', 'yugi');
    const lp = { fields: { 'hostBoard.lifePoints': 7000 }, _write: { id: 'pay-1000-lp', seen: 0, app: 2 } };
    const first = await send('PATCH', '/db/rooms/yugi', lp, tokens.yugi);
    assert.equal(first.status, 200);
    assert.equal(first.body.data.rev, 1);
    await send('PATCH', '/db/rooms/yugi', { fields: { 'hostBoard.lifePoints': 6000 } }, tokens.yugi); // an older app: no _write
    const again = await send('PATCH', '/db/rooms/yugi', lp, tokens.yugi);
    assert.equal(again.status, 200);
    assert.equal(now().hostBoard.lifePoints, 6000, 'not set back to 7000');
    assert.equal(now().rev, 2);

    const before = now().hostBoard.hand.length;
    const mill = { host: 'yugi', username: 'yugi', op: 'mill', count: 2, _write: { id: 'mill-two-cards', seen: 3, app: 2 } };
    const one = await send('POST', '/duel/deck', mill, tokens.yugi), two = await send('POST', '/duel/deck', mill, tokens.yugi);
    assert.equal(one.status, 200);
    assert.deepEqual(two.body, one.body, 'the same answer');
    assert.equal(now().hostBoard.graveyard.length, 2);
    assert.equal(now().hostBoard.hand.length, before);
    // Another account can't reuse the id to skip a change, and a refused change can be sent again.
    assert.equal((await send('PATCH', '/db/rooms/yugi', { fields: { 'guestBoard.lifePoints': 5000 }, _write: { id: 'pay-1000-lp', seen: 0, app: 2 } }, tokens.kaiba)).status, 200);
    assert.equal(now().guestBoard.lifePoints, 5000);
  } finally { await app.close(); }
});

test('a monster that left and came back in one update is a new one', () => {
  const duel = { startedAt: 1, turn: 4, turnPlayer: 'yugi', phase: 'main1', log: [], stays: 1, used: [{ by: 'yugi', key: 'Skull#0@monsters:1', turn: 4, uid: 'a' }] };
  const here = mon('a', { user: 'yugi', stay: 1 });
  const start = room({ duel, hostBoard: board({ m1: row({ 1: here }) }) });
  const write = (card) => applyRoomRules(start, { ...start, hostBoard: board({ m1: row({ 1: card }) }) }, { writer: 'yugi' });
  const same = write({ ...here, defensePosition: true }), back = write({ ...here, arrived: 'x1' });
  assert.equal(same.hostBoard.m1[1].stay, 1);
  assert.equal((same.duel.used || []).length, 1);
  assert.equal(back.hostBoard.m1[1].stay, 2);
  assert.equal((back.duel.used || []).length, 0);
});

test('a card that left the graveyard and properly goes back there is not a conflict', () => {
  const { w } = setup();
  let r = w.save('yugi', null, room({ hostBoard: board({ graveyard: [mon('frog'), mon('b')] }) }), {});
  const send = (fields) => { r = w.save('yugi', r, change(r, fields), { by: 'yugi', fields, seen: r.rev, app: 2 }); };
  // The server's own change (by nobody) is what the notes were about: it Summons the Frog.
  const summon = { 'hostBoard.graveyard': [mon('b')], 'hostBoard.m1': row({ 1: mon('frog') }) };
  r = w.save('yugi', r, change(r, summon), {});
  send({ 'hostBoard.m1': row(), 'hostBoard.graveyard': [mon('b'), mon('frog')] }); // Tributed
  assert.equal(w.conflicts.length, 0);
  // An Xyz material detached.
  r = w.save('yugi', r, change(r, { 'hostBoard.graveyard': [mon('b')], 'hostBoard.m1': row({ 1: mon('xyz', { xyzMaterials: [mon('frog')] }) }) }), {});
  send({ 'hostBoard.m1': row({ 1: mon('xyz', { xyzMaterials: [] }) }), 'hostBoard.graveyard': [mon('b'), mon('frog')] });
  assert.equal(w.conflicts.length, 0);
  // From an older room, the Frog would be on the field and in the graveyard at once.
  r = w.save('yugi', r, change(r, summon), {});
  send({ 'hostBoard.graveyard': [mon('b'), mon('frog')] });
  assert.deepEqual(w.conflicts.map((c) => c.reverts), [['hostBoard.graveyard']]);
});

// As in a real duel: a card in the hand or graveyard says exists: false.
const card = (uid, o) => mon(uid, { exists: false, ...o });

test('Salvage takes Dupe Frog back to the hand, and it is discarded again: not a conflict', () => {
  const { w } = setup();
  let r = w.save('yugi', null, room({ hostBoard: board({ graveyard: [card('dupe'), card('b')] }) }), {});
  r = w.save('yugi', r, change(r, { 'hostBoard.graveyard': [card('b')], 'hostBoard.hand': [card('dupe')] }), {}); // changed further by the server
  const discard = { 'hostBoard.hand': [], 'hostBoard.graveyard': [card('b'), card('dupe')] };
  r = w.save('yugi', r, change(r, discard), { by: 'yugi', fields: discard, seen: r.rev, app: 2 });
  assert.deepEqual(w.conflicts, []);
  // Sent from an older room, it would be in both places.
  r = w.save('yugi', r, change(r, { 'hostBoard.graveyard': [card('b')], 'hostBoard.hand': [card('dupe')], alwaysAsk: {} }), {});
  const stale = { 'hostBoard.graveyard': [card('b'), card('dupe')], 'alwaysAsk.yugi': true };
  w.save('yugi', r, change(r, stale), { by: 'yugi', fields: stale, seen: r.rev, app: 2 });
  assert.deepEqual(w.conflicts.map((c) => [c.reverts, c.sent]), [[['hostBoard.graveyard'], ['hostBoard.graveyard']]]);
});

test('two quick changes to a graveyard: noted only when a card would be lost', () => {
  const run = (second) => {
    const { w } = setup();
    let r = w.save('yugi', null, room({ hostBoard: board({ graveyard: [card('a')] }) }), {});
    const seen = r.rev;
    // The player's own change, which the server marked: not known to them exactly as it is.
    const first = { 'hostBoard.graveyard': [card('a'), card('b')] };
    r = w.save('yugi', r, change(r, { 'hostBoard.graveyard': [card('a'), card('b', { destroyedTurn: 2 })] }), { by: 'yugi', fields: first, seen, app: 2 });
    w.save('yugi', r, change(r, second), { by: 'yugi', fields: second, seen, app: 2 });
    return w.conflicts.map((c) => c.outdated);
  };
  assert.deepEqual(run({ 'hostBoard.graveyard': [card('a'), card('b'), card('c')] }), []);
  assert.deepEqual(run({ 'hostBoard.graveyard': [card('a'), card('c')] }), [['hostBoard.graveyard']], 'b is gone');
  assert.deepEqual(run({ 'hostBoard.graveyard': [card('a')], 'hostBoard.banishedZone': [card('b')] }), [], 'b was banished');
});

test('what an outdated change undoes', () => {
  const next = (o) => room({ hostBoard: board(o) });
  const turned = mon('a', { defensePosition: true });
  assert.equal(undoes('hostBoard.m1', row({ 1: mon('a') }), row({ 1: turned }), row({ 1: mon('a'), 2: mon('b') }), next({ m1: row({ 1: mon('a'), 2: mon('b') }) })), true, 'turned back');
  assert.equal(undoes('hostBoard.m1', row({ 1: mon('a') }), row({ 1: turned }), row({ 1: turned, 2: mon('b') }), next({ m1: row({ 1: turned, 2: mon('b') }) })), false);
  assert.equal(undoes('hostBoard.m1', row(), row({ 1: mon('a') }), row({ 2: mon('b') }), next({ m1: row({ 2: mon('b') }) })), true, 'a is gone');
  assert.equal(undoes('hostBoard.lifePoints', 8000, 7000, 7500, next({})), true);
  assert.equal(undoes('duel.pendingActivation', null, { at: 1 }, { passed: true }, next({})), true);
});
