// A finished duel's moves, as they're stored and sent (server/src/duelHistory.js).
//   frame: { turn, turnPlayer, phase, lines, boards: { hostBoard, guestBoard }, wholeTurn? }
// with boards as board-snapshot.js makes them, and `cards`, the hand. The same cards are in almost
// every frame, so packed each is written once: { cards: [card], frames } with numbers for cards.
const BOARDS = ['hostBoard', 'guestBoard'];

// The frames with fn run on every card (null for an empty zone stays null).
export function mapCards(frames, fn) {
  const one = (c) => (c == null ? null : fn(c));
  const pile = (p) => (p ? { ...p, top: one(p.top) } : p);
  const board = (b) => (b ? { ...b, m1: (b.m1 || []).map(one), st: (b.st || []).map(one), graveyard: pile(b.graveyard), banishedZone: pile(b.banishedZone), ...(b.cards ? { cards: b.cards.map(one) } : {}) } : b);
  return frames.map((f) => ({ ...f, boards: Object.fromEntries(BOARDS.map((k) => [k, board(f.boards[k])])) }));
}

export function packMoves(frames) {
  const cards = [], known = new Map();
  const packed = mapCards(frames, (c) => {
    const key = JSON.stringify(c);
    if (!known.has(key)) { known.set(key, cards.length); cards.push(c); }
    return known.get(key);
  });
  return { cards, frames: packed };
}
export const unpackMoves = ({ cards, frames }) => mapCards(frames, (n) => cards[n] || null);
