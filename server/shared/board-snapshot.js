// A board as a small picture shows it: the replay of a turn (server/src/replay.js) and the
// screen for watching a friend's duel. Only what the room holds, so a watcher's copy of the room
// (server/src/spectate.js) gives a watcher's picture.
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

// A hand, card by card: only for the player whose hand it is.
export const snapshotCards = (list) => (Array.isArray(list) ? list : []).filter((c) => c && c.name).map(brief);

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
