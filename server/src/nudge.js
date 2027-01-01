// A nudge: "your duel is waiting for you", sent by a player to the other one as a notification
// (POST /duel/nudge). Only while the duel waits for them, and once every NUDGE_MS from each player.
// It's kept as duel.nudges { <username>: when } (only the server changes it, duel.js): a screen that has
// the duel open shows it there, because no banner appears while the app is open.
import { duelThread } from './push.js';
import { unfinished, waitingFor } from './rooms.js';

export const NUDGE_MS = 10 * 60_000;

export class NudgeError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// { room, turn }: the room to save, and the notification for pushDuel (server.js).
export function applyNudge(room, username, { now = Date.now(), botName = null, roomId = room && room.host } = {}) {
  if (!room) throw new NudgeError(404, 'That duel room is gone');
  const players = [room.host, room.opponent];
  if (!room.opponent || !players.includes(username)) throw new NudgeError(403, "You aren't in this duel");
  if (!room.duel || !unfinished(room)) throw new NudgeError(409, 'The duel is already over');
  const to = players.find((p) => p !== username);
  if (to === botName) throw new NudgeError(409, "The practice bot is already going as fast as it can");
  if (!waitingFor(room, to)) throw new NudgeError(409, "It's your move, not theirs");
  const nudges = room.duel.nudges || {};
  const left = (nudges[username] || 0) + NUDGE_MS - now;
  if (left > 0) {
    const minutes = Math.ceil(left / 60_000);
    throw new NudgeError(429, `You can nudge ${to} again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`);
  }
  return {
    room: { ...room, duel: { ...room.duel, nudges: { ...nudges, [username]: now } } },
    turn: { to, message: { title: `${username} nudged you`, body: `Turn ${room.duel.turn}: your duel is waiting for you.`, data: { type: 'yourTurn', room: roomId, rival: username }, collapse: duelThread(roomId) } },
  };
}
