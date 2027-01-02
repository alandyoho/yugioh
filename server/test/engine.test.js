import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../src/server.js';
import { reduce, ActionError, ACTION_TYPES } from '../src/engine/reduce.js';
import { createSwitch, ENGINE } from '../src/engine/store.js';
import { seeded } from '../src/engine/seeded.js';
import { shuffle } from '../src/duelDecks.js';
import { newUid } from '../shared/copies.js';
import { loadLibrary, NO_LIBRARY } from './support/library.js';
import { packer, names, load, replay, canonical, plain } from './support/duel-scenes.js';
import { differences } from './support/card-steps.js';

const empty = () => ({ card: { exists: false, defenseMode: false } });
const row = () => Array.from({ length: 6 }, empty);
const card = (n) => ({ id: 100 + n, name: `Card ${n}`, type: 'Normal Monster', desc: '', atk: 1000, def: 1000, level: 4, uid: `uid${n}` });
const board = (o = {}) => ({ m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...o });
const stored = (from, n = 5) => ({ startedAt: 1, deck: 'Test', mainDeck: Array.from({ length: n }, (_, i) => card(from + i)), extraDeck: [] });
const start = (duel = {}, o = {}) => ({
  room: { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board(), duel: { startedAt: 1, turn: 2, turnPlayer: 'yugi', phase: 'draw', log: [], ...duel }, ...o },
  decks: { yugi: stored(0), kaiba: stored(50) }, seed: 'ab'.repeat(32), n: 0,
});
const at = (state, type, o = {}) => ({ type, by: state.room.duel.turnPlayer, at: 5000, turn: state.room.duel.turn, phase: state.room.duel.phase, ...o });
const refusal = (state, action) => { try { reduce(state, action); } catch (err) { assert.ok(err instanceof ActionError, err.stack); return err.code; } return null; };

test('the normal draw: once, in your own Draw Phase, not on turn 1', () => {
  const s = start();
  const { state, events, result } = reduce(s, at(s, 'draw'));
  assert.deepEqual(state.room.hostBoard.hand.map((c) => c.name), ['Card 0']);
  assert.deepEqual([state.decks.yugi.mainDeck.length, state.room.hostBoard.deckCount, state.room.duel.drawnTurn, result.drawn], [4, 4, 2, 1]);
  assert.deepEqual(events, [{ type: 'drew', by: 'yugi', count: 1 }]);
  assert.equal(refusal(state, at(state, 'draw')), 'already-drawn');
  assert.equal(refusal(s, at(s, 'draw', { by: 'kaiba' })), 'not-your-turn');
  const first = start({ turn: 1 });
  assert.equal(refusal(first, at(first, 'draw')), 'already-drawn');
});

test('drawing from an empty Deck loses the duel, in the same step', () => {
  const s = start();
  s.decks.yugi.mainDeck = [];
  const { state, events } = reduce(s, at(s, 'draw'));
  assert.equal(state.room.duel.result.winner, 'kaiba');
  assert.deepEqual(events.map((e) => e.type), ['deckOut', 'duelEnded']);
  assert.equal(refusal(state, at(state, 'phase', { to: 'standby' })), 'over');
});

test('a skipped Draw Phase draws nothing', () => {
  const s = start({ skipDraws: [{ user: 'yugi', turns: [2] }] });
  const { state, result } = reduce(s, at(s, 'draw'));
  assert.deepEqual([result.skipped, state.room.hostBoard.hand.length, state.room.duel.drawnTurn], [true, 0, 2]);
});

test('phases go in order; the Battle Phase can be passed over', () => {
  let { state } = { state: start() };
  for (const to of ['standby', 'main1', 'battle', 'main2', 'end']) {
    assert.equal(refusal(state, at(state, 'phase', { to: to === 'end' ? 'draw' : 'end' })), 'not-next', to);
    ({ state } = reduce(state, at(state, 'phase', { to })));
    assert.equal(state.room.duel.phase, to);
  }
  assert.equal(refusal(state, at(state, 'phase', { to: 'draw' })), 'not-next');
  const m1 = start({ phase: 'main1' });
  assert.equal(reduce(m1, at(m1, 'phase', { to: 'main2' })).state.room.duel.phase, 'main2');
  const first = start({ phase: 'main1', turn: 1 });
  assert.equal(refusal(first, at(first, 'phase', { to: 'battle' })), 'not-next');
  assert.equal(reduce(first, at(first, 'phase', { to: 'end' })).state.room.duel.phase, 'end');
});

test("a card that stops your Battle Phase: refused, unless you say to go in anyway", () => {
  const s = start({ phase: 'main1', locks: [{ kind: 'noBattlePhase', by: 'yugi', turn: 2, source: 'Cold Wave' }] });
  assert.equal(refusal(s, at(s, 'phase', { to: 'battle' })), 'phase-problem');
  assert.equal(reduce(s, at(s, 'phase', { to: 'battle', anyway: true })).state.room.duel.phase, 'battle');
});

test('ending the turn, and a turn that is skipped', () => {
  const s = start({ phase: 'end' });
  const { state } = reduce(s, at(s, 'endTurn'));
  assert.deepEqual([state.room.duel.turn, state.room.duel.turnPlayer, state.room.duel.phase], [3, 'kaiba', 'draw']);
  const early = start({ phase: 'main1' });
  assert.equal(refusal(early, at(early, 'endTurn')), 'not-next');
  const gamble = start({ phase: 'end', locks: [{ kind: 'skipTurn', by: 'kaiba', turn: 3 }] });
  const after = reduce(gamble, at(gamble, 'endTurn'));
  assert.deepEqual([after.state.room.duel.turn, after.state.room.duel.turnPlayer], [4, 'yugi']);
  assert.deepEqual(after.events.map((e) => e.type), ['turnEnded', 'turnSkipped', 'turnStarted']);
});

test('either player can surrender at any time; a tap from an older screen changes nothing', () => {
  const s = start();
  assert.equal(reduce(s, at(s, 'surrender', { by: 'kaiba', turn: 1 })).state.room.duel.result.winner, 'yugi');
  assert.equal(refusal(s, at(s, 'phase', { to: 'standby', turn: 1 })), 'moved-on');
  assert.equal(refusal(s, at(s, 'phase', { to: 'standby', phase: 'main1' })), 'moved-on');
  assert.equal(refusal(s, at(s, 'phase', { to: 'standby', by: 'joey' })), 'not-yours');
  assert.equal(refusal(s, { type: 'win', by: 'yugi' }), 'unknown-action');
});

test('the state passed in is never changed, and the clock and chance are put back', () => {
  const s = start(), before = JSON.stringify(s), { now } = Date, { random } = Math;
  const one = reduce(s, at(s, 'draw')), two = reduce(s, at(s, 'draw'));
  assert.equal(JSON.stringify(s), before);
  assert.deepEqual(one, two);
  refusal(s, at(s, 'endTurn'));
  assert.ok(Date.now === now && Math.random === random);
});

test('chance comes from the seed and the action number alone', () => {
  const roll = (seed, n) => seeded({ seed, n, at: 1 }, () => [shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).join(''), newUid(), Math.random()]);
  assert.deepEqual(roll('a', 1), roll('a', 1));
  assert.notDeepEqual(roll('a', 1), roll('a', 2));
  assert.notDeepEqual(roll('a', 1), roll('b', 1));
  assert.notEqual(newUid(), newUid());
  const tosses = seeded({ seed: 'a', n: 3, at: 1 }, () => Array.from({ length: 4000 }, () => Math.random()));
  const mean = tosses.reduce((a, b) => a + b, 0) / tosses.length;
  assert.ok(mean > 0.47 && mean < 0.53 && tosses.every((x) => x >= 0 && x < 1), String(mean));
  assert.throws(() => seeded({ seed: 'a', n: 1, at: 1 }, async () => 1), /one go/);
});

test('engine.json turns actions on and off without a restart', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'engine-'));
  try {
    let t = 0; const errors = [];
    const on = createSwitch({ dataDir: dir, now: () => t, log: { error: (...a) => errors.push(a) } });
    const file = path.join(dir, 'engine.json');
    assert.deepEqual(on(), []);
    fs.writeFileSync(file, '{ "on": ["endTurn", "phase", "nonsense"] }');
    t += 6000; assert.deepEqual(on(), ['phase', 'endTurn']);
    fs.writeFileSync(file, 'not JSON');
    t += 6000; assert.deepEqual(on(), []);
    assert.equal(errors.length, 1);
  } finally { fs.rmSync(dir, { recursive: true }); }
});

// ---- over the network ----
async function serve(engine) {
  const app = createServer({ dataDir: ':memory:', engine, log: { log() {}, warn() {}, error() {} } });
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
  const s = start();
  app.db.putDocument('rooms', 'yugi', s.room);
  for (const [name, d] of Object.entries(s.decks)) app.db.putDocument('duelDecks', `yugi~${name}`, d);
  const room = () => app.db.getDocument('rooms', 'yugi');
  const act = (who, type, o = {}, id) => call(who, 'POST', '/duel/action', { host: 'yugi', username: who, action: { type, turn: room().duel.turn, phase: room().duel.phase, ...o }, ...(id ? { _write: { id, seen: room().rev ?? null, app: 2 } } : {}) });
  return { app, call, act, room };
}

test('off: actions are refused and the room says nothing', async () => {
  const { app, call, act, room } = await serve(null);
  try {
    const res = await act('yugi', 'draw');
    assert.equal(res.status, 409);
    assert.match(JSON.stringify(res.body), /engine-off/);
    await call('yugi', 'PATCH', '/db/rooms/yugi', { fields: { 'duel.phase': 'standby', engine: ['draw'] } });
    assert.equal(room().duel.phase, 'standby');
    assert.ok(!('engine' in room()), "an app can't turn it on");
    assert.equal(app.db.listDocuments(ENGINE).length, 0);
  } finally { await app.close(); }
});

test('on: a whole turn; repeats count once; the seed and log stay on the server; the log replays exactly', async () => {
  const { app, call, act, room } = await serve(ACTION_TYPES);
  try {
    const first = { room: room(), decks: { yugi: app.db.getDocument('duelDecks', 'yugi~yugi'), kaiba: app.db.getDocument('duelDecks', 'yugi~kaiba') } };
    const drew = await act('yugi', 'draw', {}, 'draw-0001');
    assert.deepEqual([drew.status, drew.body.hand.length, drew.body.mainDeck.length], [200, 1, 4]);
    // The answer was lost on the way: the phone sends it again.
    const again = await act('yugi', 'draw', {}, 'draw-0001');
    assert.deepEqual([again.status, again.body.drawn, room().hostBoard.hand.length], [200, 1, 1]);
    assert.deepEqual(room().engine, ACTION_TYPES);
    assert.equal((await act('kaiba', 'phase', { to: 'standby' })).status, 409);
    assert.equal((await call('kaiba', 'POST', '/duel/action', { host: 'yugi', username: 'yugi', action: { type: 'surrender' } })).status, 403);
    for (const to of ['standby', 'main1', 'battle', 'main2', 'end']) assert.equal((await act('yugi', 'phase', { to })).status, 200, to);
    // Two taps at once: the turn passes once.
    const seen = { turn: room().duel.turn, phase: 'end' };
    const taps = await Promise.all([act('yugi', 'endTurn', seen), act('yugi', 'endTurn', seen)]);
    assert.deepEqual(taps.map((r) => r.status).sort(), [200, 409]);
    assert.deepEqual([room().duel.turn, room().duel.turnPlayer], [3, 'kaiba']);
    assert.equal((await act('kaiba', 'draw')).status, 200);
    assert.equal((await act('kaiba', 'surrender')).status, 200);
    assert.equal(room().duel.result.winner, 'yugi');

    const kept = app.db.getDocument(ENGINE, 'yugi');
    assert.equal((await call('yugi', 'GET', `/db/${ENGINE}/yugi`)).status, 404);
    assert.ok(!JSON.stringify([drew.body, (await call('yugi', 'GET', '/db/rooms/yugi')).body]).includes(kept.seed));
    let state = { ...first, seed: kept.seed, n: 0 };
    for (const { action } of kept.log) ({ state } = reduce(state, action));
    const clean = ({ rev, engine, v, ...r }) => r;
    assert.deepEqual(JSON.parse(JSON.stringify(clean(state.room))), clean(room()));
    assert.deepEqual(JSON.parse(JSON.stringify(state.decks.yugi)), app.db.getDocument('duelDecks', 'yugi~yugi'));
    assert.equal(kept.n, 9);
  } finally { await app.close(); }
});

// ---- the recorded duels, with their draws, phases and turns done by the engine instead ----
const only = (w, ...keys) => w.method === 'PATCH' && w.body.fields && Object.keys(w.body.fields).sort().join() === keys.sort().join();
const swaps = { draw: 0, phase: 0, endTurn: 0 };
function asAction(w, room) {
  const duel = (room && room.duel) || {};
  const send = (type, o = {}) => { swaps[type] += 1; return { ...w, method: 'POST', path: '/duel/action', body: { host: w.body.host || w.path.split('/').pop(), username: w.by, action: { type, turn: duel.turn, phase: duel.phase, ...o } } }; };
  if (w.path === '/duel/deck' && w.body.op === 'draw' && !w.body.reason) return send('draw');
  if (only(w, 'duel.drawnTurn')) return null; // the draw notes it
  if (only(w, 'duel.phase')) return send('phase', { to: w.body.fields['duel.phase'] });
  if (only(w, 'duel.turn', 'duel.turnPlayer', 'duel.phase')) return send('endTurn');
  return w;
}
const library = loadLibrary();
for (const file of library ? names() : []) {
  test(`the engine plays the recorded duel the same: ${file.replace('.json', '')}`, async () => {
    const scene = load(file, packer(library));
    const now = await replay(scene, { engine: ACTION_TYPES, instead: asAction });
    assert.deepEqual(now.doubled, []);
    const clean = (end) => JSON.parse(canonical(Object.fromEntries(Object.entries(plain(end)).map(([k, d]) => { const { rev, engine, v, ...rest } = d; return [k, rest]; }))));
    const refused = scene.writes.filter((w) => w.status !== 200).length;
    assert.equal(now.statuses.filter((s) => s !== 200).length, refused, `refused: ${now.statuses}`);
    assert.deepEqual(differences(clean(scene.end), clean(now.end)), []);
  });
}
test('the recorded duels really exercised the engine', { skip: !library && NO_LIBRARY }, () => {
  assert.ok(swaps.draw >= 3 && swaps.phase >= 10 && swaps.endTurn >= 3, JSON.stringify(swaps));
});

// ---- the turn doesn't move on under something that waits (M0) ----
test('phase changes and ending the turn are refused while something waits for an answer', () => {
  const open = { by: 'yugi', board: 'hostBoard', kind: 'spell', name: 'Pot of Greed', id: 1, zone: 'spelltraps', index: 0, at: 10, turn: 2 };
  const waits = {
    'a response window': { pendingActivation: open },
    'a Chain link being carried out': { pendingActivation: { ...open, passed: true, resolving: 10 } },
    'a question': { pendingChoice: { kind: 'discard', n: 1, by: 'yugi', board: 'hostBoard', chooser: 'kaiba', at: 11, turn: 2, name: 'Confiscation' } },
    "a Summon's window": { pendingSummon: { by: 'yugi', board: 'hostBoard', summons: [{ index: 0, id: 1, name: 'Card 1', how: 'normal', atk: 1000 }], at: 12, turn: 2 } },
    'an attack': { pendingAttack: { by: 'yugi', status: 'declared', attackerIndex: 0, attackerId: 1, attackerName: 'Card 1' } },
  };
  for (const [what, fields] of Object.entries(waits)) {
    const s = start({ phase: 'main1', ...fields });
    assert.equal(refusal(s, at(s, 'phase', { to: 'battle' })), 'waiting', what);
    const e = start({ phase: 'end', ...fields });
    assert.equal(refusal(e, at(e, 'endTurn')), 'waiting', what);
    // Surrender is never held up, and the refusal changes nothing.
    assert.equal(reduce(s, at(s, 'surrender')).state.room.duel.result.loser, 'yugi', what);
    assert.equal(s.room.duel.phase, 'main1');
  }
  // The message says what, and how to get out if it's really stuck.
  const s = start({ phase: 'main1', pendingActivation: open });
  try { reduce(s, at(s, 'phase', { to: 'battle' })); assert.fail('not refused'); } catch (err) {
    assert.match(err.message, /^kaiba can still respond to Pot of Greed\. If the duel is stuck, use "Duel Stuck\?" in the Duel Menu\.$/);
    assert.equal(err.status, 409);
  }
  // An answered question that its asker hasn't read yet still waits; a stale "carrying out" note doesn't.
  const answered = start({ phase: 'main1', pendingChoice: waits['a question'].pendingChoice, choiceAnswer: { at: 11, by: 'kaiba', ids: [] } });
  assert.equal(refusal(answered, at(answered, 'phase', { to: 'battle' })), 'waiting');
  const note = start({ phase: 'main1', resolving: { by: 'yugi', name: 'Pot of Greed', at: 1 } });
  assert.equal(reduce(note, at(note, 'phase', { to: 'battle' })).state.room.duel.phase, 'battle');
  // The draw isn't held up (it opens nothing and ends nothing).
  const d = start({ pendingChoice: waits['a question'].pendingChoice });
  assert.equal(reduce(d, at(d, 'draw')).result.drawn, 1);
  // "What goes instead?" is asked through the card itself (saving.js): it holds the turn while the
  // player may still choose, and no longer once the server would choose for them.
  const lancer = { ...card(1), exists: true, saving: { at: 4000, how: 'battle' } };
  const worn = { ...card(2), exists: true, equipMonster: true, equippedTo: { id: lancer.id, uid: lancer.uid, index: 0 } };
  const saving = (phase) => { const s = start({ phase }); s.room.guestBoard = board({ m1: [{ card: lancer }, ...row().slice(1)], st: [{ card: worn }, ...row().slice(1)] }); return s; };
  const m = saving('main1'), e = saving('end');
  assert.equal(refusal(m, at(m, 'phase', { to: 'battle' })), 'waiting');
  assert.equal(refusal(e, at(e, 'endTurn')), 'waiting');
  try { reduce(e, at(e, 'endTurn')); assert.fail('not refused'); } catch (err) { assert.equal(err.message, 'kaiba is still choosing what goes instead of Card 1.'); }
  assert.equal(reduce(e, at(e, 'endTurn', { at: 4000 + 180_000 })).state.room.duel.turn, 3);
  assert.equal(reduce(m, at(m, 'surrender')).state.room.duel.result.loser, 'yugi');
});
