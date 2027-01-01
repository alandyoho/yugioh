// Watching a friend's duel. Anyone who isn't playing in a room sees it with the players' hidden
// cards hidden: hands are card backs (only how many) and face-down cards on the field are just
// face-down cards. Everything else in a room (the field's face-up cards, graveyards, banished
// cards, Life Points, the phase and the duel log) is what both players can see anyway.
import { areFriends } from './deckSharing.js';
import { banishedFaceDown } from '../shared/hidden-cards.js';

const BOARDS = ['hostBoard', 'guestBoard'];
const cardIn = (z) => (z && z.card ? z.card : z);

const hiddenCard = (board, zone, i, card) => ({
  hidden: true, id: `hidden-${board}-${zone}-${i}`, name: 'Face-down card',
  exists: true, set: true, defensePosition: !!card.defensePosition,
});

// The room as someone who isn't playing sees it.
export function hideFromWatchers(room) {
  if (!room || typeof room !== 'object') return room;
  const out = { ...room };
  for (const name of BOARDS) {
    const board = room[name];
    if (!board || typeof board !== 'object') continue;
    const shown = { ...board };
    if (Array.isArray(board.hand)) shown.hand = board.hand.map((_, i) => ({ hidden: true, id: `hidden-${name}-hand-${i}`, name: 'Card in hand', exists: false }));
    for (const zone of ['m1', 'st']) {
      if (!Array.isArray(board[zone])) continue;
      shown[zone] = board[zone].map((slot, i) => {
        const card = cardIn(slot);
        return card && card.exists && card.set ? hiddenCard(name, zone, i, card) : slot;
      });
    }
    if (Array.isArray(board.banishedZone)) shown.banishedZone = board.banishedZone.map((c, i) => (banishedFaceDown(c) ? { ...hiddenCard(name, 'banishedZone', i, c), exists: false } : c));
    out[name] = shown;
  }
  return out;
}

// A room as the viewer (the account's usernames) may see it.
export function roomFor(names, room) {
  if (!room || typeof room !== 'object') return room;
  if (names && (names.has(room.host) || names.has(room.opponent))) return room;
  return hideFromWatchers(room);
}

// The duels under way that one of the player's friends is in, for "Watch": each
// { room, host, opponent, turn, turnPlayer }. Not the player's own.
export function liveDuels({ rooms, me, profiles }) {
  if (!me) return [];
  const byName = new Map(profiles.map((p) => [p.username, p]));
  const friend = (name) => !!name && areFriends(me, byName.get(name));
  return rooms
    .map(({ id, data }) => ({ host: data.host || id, ...data, id }))
    .filter((r) => r.opponent && r.duel && !r.duel.result && r.host !== me.username && r.opponent !== me.username)
    .filter((r) => friend(r.host) || friend(r.opponent))
    .map((r) => ({ room: r.id, host: r.host, opponent: r.opponent, turn: r.duel.turn || 1, turnPlayer: r.duel.turnPlayer || null }));
}
