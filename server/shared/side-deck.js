// The Side Deck: up to 15 cards kept beside a Deck. Between the duels of a Match a player may swap
// them, one for one, with cards in their Main or Extra Deck. The next Match starts from the Deck as
// it was saved.
export const SIDE_MAX = 15;

// Fusion, Synchro, XYZ and Link monsters (Pendulum versions included) live in the Extra Deck.
// The card database marks them with a frame type; the old type-name list missed the
// Pendulum versions and Toon fusions.
const EXTRA_DECK_FRAMES = ['fusion', 'synchro', 'xyz', 'link'];
const EXTRA_DECK_TYPE = /\b(Fusion|Synchro|XYZ|Link) /;
export function isExtraDeckCard(card) {
  if (!card) return false;
  const frame = (card.frameType || '').split('_')[0];
  if (frame) return EXTRA_DECK_FRAMES.includes(frame);
  return EXTRA_DECK_TYPE.test(card.type || ''); // cards saved without a frame type
}

export const PILES = ['mainDeck', 'extraDeck', 'sideDeck'];
const listOf = (deck, pile) => (deck && Array.isArray(deck[pile]) ? deck[pile].filter((c) => c && c.id != null) : []);
export const copiesOf = (card) => Math.max(1, Math.min(3, Number(card && card.quantity) || 1));
export const cardCount = (list) => (Array.isArray(list) ? list : []).reduce((n, card) => n + copiesOf(card), 0);

// How many copies of each card are in each pile, by card id: what a phone sends after swapping.
export const layoutOf = (deck) => Object.fromEntries(PILES.map((pile) => {
  const counts = {};
  for (const card of listOf(deck, pile)) counts[card.id] = (counts[card.id] || 0) + copiesOf(card);
  return [pile, counts];
}));

// The saved deck rearranged as `layout` says, or null when that isn't a fair swap of it: the same
// cards in all, as many in the Side Deck as before, and Extra Deck monsters never in the Main Deck.
export function arrangeDeck(saved, layout) {
  if (!layout || typeof layout !== 'object') return null;
  const cards = new Map();
  const left = new Map();
  for (const pile of PILES) for (const card of listOf(saved, pile)) {
    const id = String(card.id);
    if (!cards.has(id)) cards.set(id, card);
    left.set(id, (left.get(id) || 0) + copiesOf(card));
  }
  const out = {};
  for (const pile of PILES) {
    out[pile] = [];
    for (const [id, n] of Object.entries(layout[pile] || {})) {
      const card = cards.get(id);
      if (!card || !Number.isInteger(n) || n < 1 || n > left.get(id)) return null;
      if (pile !== 'sideDeck' && isExtraDeckCard(card) !== (pile === 'extraDeck')) return null;
      left.set(id, left.get(id) - n);
      out[pile].push({ ...card, quantity: n });
    }
  }
  if ([...left.values()].some((n) => n) || cardCount(out.sideDeck) !== cardCount(listOf(saved, 'sideDeck'))) return null;
  return { ...saved, ...out };
}

// Moves one copy of a card from one pile of a saved deck to another. Returns the two lists that
// changed, or null when there's no such card, or no room in the Side Deck.
export function moveCopy(deck, id, from, to) {
  const source = listOf(deck, from);
  const target = listOf(deck, to);
  const card = source.find((c) => c.id == id);
  if (!card || (to === 'sideDeck' && cardCount(target) >= SIDE_MAX)) return null;
  const there = target.find((c) => c.id == id);
  return {
    [from]: source.flatMap((c) => (c !== card ? [c] : copiesOf(c) > 1 ? [{ ...c, quantity: copiesOf(c) - 1 }] : [])),
    [to]: there ? target.map((c) => (c === there ? { ...c, quantity: copiesOf(c) + 1 } : c)) : [...target, { ...card, quantity: 1 }],
  };
}
