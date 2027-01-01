// Offering a draw: either player can, at any time, and the other accepts or declines when they like
// (POST /duel/draw). Accepting ends the duel with no winner. It never holds the duel up: both play on
// meanwhile.
//
//   duel.drawOffer    { by, at, turn }   waiting for the other player. It runs out after the turn that
//                                        follows, so they always have a turn of their own to answer in.
//   duel.drawRefused  { by, at, turn }   the last offer turned down, and whose it was: no more from
//                                        them that turn.
//
// Only the server changes them (duel.js puts them back on every write), so nobody can accept for
// the other player.
import { AGREED, endDuel } from './duel.js';

export class DrawError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const logged = (duel, now, text) => ({ ...duel, log: [...(Array.isArray(duel.log) ? duel.log : []), { at: now, text }] });
const without = ({ drawOffer, ...duel }) => duel;

// The practice bot takes a draw when it's well behind: under half of your Life Points.
export const botAccepts = (room, bot) => {
  const lp = (board) => Number((room[board] || {}).lifePoints) || 0;
  const [its, yours] = bot === room.host ? [lp('hostBoard'), lp('guestBoard')] : [lp('guestBoard'), lp('hostBoard')];
  return its * 2 < yours;
};

// The room after this player's request: 'offer', 'withdraw', 'accept' or 'decline'.
export function applyDrawRequest(room, username, action, { now = Date.now(), botName = null } = {}) {
  if (!room) throw new DrawError(404, 'That duel room is gone');
  const players = [room.host, room.opponent];
  if (!room.opponent || !players.includes(username)) throw new DrawError(403, "You aren't in this duel");
  const { duel } = room;
  if (!duel || duel.result) throw new DrawError(409, 'The duel is already over');
  const other = players.find((p) => p !== username);
  const offer = duel.drawOffer;
  const agree = (from) => endDuel({ ...room, duel: without(from) }, { winner: null, loser: null, reason: AGREED }, now);
  const declined = (from, offeredBy, who) => ({ ...room, duel: { ...logged(without(from), now, `${who} declined the draw.`), drawRefused: { by: offeredBy, at: now, turn: duel.turn } } });

  if (action === 'offer') {
    // They had offered one too.
    if (offer) return offer.by === username ? room : agree(duel);
    if (duel.drawRefused && duel.drawRefused.by === username && duel.drawRefused.turn === duel.turn) throw new DrawError(409, `${other} declined a draw this turn. You can offer again next turn.`);
    const offered = logged(duel, now, `${username} offered a draw.`);
    if (other === botName) return botAccepts(room, botName) ? agree(offered) : declined(offered, username, botName);
    return { ...room, duel: { ...offered, drawOffer: { by: username, at: now, turn: duel.turn } } };
  }
  if (action === 'withdraw') {
    if (!offer || offer.by !== username) throw new DrawError(409, 'You have no draw offer waiting');
    return { ...room, duel: logged(without(duel), now, `${username} took back the draw offer.`) };
  }
  if (action !== 'accept' && action !== 'decline') throw new DrawError(400, 'Unknown request');
  if (!offer || offer.by === username) throw new DrawError(409, 'That draw offer is gone');
  return action === 'accept' ? agree(duel) : declined(duel, other, username);
}
