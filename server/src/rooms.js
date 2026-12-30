// A player's duel rooms. They can have several duels going at once, hosted or joined, and leave
// one paused while they play another.
//
// A player's first room is rooms/<name>, as it was when each player had only one, so duels under
// way and older versions of the app carry on. Further rooms are rooms/<name>~2, <name>~3, and so
// on. The server picks the id (openRoom); everything else treats it as just a room's id and reads
// the players from room.host and room.opponent.
import { matchGoing } from './match.js';
import { freshBoard } from './rematch.js';

// Unfinished duels one player can have at once, hosted and joined together.
export const MAX_DUELS_AT_ONCE = 10;
// A room whose host's app hasn't checked in for this long isn't open on their phone.
export const ROOM_FRESH_MS = 2 * 60 * 1000;

export class RoomError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// The player a room id belongs to. A name that is itself a player's comes first ("ann~2" could be one).
export function roomOwner(id, isPlayer) {
  if (isPlayer(id)) return id;
  const extra = /^(.+)~\d{1,2}$/.exec(id);
  return extra && isPlayer(extra[1]) ? extra[1] : id;
}

// Both players are in it and it isn't decided: a duel to come back to. Between a Match's duels the
// last one is over, but the Match isn't.
export const unfinished = (room) => !!(room && room.opponent && !(room.duel && room.duel.result && !matchGoing(room)));

const playsIn = (id, room, name) => (room.host || id) === name || room.opponent === name;

// Is the duel waiting for this player: a question or window for them, or otherwise their turn?
export function waitingFor(room, name) {
  const duel = room && room.duel;
  if (!duel) return false;
  if (duel.result) return !(room.rematch || []).includes(name);
  if (duel.pendingChoice && duel.pendingChoice.chooser) return duel.pendingChoice.chooser === name;
  for (const open of [duel.pendingActivation, duel.pendingSummon]) if (open && open.by && !open.passed) return open.by !== name;
  const attack = duel.pendingAttack;
  if (attack && attack.by && attack.status === 'declared') return attack.by !== name;
  return duel.turnPlayer === name;
}

// The player's unfinished duels, those waiting for them first, then the latest played.
// rooms: [{ id, data }]
export function duelsOf(rooms, name) {
  return rooms
    .filter(({ id, data }) => data && playsIn(id, data, name) && unfinished(data) && data.duel)
    .map(({ id, data }) => {
      const host = data.host || id;
      const log = Array.isArray(data.duel.log) ? data.duel.log : [];
      return {
        room: id,
        hosting: host === name,
        opponentName: host === name ? data.opponent : host,
        turn: data.duel.turn || 1,
        yourMove: waitingFor(data, name),
        lastMoveAt: (log.length && log[log.length - 1].at) || data.duel.startedAt || 0,
        match: data.match ? { number: data.match.number, mine: data.match.wins[host === name ? 'host' : 'guest'], theirs: data.match.wins[host === name ? 'guest' : 'host'], betweenDuels: !!data.duel.result } : null,
      };
    })
    .sort((a, b) => Number(b.yourMove) - Number(a.yourMove) || b.lastMoveAt - a.lastMoveAt);
}

// Which id a new room of this player's gets. A room still waiting for an opponent is used again;
// then their first room, if its duel is over (older versions of the app only find that one); then
// an id that's free; then another finished duel's. Never one with a duel under way.
export function pickRoomId(rooms, name, isPlayer) {
  const byId = new Map(rooms.map(({ id, data }) => [id, data]));
  const ids = [name];
  for (let n = 2; n <= MAX_DUELS_AT_ONCE + 1; n += 1) if (!isPlayer(`${name}~${n}`)) ids.push(`${name}~${n}`);
  return ids.find((id) => byId.has(id) && !byId.get(id).opponent)
    || (byId.has(name) && !unfinished(byId.get(name)) ? name : null)
    || ids.find((id) => !byId.has(id))
    || ids.find((id) => !unfinished(byId.get(id)));
}

export const duelsGoing = (rooms, name) => rooms.filter(({ id, data }) => data && playsIn(id, data, name) && unfinished(data)).length;

// Rooms this player could join: waiting for an opponent, with the host's app open (it checks in
// every 30 seconds). A room for an invited friend shows only to them, first.
export function openRooms(rooms, name, now = Date.now()) {
  return rooms
    .filter(({ id, data }) => data && (data.host || id) !== name && data.opponent === '' && typeof data.lastSeen === 'number' && now - data.lastSeen < ROOM_FRESH_MS)
    .filter(({ data }) => !data.invited || (data.invited === name && !data.inviteDeclined))
    .map(({ id, data }) => ({ room: id, username: data.host || id, invitedYou: !!data.invited, match: data.format === 'match' }))
    .sort((a, b) => Number(b.invitedYou) - Number(a.invitedYou));
}

export function checkRoomForMore(rooms, name) {
  const going = duelsGoing(rooms, name);
  if (going >= MAX_DUELS_AT_ONCE) throw new RoomError(409, `You have ${going} unfinished duels. Finish or leave one first.`, 'resource-exhausted');
}

// The room a player opens. invited: a friend's username makes it private to them.
export function newRoom(host, { invited = '', format = 'duel', now = Date.now() } = {}) {
  const link = () => ({ card: { exists: false, defensePosition: false, user: '' } });
  return {
    host, opponent: '', invited, format, inviteDeclined: false, lastSeen: now,
    linkZones: [link(), link()], hostBoard: freshBoard(), guestBoard: freshBoard(),
  };
}
