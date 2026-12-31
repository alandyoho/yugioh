// Finished duels, kept so a player's losses can be looked at later.
//
// The room is used again for the next duel and its log keeps the last 200 lines only, so each
// duel is written down as it's played: every log line, and the board at the end of each turn. It
// stays under the room's host until the duel has a result, then it's saved for good with who won
// and why, both Decks as they were dealt, and both final boards with the hands.
//
// Neither collection is served by the /db API or live updates (server.js COLLECTIONS): Decks and
// hands are private. scripts/finished-duels.js reads them on the server.
import { addedLines } from './replay.js';
import { snapshotBoard } from '../shared/board-snapshot.js';
import { addMove, saveHistory } from './duelHistory.js';
import { addFacts, recordOf, RECORDS } from './duelRecords.js';

export const RUNNING = 'runningDuels';
export const FINISHED = 'finishedDuels';
const MAX_LINES = 3000;
const MAX_TURNS = 100;
const KEEP = 500;

const slotCard = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
const names = (list) => (Array.isArray(list) ? list : []).filter((c) => c && c.name).map((c) => String(c.name).slice(0, 80));
const onBoard = (row) => (Array.isArray(row) ? row : []).map(slotCard).filter(Boolean)
  .map((c) => ({ name: String(c.name || '').slice(0, 80), atk: c.atk ?? null, def: c.def ?? null, set: !!c.set, defensePosition: !!c.defensePosition }));
const lastBoard = (board = {}) => ({
  lifePoints: typeof board.lifePoints === 'number' ? board.lifePoints : null,
  m1: onBoard(board.m1), st: onBoard(board.st), hand: names(board.hand), graveyard: names(board.graveyard), banishedZone: names(board.banishedZone),
  deckCount: board.deckCount ?? null, extraDeckCount: board.extraDeckCount ?? null,
});
// A turn's board: the small picture's cards by name.
const brief = (board) => { const s = snapshotBoard(board); const n = (row) => row.filter(Boolean).map((c) => (c.set ? `${c.name} (set)` : c.name)); return { lifePoints: s.lifePoints, m1: n(s.m1), st: n(s.st), hand: names(board && board.hand) }; };

// What's written down of the duel so far, with this room write added.
export function addToRunning(stored, previous, next, by = {}) {
  const duel = next.duel;
  const startedAt = duel.startedAt ?? null;
  const lines = addedLines(previous, next);
  const same = stored && stored.startedAt === startedAt;
  const facts = addFacts(same ? stored.facts : null, previous, next, lines, by);
  if (same && !lines.length && facts === stored.facts) return stored;
  const running = same ? stored : { startedAt, lines: [], turns: [] };
  const turn = { turn: duel.turn, turnPlayer: duel.turnPlayer, hostBoard: brief(next.hostBoard), guestBoard: brief(next.guestBoard) };
  return {
    startedAt,
    facts,
    lines: [...running.lines, ...lines.map((e) => ({ at: e.at, turn: duel.turn, text: e.text }))].slice(-MAX_LINES),
    turns: [...running.turns.filter((t) => t.turn !== duel.turn), turn].slice(-MAX_TURNS),
  };
}

const cardsOnly = (deck) => { if (!deck) return deck; const { types, ...rest } = deck; return rest; };

// A problem with the history must never stop a move from being made.
const keepHistory = (fn) => { try { fn(); } catch (err) { console.error("Couldn't keep a duel's history:", err.message); } };

// Called in the same transaction as the room write. deckOf(username) is that player's Deck name
// cards and monster Types for this duel, or null; writer and pending: see addFacts (duelRecords.js).
export function recordDuel(db, host, previous, next, deckOf = () => null, { writer = null, pending = null, isBot } = {}) {
  if (!next || !next.duel || !next.opponent) return;
  const { duel } = next;
  const was = previous && previous.duel;
  const sameDuel = was && was.startedAt === duel.startedAt;
  if (sameDuel && was.result) return; // over already
  keepHistory(() => addMove(db, host, previous, next));
  const stored = db.getDocument(RUNNING, host);
  const running = addToRunning(stored, previous, next, { writer, pending });
  if (!duel.result) {
    if (running !== stored) db.putDocument(RUNNING, host, running);
    return;
  }
  const last = duel.log && duel.log.length ? duel.log[duel.log.length - 1].at : Date.now();
  const finished = {
    host: next.host || host, room: host, guest: next.opponent, startedAt: running.startedAt, endedAt: last, turns: duel.turn, result: duel.result,
    ...(next.match ? { match: next.match } : {}),
    decks: { host: cardsOnly(deckOf(next.host)), guest: cardsOnly(deckOf(next.opponent)) },
    boards: { hostBoard: lastBoard(next.hostBoard), guestBoard: lastBoard(next.guestBoard) },
    lines: running.lines, byTurn: running.turns,
  };
  db.putDocument(FINISHED, `${last}-${host}`, finished);
  keepHistory(() => saveHistory(db, `${last}-${host}`, finished, { isBot }));
  // The small record for stats, never deleted.
  db.putDocument(RECORDS, `${last}-${host}`, recordOf(next, running.facts, { startedAt: running.startedAt, at: last, deckOf: (name) => (deckOf(name) || {}).name || null, typesOf: (name) => (deckOf(name) || {}).types || null, isBot }));
  db.deleteDocument(RUNNING, host);
  // The oldest go once there are more than KEEP.
  db.raw.prepare('DELETE FROM documents WHERE collection = ? AND id NOT IN (SELECT id FROM documents WHERE collection = ? ORDER BY id DESC LIMIT ?)').run(FINISHED, FINISHED, KEEP);
}
