// Cards that cost Life Points to keep, each Standby Phase of their controller: Messenger of
// Peace ("pay 100 LP or destroy this card"), Imperial Order ("you must pay 700 LP (this is not
// optional), or this card is destroyed"), Mirror Wall, Fairy Box, Mask of Brutality...
// When the Standby Phase starts, the server (applyUpkeepRule) pays the ones that must be paid
// (or destroys the card when the player can't), and lists the others in duel.upkeep for the
// player (or the bot) to choose: pay, or let the card be destroyed (resolveUpkeep).
//
//   duel.upkeep: [{ board, row, index, id, name, pay }]

const SLOTS = { m1: [1, 2, 3, 4, 5], st: [1, 2, 3, 4, 5, 6] };
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

const UPKEEP = /(?:Once per turn, )?during (?:each of )?(?:your|the) Standby Phases?, (you must )?pay (\d+) (?:LP|Life Points)( \(this is not optional\))?,? or (?:destroy this (?:card|Token)|this card is destroyed)/i;
// { pay, mandatory } for a card that costs LP to keep, or null.
export function upkeepOf(card) {
  const m = ((card && card.desc) || '').replace(/\n/g, ' ').match(UPKEEP);
  if (!m) return null;
  return { pay: Number(m[2]), mandatory: !!(m[1] || m[3]) };
}

// The turn player's face-up cards that cost LP to keep now: [{ board, row, index, id, name, pay, mandatory }].
export function upkeepDue(room) {
  const duel = room && room.duel;
  if (!duel || !duel.turnPlayer) return [];
  const board = room.host === duel.turnPlayer ? 'hostBoard' : room.opponent === duel.turnPlayer ? 'guestBoard' : null;
  const b = board && room[board];
  if (!b) return [];
  const out = [];
  for (const row of ['m1', 'st']) for (const i of SLOTS[row]) {
    const c = cardIn((b[row] || [])[i]);
    if (!exists(c) || c.set || c.negated) continue;
    const u = upkeepOf(c);
    if (u) out.push({ board, row, index: i, id: c.id, name: c.name, ...u });
  }
  return out;
}

// Pays for one card (pay: true) or destroys it: returns the new board and an event for the log.
export function resolveUpkeep(board, entry, pay, by) {
  const b = { ...board, [entry.row]: [...(board[entry.row] || [])], graveyard: [...(board.graveyard || [])] };
  const c = cardIn(b[entry.row][entry.index]);
  if (!exists(c) || c.id !== entry.id) return { board: b, event: null };
  const lp = Number(b.lifePoints) || 0;
  if (pay && lp > entry.pay) {
    b.lifePoints = lp - entry.pay;
    return { board: b, event: { by, kind: 'upkeepPaid', name: entry.name, pay: entry.pay } };
  }
  b[entry.row][entry.index] = emptySlot();
  if (!c.isToken) b.graveyard.push(leaving(c));
  return { board: b, event: { by, kind: 'upkeepDestroyed', name: entry.name } };
}

// The server rule: when a Standby Phase starts, the payments that must be made are made, and the
// others wait in duel.upkeep; it's cleared once the phase moves on.
export function applyUpkeepRule(previous, next) {
  if (!next || !next.duel || next.duel.result) return next;
  const duel = next.duel;
  const was = previous && previous.duel;
  if (duel.phase !== 'standby') return duel.upkeep ? { ...next, duel: { ...duel, upkeep: null } } : next;
  if (was && was.phase === 'standby' && was.turn === duel.turn) return next;
  const due = upkeepDue(next);
  if (!due.length) return next;
  const board = due[0].board;
  const by = next[board === 'hostBoard' ? 'host' : 'opponent'];
  let b = next[board];
  const events = [];
  for (const entry of due.filter((e) => e.mandatory)) {
    const r = resolveUpkeep(b, entry, true, by);
    b = r.board;
    if (r.event) events.push(r.event);
  }
  const ev = duel.event;
  const before = ev ? (Array.isArray(ev) ? ev : [ev]) : [];
  const waiting = due.filter((e) => !e.mandatory).map(({ mandatory: _, ...e }) => e);
  return { ...next, [board]: b, duel: { ...duel, upkeep: waiting.length ? waiting : null, ...(events.length ? { event: [...before, ...events] } : {}) } };
}
