// Rematches: once a duel is over, either player can ask for another in the same room. The first
// to ask is recorded in room.rematch; when the other asks too (the practice bot always does),
// the room starts over: fresh boards, a new coin toss, and each player's Deck is dealt again
// from their deck when their duel screen asks (duelDecks.js deals once per duel.startedAt).
import { newDuel } from './duel.js';

export class RematchError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const zones = (n, extra = { defenseMode: false }) => Array.from({ length: n }, () => ({ card: { exists: false, ...extra } }));
// The board a new room starts with (backend/methods.js hostDuel).
export const freshBoard = () => ({
  lifePoints: 8000,
  requestingAccessToGraveyard: { popupVisible: false, approved: false },
  requestingAccessToHand: { popupVisible: false, approved: false },
  hand: [],
  link: zones(2, {}),
  st: zones(8),
  m1: zones(7),
  m2: zones(5),
  graveyard: [],
  extraDeck: [],
  banishedZone: [],
});

// Returns { room, started, waitingFor }. room is the room to save.
export function applyRematch(room, username, { now = Date.now(), random = Math.random } = {}) {
  if (!room) throw new RematchError(404, 'That duel room is gone');
  const players = [room.host, room.opponent];
  if (!room.opponent || !players.includes(username)) throw new RematchError(403, "You aren't in this duel");
  if (!room.duel || !room.duel.result) throw new RematchError(409, 'The duel isn\'t over yet');
  const asked = [...new Set([...(Array.isArray(room.rematch) ? room.rematch : []).filter((p) => players.includes(p)), username])];
  const other = players.find((p) => p !== username);
  if (!asked.includes(other)) return { room: { ...room, rematch: asked }, started: false, waitingFor: other };
  const { rematch, ...rest } = room;
  const duel = newDuel(room, now, random);
  duel.log = [{ at: now, text: 'Rematch!' }, ...duel.log];
  return {
    room: { ...rest, hostBoard: freshBoard(), guestBoard: freshBoard(), linkZones: zones(2, { defensePosition: false, user: '' }), duel, rematch: [] },
    started: true,
    waitingFor: null,
  };
}
