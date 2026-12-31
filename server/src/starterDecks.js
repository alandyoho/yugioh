// Starter and Structure Decks a player can copy into their own decks (starter-decks.json),
// built from the card library (cardSearch.js) so copying never asks YGOPRODeck.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deckProblems } from '../shared/banlist.js';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'starter-decks.json');
// Each card in starter-decks.json says whether it goes in the Extra Deck ("extra": true).

export function createStarterDecks(cards, { file = FILE } = {}) {
  const { decks } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byId = new Map(decks.map((d) => [d.id, d]));
  const count = (deck, extra) => deck.cards.reduce((n, c) => (!!c.extra === extra ? n + c.qty : n), 0);
  const pictureOf = (name) => {
    const card = cards.card(name);
    const image = card && card.card_images && card.card_images[0];
    return image ? { image_url: image.image_url, image_url_small: image.image_url_small } : null;
  };
  const summary = (deck) => ({
    id: deck.id, title: deck.title, product: deck.product, kind: deck.kind, released: deck.released,
    mainCount: count(deck, false), extraCount: count(deck, true),
    cover: { name: deck.cover, ...pictureOf(deck.cover) }, swaps: deck.swaps,
  });

  return {
    // Every Main Deck: [[{ name, quantity }]] (milestones.js).
    mains: () => decks.map((deck) => deck.cards.filter((c) => !c.extra).map((c) => ({ name: c.name, quantity: c.qty }))),
    // null without a card library.
    list() {
      if (cards.card('') === undefined) return null;
      return decks.map(summary);
    },
    // The whole list, for a preview: undefined for an unknown deck, null without a card library.
    get(id) {
      const deck = byId.get(id);
      if (!deck) return undefined;
      if (cards.card('') === undefined) return null;
      return {
        ...summary(deck),
        cards: deck.cards.map((c) => {
          const card = cards.card(c.name);
          return { name: c.name, qty: c.qty, type: card ? card.type : null, extra: !!c.extra, ...pictureOf(c.name) };
        }),
      };
    },
    // The deck as the app stores it: { mainDeck, extraDeck }, one entry per card with its quantity.
    // stored(id) gives a card's saved copy on this server (its pictures there), if any.
    build(id, stored = () => null) {
      const deck = byId.get(id);
      if (!deck) return undefined;
      const mainDeck = [];
      const extraDeck = [];
      for (const { name, qty, extra } of deck.cards) {
        const source = cards.card(name);
        if (!source) throw new Error(`The card library has no "${name}"`);
        const { card_sets, card_prices, ...card } = structuredClone(source);
        const saved = stored(String(card.id));
        if (saved && saved.card_images && saved.card_images[0]) {
          card.card_images[0].image_url = saved.card_images[0].image_url;
          card.card_images[0].image_url_small = saved.card_images[0].image_url_small;
        }
        card.quantity = qty;
        card.set = false;
        (extra ? extraDeck : mainDeck).push(card);
      }
      const built = { mainDeck, extraDeck };
      const problems = deckProblems(built);
      if (problems.length) throw new Error(`${deck.title} isn't legal: ${problems.join(' ')}`);
      return { deck: built, title: deck.title };
    },
  };
}
