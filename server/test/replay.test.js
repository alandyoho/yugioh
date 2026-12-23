import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyDuelRules } from '../src/duel.js';
import { addFrame, replayFor, snapshotBoard } from '../src/replay.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = () => Array.from({ length: 7 }, empty);
const board = () => ({ lifePoints: 8000, m1: row(), st: row(), graveyard: [], banishedZone: [], hand: [], deckCount: 35 });
const card = (id, name, extra = {}) => ({ id, name, exists: true, set: false, defensePosition: false, card_images: [{ image_url_small: `https://img/${id}.jpg` }], ...extra });

// Plays rooms through the duel rules, keeping a replay the way the server does.
function play() {
  let room = applyDuelRules({ host: 'yugi', opponent: '' }, { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: board() }, { now: 1, random: () => 0.1 });
  let stored = addFrame(null, null, room);
  let now = 2;
  const step = (change) => {
    const next = applyDuelRules(room, change(structuredClone(room)), { now: now++ });
    stored = addFrame(stored, room, next);
    room = next;
  };
  return { step, get room() { return room; }, get stored() { return stored; } };
}

test('a frame is saved for each write that adds to the log, and none for others', () => {
  const g = play();
  assert.equal(g.stored.frames.length, 1); // the coin toss
  g.step((r) => { r.hostBoard.m1[2] = card(10, 'Dark Magician'); return r; });
  g.step((r) => { r.hostBoard.m1[3] = r.hostBoard.m1[2]; r.hostBoard.m1[2] = empty(); return r; }); // a move: no line
  assert.equal(g.stored.frames.length, 2);
  const frame = g.stored.frames[1];
  assert.deepEqual(frame.lines, ['yugi summoned Dark Magician.']);
  assert.equal(frame.boards.hostBoard.m1[2].name, 'Dark Magician');
  assert.equal(frame.boards.hostBoard.m1[2].image, 'https://img/10.jpg');
  assert.equal(frame.turn, 1);
});

test("a player gets the other player's latest turn, starting from the board before it", () => {
  const g = play();
  g.step((r) => { r.hostBoard.m1[1] = card(10, 'Dark Magician'); return r; });
  g.step((r) => { r.duel.turn = 2; r.duel.turnPlayer = 'kaiba'; r.duel.phase = 'draw'; return r; });
  g.step((r) => { r.guestBoard.m1[2] = card(20, 'Blue-Eyes White Dragon'); return r; });
  g.step((r) => { r.guestBoard.st[1] = card(30, 'Mirror Force', { set: true }); return r; });
  g.step((r) => { r.hostBoard.graveyard.push(card(10, 'Dark Magician')); r.hostBoard.m1[1] = empty(); r.hostBoard.lifePoints = 7500; return r; });

  const replay = replayFor(g.stored, g.room, 'yugi');
  assert.equal(replay.player, 'kaiba');
  assert.equal(replay.turn, 2);
  assert.equal(replay.frames[0].start, true);
  assert.equal(replay.frames[0].boards.hostBoard.m1[1].name, 'Dark Magician');
  assert.ok(replay.frames.some((f) => f.lines.includes('kaiba summoned Blue-Eyes White Dragon.')));
  const last = replay.frames[replay.frames.length - 1];
  assert.equal(last.boards.hostBoard.lifePoints, 7500);
  assert.equal(last.boards.hostBoard.graveyard.top.name, 'Dark Magician');
  // kaiba's face-down card is turned over for yugi...
  assert.deepEqual(last.boards.guestBoard.st[1], { set: true, defensePosition: false, materials: 0 });
  // ...but kaiba sees his own, and gets yugi's turn 1.
  const mine = replayFor(g.stored, g.room, 'kaiba');
  assert.equal(mine.player, 'yugi');
  assert.equal(mine.turn, 1);
});

test('only the last three turns are kept, and a new duel starts afresh', () => {
  const g = play();
  for (let t = 2; t <= 6; t++) {
    g.step((r) => { r.duel.turn = t; r.duel.turnPlayer = t % 2 ? 'yugi' : 'kaiba'; r.duel.phase = 'draw'; return r; });
  }
  assert.deepEqual([...new Set(g.stored.frames.map((f) => f.turn))], [4, 5, 6]);
  assert.equal(replayFor(g.stored, { ...g.room, duel: { ...g.room.duel, startedAt: 999 } }, 'yugi'), null);
  assert.equal(replayFor(null, g.room, 'yugi'), null);
});

test('a snapshot shows only what is on the table', () => {
  const b = board();
  b.hand = [card(1, 'Secret')];
  b.m1[0] = card(5, 'Kuriboh', { xyzMaterials: [card(6, 'x')] });
  const s = snapshotBoard(b);
  assert.equal(s.hand, 1);
  assert.equal(s.deck, 35);
  assert.equal(s.m1[0].materials, 1);
  assert.equal(JSON.stringify(s).includes('Secret'), false);
});
