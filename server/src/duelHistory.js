// Finished duels to step through, move by move ("History" on a player's page).
//
// While a duel is played, each room write that adds log lines adds one frame: the lines, and both
// boards as they then stand. Every frame is its own small row, so a long duel doesn't make a move
// slower. When the duel ends they become one compressed document, beside a small one for the list.
//
// None of it is served by the /db API (server.js COLLECTIONS): the frames hold both hands. A player
// gets their own duels only, with the other player's hand as a number and their face-down cards
// turned over, as it looked from their side.
import zlib from 'node:zlib';
import { addedLines } from './replay.js';
import { snapshotBoard, snapshotCards } from '../shared/board-snapshot.js';
import { mapCards, packMoves, unpackMoves } from '../shared/duel-moves.js';

export const HISTORY = 'duelHistory'; // the list: who, when, how it ended
export const MOVES = 'duelHistoryMoves'; // the same ids: { gz }
export const FRAMES = 'duelFrames'; // of the duel being played in a room: "<room>|00001"
const KEEP = 2000;
const MAX_FRAMES = 3000;
const LIST = 200;
const BOARDS = ['hostBoard', 'guestBoard'];

const range = (room) => [FRAMES, `${room}|`, `${room}}`]; // "}" comes right after "|"
const stored = (db, room) => db.raw.prepare('SELECT id, data FROM documents WHERE collection = ? AND id >= ? AND id < ? ORDER BY id').all(...range(room)).map((r) => JSON.parse(r.data));
const clear = (db, room) => db.raw.prepare('DELETE FROM documents WHERE collection = ? AND id >= ? AND id < ?').run(...range(room));
const boardOf = (board) => ({ ...snapshotBoard(board), cards: snapshotCards(board && board.hand) });

export function addMove(db, room, previous, next) {
  const added = addedLines(previous, next);
  if (!added.length) return;
  const { duel } = next, startedAt = duel.startedAt ?? null;
  const row = db.raw.prepare('SELECT id, data FROM documents WHERE collection = ? AND id >= ? AND id < ? ORDER BY id DESC LIMIT 1').get(...range(room));
  let last = row && JSON.parse(row.data);
  if (last && last.startedAt !== startedAt) { clear(db, room); last = null; }
  const n = last ? Number(row.id.slice(room.length + 1)) + 1 : 1;
  // The last frames are the ones to keep: how it ended.
  if (n > MAX_FRAMES && !duel.result) return;
  db.putDocument(FRAMES, `${room}|${String(n).padStart(5, '0')}`, {
    startedAt, turn: duel.turn, turnPlayer: duel.turnPlayer, phase: duel.phase, lines: added.map((e) => e.text).slice(0, 12),
    boards: { hostBoard: boardOf(next.hostBoard), guestBoard: boardOf(next.guestBoard) },
  });
}

// One frame a turn, from what finishedDuels keeps: for duels (or their first turns) played before
// moves were saved. Its boards have names only.
export function turnFrames(finished) {
  const row = (list) => { const cards = (list || []).slice(0, 5).map((n) => ({ name: n.replace(/ \(set\)$/, ''), set: / \(set\)$/.test(n) })); return [null, ...cards, ...Array(6 - cards.length).fill(null)]; };
  const board = (b = {}) => ({ lifePoints: b.lifePoints ?? null, m1: row(b.m1), st: row(b.st), graveyard: null, banishedZone: null, hand: (b.hand || []).length, deck: null, extraDeck: null, cards: (b.hand || []).map((name) => ({ name })) });
  return (finished.byTurn || []).map((t) => ({
    turn: t.turn, turnPlayer: t.turnPlayer, phase: null, wholeTurn: true,
    lines: (finished.lines || []).filter((l) => l.turn === t.turn).map((l) => l.text),
    boards: { hostBoard: board(t.hostBoard), guestBoard: board(t.guestBoard) },
  }));
}

// finished: the document finishedDuels just saved under `id`.
export function saveHistory(db, id, finished, { isBot = () => false } = {}) {
  const room = finished.room || finished.host;
  const moves = stored(db, room).filter((f) => f.startedAt === (finished.startedAt ?? null)).map(({ startedAt, ...f }) => f);
  // The opening hands are the first move of turn 1.
  const whole = moves.length > 0 && moves[0].turn <= 1 && moves[0].lines.some((l) => /^Coin toss|goes first|opening hand/.test(l));
  const frames = whole ? moves : [...turnFrames(finished).filter((t) => !moves.length || t.turn < moves[0].turn), ...moves];
  const names = [finished.host, finished.guest];
  db.putDocument(MOVES, id, { gz: zlib.gzipSync(JSON.stringify(packMoves(frames))).toString('base64') });
  db.putDocument(HISTORY, id, {
    at: finished.endedAt, host: names[0], guest: names[1], winner: (finished.result && finished.result.winner) || null, reason: (finished.result && finished.result.reason) || '',
    turns: finished.turns, moves: frames.length, bot: names.some(isBot), match: finished.match ? finished.match.number || null : null,
    decks: { host: (finished.decks && finished.decks.host && finished.decks.host.name) || null, guest: (finished.decks && finished.decks.guest && finished.decks.guest.name) || null },
  });
  if (moves.length) clear(db, room);
  for (const c of [HISTORY, MOVES]) db.raw.prepare('DELETE FROM documents WHERE collection = ? AND id NOT IN (SELECT id FROM documents WHERE collection = ? ORDER BY id DESC LIMIT ?)').run(c, c, KEEP);
}

// Once, when the server starts: the duels finished before there was a history.
export function addOlderDuels(db, finishedCollection, options) {
  const missing = db.raw.prepare('SELECT id, data FROM documents WHERE collection = ? AND id NOT IN (SELECT id FROM documents WHERE collection = ?)').all(finishedCollection, HISTORY);
  // Only those from before the first one saved: a later one was dropped on purpose.
  const first = db.raw.prepare('SELECT min(id) AS id FROM documents WHERE collection = ?').get(HISTORY).id;
  for (const { id, data } of missing) if (!first || id < first) saveHistory(db, id, JSON.parse(data), options);
}

const seenBy = (h, id, me) => {
  const host = h.host === me;
  return { id, at: h.at, opponent: host ? h.guest : h.host, outcome: !h.winner ? 'draw' : h.winner === me ? 'won' : 'lost', reason: h.reason, turns: h.turns, moves: h.moves, bot: h.bot, match: h.match, deck: host ? h.decks.host : h.decks.guest };
};

// The newest first.
export function historyOf(db, me) {
  return db.listDocuments(HISTORY).filter(({ data }) => data.host === me || data.guest === me).sort((a, b) => b.data.at - a.data.at).slice(0, LIST).map(({ id, data }) => seenBy(data, id, me));
}

// One of them, packed, from this player's side, or null. card(name): the library's card.
export function duelMoves(db, id, me, card = () => null) {
  const h = db.getDocument(HISTORY, id), saved = db.getDocument(MOVES, id);
  if (!h || !saved || (h.host !== me && h.guest !== me)) return null;
  const mine = h.host === me ? 'hostBoard' : 'guestBoard', theirs = BOARDS.find((b) => b !== mine);
  const frames = unpackMoves(JSON.parse(zlib.gunzipSync(Buffer.from(saved.gz, 'base64')).toString())).map((f) => {
    const over = (c) => (c && c.set ? { name: '', set: true, defensePosition: !!c.defensePosition } : c);
    const { cards, ...board } = f.boards[theirs];
    return { ...f, boards: { [mine]: f.boards[mine], [theirs]: { ...board, m1: board.m1.map(over), st: board.st.map(over) } } };
  });
  const known = new Map();
  const full = (c) => {
    if (!c.name) return c;
    if (!known.has(c.name)) known.set(c.name, card(c.name) || null);
    const from = known.get(c.name);
    const picture = from && from.card_images && from.card_images[0];
    return {
      ...(from ? { id: from.id, type: from.type, race: from.race, attribute: from.attribute, level: from.level } : {}), ...c,
      desc: (from && from.desc) || '', image: c.image || (picture && (picture.image_url_small || picture.image_url)) || null, image_url: (picture && picture.image_url) || c.image || null,
    };
  };
  return { ...seenBy(h, id, me), mine, ...packMoves(mapCards(frames, full)) };
}
