// Replays of the last turns of a duel, for "Replay last turn" on the duel screen.
//
// Each time a room write adds lines to the duel log, the board as it then stands is saved as one
// frame: { at, turn, turnPlayer, phase, lines, boards }. A frame holds only what a player sees
// on the table: Life Points, the cards in the Monster and Spell & Trap Zones, the top card and
// size of each graveyard and banished pile, and how many cards are in each hand and Deck. The
// frames live in the "replays" collection, which the /db API doesn't serve, under the room's
// host; only the last KEEP_TURNS turns of the current duel are kept.
//
// GET /duel/replay hands a player the frames of their opponent's latest turn, with the board
// as it stood just before it, and with the opponent's face-down cards turned over.

export const REPLAYS = 'replays';
const KEEP_TURNS = 3;
const MAX_FRAMES_PER_TURN = 150;
const BOARDS = ['hostBoard', 'guestBoard'];

const slotCard = (slot) => (slot && slot.card ? slot.card : slot);
const image = (card) => {
  const images = card && Array.isArray(card.card_images) ? card.card_images : [];
  return (images[0] && (images[0].image_url_small || images[0].image_url)) || null;
};

// A card as a replay shows it.
const brief = (card) => ({
  id: card.id ?? null,
  name: typeof card.name === 'string' ? card.name.slice(0, 80) : '',
  image: image(card),
  type: typeof card.type === 'string' ? card.type.slice(0, 40) : '',
  atk: card.atk ?? null,
  def: card.def ?? null,
  set: !!card.set,
  defensePosition: !!card.defensePosition,
  materials: Array.isArray(card.xyzMaterials) ? card.xyzMaterials.length : 0,
});

const zoneRow = (row) => (Array.isArray(row) ? row : []).map((slot) => {
  const card = slotCard(slot);
  return card && card.exists ? brief(card) : null;
});

const pile = (list) => {
  const cards = Array.isArray(list) ? list.filter((c) => c && c.name) : [];
  return { count: cards.length, top: cards.length ? brief(cards[cards.length - 1]) : null };
};

export function snapshotBoard(board = {}) {
  return {
    lifePoints: typeof board.lifePoints === 'number' ? board.lifePoints : null,
    m1: zoneRow(board.m1),
    st: zoneRow(board.st),
    graveyard: pile(board.graveyard),
    banishedZone: pile(board.banishedZone),
    hand: Array.isArray(board.hand) ? board.hand.length : 0,
    deck: typeof board.deckCount === 'number' ? board.deckCount : null,
    extraDeck: typeof board.extraDeckCount === 'number' ? board.extraDeckCount : null,
  };
}

// The frame for a room write that added log lines, or null when it added none.
export function frameFor(previous, next) {
  const duel = next && next.duel;
  if (!duel || !Array.isArray(duel.log)) return null;
  const before = (previous && previous.duel && Array.isArray(previous.duel.log)) ? previous.duel.log : [];
  const sameDuel = previous && previous.duel && previous.duel.startedAt === duel.startedAt;
  // The log keeps its last entries only, so find where the old one ends in the new one.
  let added = duel.log;
  if (sameDuel && before.length) {
    const last = before[before.length - 1];
    const k = duel.log.findLastIndex((e) => e.at === last.at && e.text === last.text);
    added = k === -1 ? duel.log : duel.log.slice(k + 1);
  }
  if (!added.length) return null;
  return {
    at: added[added.length - 1].at,
    turn: duel.turn,
    turnPlayer: duel.turnPlayer,
    phase: duel.phase,
    lines: added.map((e) => e.text).slice(0, 12),
    boards: { hostBoard: snapshotBoard(next.hostBoard), guestBoard: snapshotBoard(next.guestBoard) },
  };
}

// The stored replay with this write's frame added (or the stored one unchanged).
export function addFrame(stored, previous, next) {
  const frame = frameFor(previous, next);
  if (!frame) return stored;
  const startedAt = next.duel.startedAt ?? null;
  const fresh = !stored || stored.startedAt !== startedAt;
  const frames = fresh ? [] : [...(stored.frames || [])];
  const ofTurn = frames.filter((f) => f.turn === frame.turn).length;
  if (ofTurn >= MAX_FRAMES_PER_TURN) frames.pop();
  frames.push(frame);
  const keepFrom = frame.turn - KEEP_TURNS + 1;
  return { startedAt, frames: frames.filter((f) => f.turn >= keepFrom) };
}

// Saves this room write's frame. Called in the same transaction as the room write.
export function recordReplay(db, host, previous, next) {
  if (!next || !next.duel) return;
  const stored = db.getDocument(REPLAYS, host);
  const updated = addFrame(stored, previous, next);
  if (updated !== stored) db.putDocument(REPLAYS, host, updated);
}

// The other player's latest turn, as `viewer` (a player in the room) gets it: { turn, player,
// frames }, where frames[0] is the board just before that turn began. null when there's none.
export function replayFor(stored, room, viewer) {
  if (!stored || !room || !room.duel || stored.startedAt !== (room.duel.startedAt ?? null)) return null;
  const frames = stored.frames || [];
  const theirs = frames.filter((f) => f.turnPlayer && f.turnPlayer !== viewer);
  if (!theirs.length) return null;
  const turn = theirs[theirs.length - 1].turn;
  const inTurn = frames.filter((f) => f.turn === turn);
  const firstIndex = frames.indexOf(inTurn[0]);
  const start = firstIndex > 0 ? { ...frames[firstIndex - 1], lines: [], start: true } : null;
  const viewerBoard = room.host === viewer ? 'hostBoard' : 'guestBoard';
  const hide = (frame) => ({
    ...frame,
    boards: Object.fromEntries(BOARDS.map((b) => {
      const board = frame.boards[b];
      if (b === viewerBoard || !board) return [b, board];
      const turnOver = (c) => (c && c.set ? { set: true, defensePosition: c.defensePosition, materials: 0 } : c);
      return [b, { ...board, m1: board.m1.map(turnOver), st: board.st.map(turnOver) }];
    })),
  });
  return { turn, player: inTurn[0].turnPlayer, frames: [...(start ? [start] : []), ...inTurn].map(hide) };
}
