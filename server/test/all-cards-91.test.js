import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, timingProblem, boardNeedsProblem } from '../shared/card-actions.js';
import { lastTurnResult, turnTheClock, topWinners } from '../shared/top-rules.js';
import { settleTurnedDecks } from '../src/duelDecks.js';
import { applyRoomRules } from '../src/rules.js';
let id = 90950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
import { currentStats } from '../shared/stats.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });


const spellAt = (c, index = 1) => ({ ...c, zone: 'spelltraps', side: 'mine', index, card: c });


const names = (l) => l.filter(Boolean).map((c) => c.name);
const st = (r, b, i) => { const s = r[b].st[i]; return s && s.card ? s.card : s; };

test('Pyro Clock of Destiny: Swords, Wave-Motion Cannon, Final Countdown and delayed effects count on by one', () => {
  const swords = real('Swords of Revealing Light', { user: 'kaiba' }), cannon = real('Wave-Motion Cannon'), clock = real('Pyro Clock of Destiny');
  let r = go(room(board({ s: [null, clock] }), board()), (n) => { n.hostBoard.st[1] = cannon; });
  r = go(r, (n) => { n.duel.turn += 1; n.duel.turnPlayer = 'kaiba'; n.duel.phase = 'main1'; }, 'kaiba');
  r = go(r, (n) => { n.guestBoard.st[1] = swords; }, 'kaiba');
  const turn = r.duel.turn, goes = st(r, 'guestBoard', 1).goesTurn, passed = st(r, 'hostBoard', 1).standbysPassed;
  assert.equal(goes, turn + 5);
  const locks = [{ by: 'yugi', kind: 'finalCountdown', turn: turn + 19 }, { by: 'yugi', kind: 'other', turn }];
  const ready = structuredClone(r); ready.duel.locks = locks; ready.duel.later = [{ turn: turn + 4, at: 'standby', kind: 'destroy', ids: [] }, { turn: turn + 2, at: 'standby', kind: 'destroy', ids: [] }];
  const on = go(ready, (n) => { n.duel.locks = [...locks, { by: 'yugi', kind: 'pyroClock', turn }]; });
  assert.deepEqual([st(on, 'guestBoard', 1).goesTurn, st(on, 'hostBoard', 1).standbysPassed, on.duel.locks[0].turn, on.duel.locks[1].turn, on.duel.turn], [goes - 2, passed + 1, turn + 18, turn, turn]);
  assert.deepEqual(on.duel.later.map((x) => x.turn), [turn + 2, turn + 2]);
  // Only once, and a second one the same turn counts again.
  const idle = go(on, (n) => { n.hostBoard.lifePoints -= 100; });
  assert.equal(st(idle, 'guestBoard', 1).goesTurn, goes - 2);
  const twice = go(idle, (n) => { n.duel.locks = [...n.duel.locks, { by: 'yugi', kind: 'pyroClock', turn }]; });
  assert.equal(st(twice, 'guestBoard', 1).goesTurn, goes - 4);
  assert.equal(st(turnTheClock(twice), 'guestBoard', 1).goesTurn, turn);
  assert.deepEqual(topWinners({ ...twice, duel: { ...twice.duel, phase: 'end', locks: [{ by: 'yugi', kind: 'finalCountdown', turn }] } }), ['yugi']);
});

test('Convulsion of Nature: both Decks are turned over, their top cards shown, and turned back', () => {
  const deck = (l) => ({ startedAt: null, mainDeck: ['1', '2', '3'].map((n) => card(l + n)), extraDeck: [] });
  const decks = { yugi: deck('Y'), kaiba: deck('K') };
  const settle = (r) => settleTurnedDecks({ ...r, duel: { ...r.duel, startedAt: null } }, (u) => decks[u], (u, d) => { decks[u] = d; });
  const order = (u) => decks[u].mainDeck.map((c) => c.name).join(' ');
  const nature = real('Convulsion of Nature'), plain = room(board(), board());
  assert.equal(settleTurnedDecks(plain, null, null), plain);
  const up = settle(room(board({ s: [nature] }), board()));
  assert.deepEqual([order('yugi'), order('kaiba'), up.hostBoard.deckTop.name, up.guestBoard.deckTop.name, up.duel.upsideDown], ['Y3 Y2 Y1', 'K3 K2 K1', 'Y3', 'K3', true]);
  decks.kaiba = { ...decks.kaiba, mainDeck: decks.kaiba.mainDeck.slice(1) };
  const drawn = settle(up);
  assert.deepEqual([order('kaiba'), drawn.guestBoard.deckTop.name], ['K2 K1', 'K2']);
  const away = structuredClone(drawn); away.hostBoard.st[1] = gone;
  const back = settle(away);
  assert.deepEqual([order('yugi'), order('kaiba'), back.hostBoard.deckTop, back.guestBoard.deckTop, back.duel.upsideDown], ['Y1 Y2 Y3', 'K1 K2', undefined, undefined, false]);
  const set = settle(room(board({ s: [{ ...nature, set: true }] }), board()));
  assert.deepEqual([order('yugi'), set.hostBoard.deckTop], ['Y1 Y2 Y3', undefined]);
  // Phones can't say the Decks are turned.
  const told = go(plain, (n) => { n.duel.upsideDown = true; });
  assert.ok(!told.duel.upsideDown);
});

test('Last Turn: when it can be used, and who wins in the End Phase', () => {
  const [e] = parseActions(real('Last Turn')).effects, duel = { turn: 3, turnPlayer: 'kaiba', phase: 'main1' };
  assert.deepEqual(e.steps.map((s) => s.do), ['mark', 'move', 'theirStep', 'lastTurn']);
  assert.equal(timingProblem(e, duel, 'yugi'), null);
  assert.ok(timingProblem(e, { ...duel, turnPlayer: 'yugi' }, 'yugi'));
  const poor = { ...board(), lifePoints: 1000 };
  assert.deepEqual([boardNeedsProblem(e, poor, board()), !!boardNeedsProblem(e, board(), board())], [null, true]);
  const mine = card('Mine'), foe = card('Foe', { user: 'kaiba' });
  const end = (a, b, more = {}) => lastTurnResult({ ...room(board({ m: a }), board({ m: b })), duel: { ...duel, phase: 'end', locks: [{ by: 'yugi', kind: 'lastTurn', turn: 3 }], ...more } });
  assert.deepEqual([end([mine], []).winner, end([], [foe]).winner, end([mine], [foe]).winner, end([], []).winner], ['yugi', 'kaiba', null, null]);
  assert.deepEqual([end([mine], [], { phase: 'main2' }), end([mine], [], { pendingAttack: {} }), end([mine], [], { locks: [] })], [null, null, null]);
  assert.equal(end([mine], [], { turn: 4, phase: 'draw' }).winner, 'yugi');
  const start = room(board({ m: [mine] }), board({ m: [foe] }), { ...duel, locks: [{ by: 'yugi', kind: 'lastTurn', turn: 3 }] });
  const over = go(start, (n) => { n.duel.phase = 'end'; }, 'kaiba');
  assert.deepEqual([over.duel.result && over.duel.result.winner, /Last Turn/.test(over.duel.result.reason)], [null, true]);
});
