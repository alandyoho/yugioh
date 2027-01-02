// Surrender always works (M0): a room that a card rule, or anything else on the way to saving it,
// throws on can still be left. Every other write to it fails as before, and saves nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';
import { applyRoomRules } from '../src/rules.js';
import { surrenderAnyway } from '../src/duel.js';
import { reduce, ACTION_TYPES } from '../src/engine/reduce.js';
import { newMatch } from '../src/match.js';

const empty = () => ({ card: { exists: false, defenseMode: false } });
const row = (n = 6) => Array.from({ length: n }, empty);
const board = (o = {}) => ({ m1: row(), st: row(7), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, ...o });
const good = (duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [{ at: 1, text: 'The duel began.' }], ...duel } });
// Rooms no rule gets through. (How a room could come to look like this isn't the point: a rule
// with a mistake in it throws the same way on a room that is fine.)
const BROKEN = {
  'a monster row that is gone': (r) => { r.hostBoard.m1 = null; },
  'a hand that is no list': (r) => { r.guestBoard.hand = { a: 1 }; },
  'locks that are no list': (r) => { r.duel.locks = 5; },
};
const broken = (how, duel) => { const r = good(duel); BROKEN[how](r); return r; };
const quiet = async (fn) => { const was = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = was; } };

test('a rule that throws fails every write but the surrender, which ends the duel', () => quiet(() => {
  for (const how of Object.keys(BROKEN)) {
    const r = broken(how, { pendingChoice: { kind: 'discard', by: 'kaiba', chooser: 'yugi', at: 5, turn: 3 }, pendingAttack: { by: 'yugi', status: 'declared' }, drawOffer: { by: 'kaiba', at: 2 } });
    assert.throws(() => applyRoomRules(r, { ...r, duel: { ...r.duel, phase: 'battle' } }, { writer: 'yugi' }), how);
    const told = [];
    const out = applyRoomRules(r, { ...r, hostBoard: { ...r.hostBoard, lifePoints: 1 }, duel: { ...r.duel, surrender: 'yugi', phase: 'end' } }, { writer: 'yugi', onError: (err, o) => told.push([err instanceof Error, o.surrendered]) });
    assert.deepEqual(out.duel.result, { winner: 'kaiba', loser: 'yugi', reason: 'yugi surrendered' }, how);
    assert.equal(out.duel.log.at(-1).text, 'kaiba wins! yugi surrendered.');
    // Nothing else of that write, and nothing is left waiting.
    assert.deepEqual([out.duel.phase, out.hostBoard.lifePoints, out.duel.pendingChoice, out.duel.pendingAttack, out.duel.drawOffer], ['main1', 8000, null, undefined, undefined], how);
    assert.deepEqual(told, [[true, true]]);
    // The other player's surrender too; and the engine's.
    assert.equal(applyRoomRules(r, { ...r, duel: { ...r.duel, surrender: 'kaiba' } }, { writer: 'kaiba' }).duel.result.winner, 'yugi', how);
    assert.equal(reduce({ room: r, decks: {}, seed: 'ab'.repeat(32), n: 0 }, { type: 'surrender', by: 'kaiba', at: 9 }).state.room.duel.result.winner, 'yugi', how);
  }
}));

test('only your own surrender, of a duel that is going on', () => quiet(() => {
  const r = broken('locks that are no list');
  const write = (surrender, writer, room = r) => () => applyRoomRules(room, { ...room, duel: { ...room.duel, surrender } }, { writer });
  assert.throws(write('kaiba', 'yugi'), "surrendering for the other player");
  assert.throws(write('joey', 'joey'), 'someone who is not playing');
  assert.throws(write(true, 'yugi'));
  const over = broken('locks that are no list', { result: { winner: 'yugi', loser: 'kaiba', reason: 'x' } });
  // A duel that is over keeps its result, whether or not a rule still throws on it.
  try { assert.equal(write('kaiba', 'kaiba', over)().duel.result.winner, 'yugi'); } catch (err) { assert.ok(!(err instanceof assert.AssertionError), err.message); }
  assert.equal(surrenderAnyway(over, { duel: { surrender: 'kaiba' } }, 'kaiba'), null);
  const waiting = { ...r, opponent: '' };
  assert.equal(surrenderAnyway(waiting, { duel: { surrender: 'yugi' } }, 'yugi'), null);
  assert.equal(surrenderAnyway({ host: 'yugi', opponent: 'kaiba' }, { duel: { surrender: 'yugi' } }, 'yugi'), null);
  // Nobody says who is writing: nothing is ended for anyone.
  assert.throws(write('yugi', null));
  assert.equal(surrenderAnyway(r, { duel: { surrender: 'yugi' } }, null), null);
  // A Match: the duel is scored for the other player, as a surrender always is.
  const match = { ...r, match: newMatch() };
  const out = applyRoomRules(match, { ...match, duel: { ...match.duel, surrender: 'yugi' } }, { writer: 'yugi' });
  assert.equal(out.duel.result.winner, 'kaiba');
  assert.deepEqual(out.match.wins, { host: 0, guest: 1 });
  assert.match(out.duel.log.at(-1).text, /Match/);
  // Even a Match nothing can score: the duel still ends.
  const odd = { ...r, match: { wins: 5, over: false } };
  assert.equal(applyRoomRules(odd, { ...odd, duel: { ...odd.duel, surrender: 'yugi' } }, { writer: 'yugi' }).duel.result.winner, 'kaiba');
}));

test('a surrender is your own, in a room with nothing wrong too', () => {
  const r = good();
  const write = (surrender, writer) => applyRoomRules(r, { ...r, duel: { ...r.duel, surrender, phase: 'battle' } }, { writer });
  // Written for the other player: dropped, and the rest of the change stands.
  const forged = write('yugi', 'kaiba');
  assert.deepEqual([forged.duel.result ?? null, forged.duel.surrender ?? null, forged.duel.phase], [null, null, 'battle']);
  assert.equal(write('kaiba', 'kaiba').duel.result.winner, 'yugi');
  // Once a duel is over, its surrender stays whoever writes the room next.
  const over = write('yugi', 'yugi');
  const later = applyRoomRules(over, { ...over, guestBoard: { ...over.guestBoard, lifePoints: 7000 } }, { writer: 'kaiba' });
  assert.deepEqual([later.duel.surrender, later.duel.result.winner], ['yugi', 'kaiba']);
});

test('a room with nothing wrong: the surrender goes through the rules as before', () => {
  const r = good();
  const told = [];
  const out = applyRoomRules(r, { ...r, duel: { ...r.duel, surrender: 'yugi' } }, { writer: 'yugi', onError: () => told.push(1) });
  assert.equal(out.duel.result.winner, 'kaiba');
  assert.equal(told.length, 0);
});

// ---- over the network ----
async function serve(room, engine = null) {
  const errors = [];
  const app = createServer({ dataDir: ':memory:', engine, log: { log() {}, warn() {}, error: (...a) => errors.push(a) } });
  const { port } = await app.listen(0, '127.0.0.1');
  const tokens = {};
  const call = async (who, method, url, body) => {
    const res = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { 'Content-Type': 'application/json', Connection: 'close', ...(tokens[who] ? { Authorization: `Bearer ${tokens[who]}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, body: await res.json() };
  };
  for (const name of ['yugi', 'kaiba', 'joey']) {
    const { body } = await call(null, 'POST', '/auth/signup', { email: `${name}@example.com`, password: 'secret123' });
    tokens[name] = body.token;
    // (kaiba's profile has the email as it was typed once: the same account.)
    app.db.putDocument('users', name, { username: name, email: name === 'kaiba' ? 'Kaiba@Example.com' : `${name}@example.com` });
  }
  app.db.putDocument('rooms', 'yugi', room);
  return { app, call, errors, room: () => app.db.getDocument('rooms', 'yugi') };
}

test('over the network: the phase change fails and saves nothing; the surrender ends the duel', () => quiet(async () => {
  for (const how of Object.keys(BROKEN)) {
    const { app, call, room } = await serve(broken(how));
    try {
      assert.equal((await call('yugi', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.phase': 'battle' } })).status, 500, how);
      assert.equal(room().duel.phase, 'main1');
      // Not for the other player, and not by someone outside the duel.
      assert.notEqual((await call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'yugi' } })).status, 200, how);
      assert.notEqual((await call('joey', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'joey' } })).status, 200, how);
      assert.equal(room().duel.result ?? null, null, how);
      const res = await call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'kaiba', 'duel.phase': 'end' }, _write: { id: 'give-up-01', seen: room().rev ?? 0 } });
      assert.equal(res.status, 200, how);
      assert.deepEqual([room().duel.result.winner, room().duel.phase], ['yugi', 'main1'], how);
      // Sent again because the answer was lost: still one result.
      assert.equal((await call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'kaiba' }, _write: { id: 'give-up-01', seen: 0 } })).status, 200, how);
      assert.equal(room().duel.log.filter((l) => /surrendered/.test(l.text)).length, 1, how);
    } finally { await app.close(); }
  }
}));

test('over the network: something other than a rule throws (what is kept for the replay is damaged)', () => quiet(async () => {
  for (const engine of [null, ACTION_TYPES]) {
    const { app, call, errors, room } = await serve(good(), engine);
    try {
      // The room is fine; what is kept beside it isn't.
      app.db.putDocument('replays', 'yugi', { startedAt: 1, frames: 5 });
      const other = engine
        ? await call('yugi', 'POST', '/duel/action', { host: 'yugi', username: 'yugi', action: { type: 'phase', to: 'battle', turn: 3, phase: 'main1' } })
        : await call('yugi', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.phase': 'battle' } });
      assert.equal(other.status, 500, 'any other write still fails');
      assert.equal(room().duel.phase, 'main1');
      // Not for the other player, nor by someone outside the duel: refused, and nothing ends.
      const forged = engine
        ? [await call('kaiba', 'POST', '/duel/action', { host: 'yugi', username: 'yugi', action: { type: 'surrender' } }), await call('joey', 'POST', '/duel/action', { host: 'yugi', username: 'joey', action: { type: 'surrender' } })]
        : [await call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'yugi' } }), await call('joey', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'yugi' } }), await call('kaiba', 'PUT', '/db/rooms/yugi', { data: { duel: { surrender: 'yugi' } }, merge: true })];
      // (By the old way the other player's write may go through, with the surrender dropped from it.)
      if (engine) assert.ok(forged.every((f) => f.status !== 200), JSON.stringify(forged.map((f) => f.status)));
      else assert.equal(forged[1].status, 403);
      assert.equal(room().duel.result ?? null, null);
      const _write = { id: `give-up-${engine ? 'eng' : 'old'}-1`, seen: room().rev ?? 0 };
      const send = () => (engine
        ? call('yugi', 'POST', '/duel/action', { host: 'yugi', username: 'yugi', action: { type: 'surrender' }, _write })
        : call('yugi', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'yugi' }, _write }));
      const res = await send();
      assert.equal(res.status, 200, JSON.stringify([engine, res.body]));
      assert.equal(room().duel.result.winner, 'kaiba');
      assert.ok(errors.some((e) => /without the usual steps/.test(String(e[0]))), 'and the server says why');
      // Sent again because the answer was lost: the same answer, and still one result.
      const rev = room().rev, again = await send();
      assert.deepEqual([again.status, room().rev], [200, rev]);
      if (engine) assert.deepEqual(again.body, res.body);
      assert.equal(room().duel.log.filter((l) => /surrendered/.test(l.text)).length, 1);
    } finally { await app.close(); }
  }
}));

test('over the network: a whole room set at once (PUT) with a surrender in it, and a healthy room', () => quiet(async () => {
  const { app, call, room } = await serve(broken('locks that are no list'));
  try {
    assert.equal((await call('yugi', 'PUT', '/db/rooms/yugi', { data: { duel: { surrender: 'yugi' } }, merge: true })).status, 200);
    assert.equal(room().duel.result.winner, 'kaiba');
  } finally { await app.close(); }
  const fine = await serve(good());
  try {
    // Nothing is wrong with this room, and the other player still can't give up for you.
    assert.equal((await fine.call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'yugi' } })).status, 200);
    assert.equal(fine.room().duel.result ?? null, null);
    assert.equal((await fine.call('kaiba', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.surrender': 'kaiba' } })).status, 200);
    assert.equal(fine.room().duel.result.winner, 'yugi');
  } finally { await fine.app.close(); }
}));
