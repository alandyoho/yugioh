import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { applyRoomRules } from '../src/rules.js';
import { FINISHED, recordDuel } from '../src/finishedDuels.js';
import { addOlderDuels, duelMoves, FRAMES, HISTORY, historyOf, MOVES } from '../src/duelHistory.js';
import { packMoves, unpackMoves } from '../shared/duel-moves.js';
import { createServer } from '../src/server.js';

const none = () => ({ card: { defenseMode: false, exists: false } });
const mon = (name, extra = {}) => ({ id: 1, name, type: 'Effect Monster', atk: 1000, def: 0, exists: true, set: false, defensePosition: false, card_images: [{ image_url_small: `http://x/${name}.jpg` }], ...extra });
const board = (m = {}, hand = []) => ({ lifePoints: 8000, m1: Array.from({ length: 6 }, (_, i) => m[i] || none()), st: Array.from({ length: 6 }, none), hand, graveyard: [], banishedZone: [] });
const log = (db, room, before, text, fields) => {
  const next = structuredClone({ ...before, ...fields });
  next.duel.log = [...next.duel.log, { at: (next.duel.log.at(-1)?.at || 1000) + 1, text }];
  if (next.duel.result) next.duel.result = { ...next.duel.result };
  recordDuel(db, room, before, next, () => ({ name: 'Frogs' }));
  return next;
};
const start = (db, room = 'ann', startedAt = 500) => {
  const next = applyRoomRules(null, { host: 'ann', opponent: 'bob', hostBoard: board({}, [mon('Ann Secret')]), guestBoard: board({}, [mon('Bob Secret')]) }, {});
  next.duel.startedAt = startedAt;
  recordDuel(db, room, null, next);
  return next;
};
const end = (room, winner = 'ann') => ({ duel: { ...room.duel, turn: 2, result: { winner, reason: 'surrender' } } });

test('a finished duel can be stepped through from each side, without the other hand or face-down cards', () => {
  const db = openDatabase(':memory:');
  let room = start(db);
  room = log(db, 'ann', room, 'ann Set a monster.', { hostBoard: board({ 1: mon('Ann Trap Frog', { set: true, defensePosition: true }) }, []) });
  room = log(db, 'ann', room, 'bob Summoned Kuriboh.', { guestBoard: board({ 2: mon('Kuriboh') }, [mon('Bob Secret')]) });
  log(db, 'ann', room, 'bob surrendered.', end(room));

  assert.deepEqual(historyOf(db, 'ann').map(({ opponent, outcome, turns, deck }) => ({ opponent, outcome, turns, deck })), [{ opponent: 'bob', outcome: 'won', turns: 2, deck: 'Frogs' }]);
  const [{ id, outcome }] = historyOf(db, 'bob');
  assert.equal(outcome, 'lost');
  assert.deepEqual(historyOf(db, 'eve'), []);
  assert.equal(duelMoves(db, id, 'eve'), null);

  const bobs = duelMoves(db, id, 'bob');
  assert.doesNotMatch(JSON.stringify(bobs), /Ann Secret|Ann Trap Frog/);
  assert.equal(bobs.mine, 'guestBoard');
  const frames = unpackMoves(bobs);
  assert.equal(frames.length, bobs.moves);
  assert.deepEqual(frames.at(-3).boards.hostBoard.m1[1], { name: '', set: true, defensePosition: true });
  assert.equal(frames.at(-2).boards.guestBoard.m1[2].name, 'Kuriboh');
  assert.equal(frames.at(-2).boards.guestBoard.cards[0].name, 'Bob Secret');
  const anns = unpackMoves(duelMoves(db, id, 'ann', (name) => ({ desc: `About ${name}`, race: 'Aqua', card_images: [] })));
  assert.equal(anns.at(-1).boards.hostBoard.m1[1].name, 'Ann Trap Frog');
  assert.equal(anns.at(-1).boards.hostBoard.m1[1].desc, 'About Ann Trap Frog');
  assert.deepEqual(anns.at(-1).lines, ['bob surrendered.']);
  assert.equal(db.listDocuments(FRAMES).length, 0, 'the frames of the duel being played are gone');
});

test("two rooms of one host don't mix, and an unfinished duel's moves don't reach the next one", () => {
  const db = openDatabase(':memory:');
  let one = start(db, 'ann', 500), two = start(db, 'ann~2', 600);
  one = log(db, 'ann', one, 'first room move', {});
  two = log(db, 'ann~2', two, 'second room move', {});
  log(db, 'ann~2', two, 'second over', end(two));
  assert.ok(db.listDocuments(FRAMES).length > 0, "the first room's are still there");
  let again = start(db, 'ann', 700);
  again = log(db, 'ann', again, 'a new duel', {});
  log(db, 'ann', again, 'new over', end(again, null));
  const texts = historyOf(db, 'ann').map((d) => JSON.stringify(duelMoves(db, d.id, 'ann').frames.map((f) => f.lines)));
  assert.ok(texts.every((t) => !t.includes('first room move')));
  assert.equal(texts.filter((t) => t.includes('second room move')).length, 1);
  assert.equal(historyOf(db, 'ann').filter((d) => d.outcome === 'draw').length, 1);
});

test('duels from before the history show one board a turn, and are added once', () => {
  const db = openDatabase(':memory:');
  const old = { host: 'ann', room: 'ann', guest: 'bob', startedAt: 1, endedAt: 1700000000000, turns: 2, result: { winner: 'bob', reason: 'LP' }, decks: { host: { name: 'Frogs' }, guest: null },
    lines: [{ at: 1, turn: 1, text: 'ann Set a monster.' }, { at: 2, turn: 2, text: 'bob attacked.' }],
    byTurn: [1, 2].map((turn) => ({ turn, turnPlayer: turn === 1 ? 'ann' : 'bob', hostBoard: { lifePoints: 8000, m1: ['Treeborn Frog (set)'], st: [], hand: ['Raigeki'] }, guestBoard: { lifePoints: 8000, m1: [], st: [], hand: ['Dark Hole'] } })) };
  db.putDocument(FINISHED, '1700000000000-ann', old);
  addOlderDuels(db, FINISHED);
  addOlderDuels(db, FINISHED);
  assert.equal(db.listDocuments(HISTORY).length, 1);
  const got = duelMoves(db, '1700000000000-ann', 'ann', (name) => ({ card_images: [{ image_url_small: `http://x/${name}` }] }));
  const [first, second] = unpackMoves(got);
  assert.deepEqual([first.turn, first.wholeTurn, first.lines], [1, true, ['ann Set a monster.']]);
  assert.equal(first.boards.hostBoard.m1[1].name, 'Treeborn Frog');
  assert.equal(first.boards.hostBoard.m1[1].image, 'http://x/Treeborn Frog');
  assert.deepEqual(second.lines, ['bob attacked.']);
  assert.doesNotMatch(JSON.stringify(got), /Dark Hole/);
  assert.equal(second.boards.guestBoard.hand, 1);
});

test('packing writes each card once', () => {
  const frame = { turn: 1, lines: [], boards: { hostBoard: { m1: [null, mon('A')], st: [], graveyard: { count: 1, top: mon('A') }, banishedZone: { count: 0, top: null }, cards: [mon('A'), mon('B')] }, guestBoard: { m1: [], st: [], graveyard: null, banishedZone: null } } };
  const packed = packMoves([frame, frame]);
  assert.equal(packed.cards.length, 2);
  assert.deepEqual(unpackMoves(packed), [frame, frame]);
});

test("the server gives a player their own duels only, and /db doesn't serve them", async () => {
  const app = createServer({ dataDir: ':memory:', log: { log() {}, error() {}, warn() {} } });
  const { port } = await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${port}`;
  try {
    const join = async (name) => {
      const r = await (await fetch(`${base}/auth/signup`, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ email: `${name}@example.test`, password: 'testing-123' }) })).json();
      app.db.putDocument('users', name, { username: name, email: `${name}@example.test`, friends: ['ann'] });
      return (path) => fetch(`${base}${path}`, { headers: { authorization: `Bearer ${r.token}`, connection: 'close' } });
    };
    const ann = await join('ann'), bob = await join('bob'), carl = await join('carl');
    const room = start(app.db);
    log(app.db, 'ann', room, 'over', end(room));
    const { duels } = await (await ann('/duel/history?username=ann')).json();
    assert.equal(duels.length, 1);
    const id = encodeURIComponent(duels[0].id);
    const mine = await (await bob(`/duel/history?username=bob&id=${id}`)).json();
    assert.doesNotMatch(JSON.stringify(mine), /Ann Secret/);
    assert.match(JSON.stringify(mine), /Bob Secret/);
    assert.equal((await carl(`/duel/history?username=carl&id=${id}`)).status, 404, 'not their duel');
    assert.equal((await carl('/duel/history?username=ann')).status, 403, 'not their account');
    assert.equal((await fetch(`${base}/duel/history?username=ann`)).status, 401);
    for (const c of [HISTORY, MOVES]) assert.equal((await ann(`/db/${c}/${id}`)).status, 404);
  } finally { await app.close(); }
});

test('the server adds the older duels when it starts', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'history-'));
  const problems = [];
  const log = { log() {}, warn() {}, error: (...a) => problems.push(a.join(' ')) };
  let app = createServer({ dataDir, log });
  try {
    app.db.putDocument(FINISHED, '1700000000000-ann', { host: 'ann', room: 'ann', guest: 'bob', startedAt: 1, endedAt: 1700000000000, turns: 1, result: { winner: 'ann', reason: 'LP' }, decks: {}, lines: [], byTurn: [] });
    await app.close();
    app = createServer({ dataDir, log });
    assert.deepEqual(problems, []);
    assert.equal(historyOf(app.db, 'bob').length, 1);
  } finally { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
