// Sharing decks between friends (server.js routes these):
//
//   POST   /decks/send                   { from, deck, to }   send a copy of your deck to a friend
//   POST   /decks/rename                 { username, deck, name }   give one of your decks another name
//   GET    /decks/gifts?username=                             decks friends sent you
//   POST   /decks/gifts/:id/accept       { username }         add one to your decks
//   DELETE /decks/gifts/:id?username=                         turn one down
//   GET    /friends/:name/decks?username=                     a friend's decks, by name and size
//   POST   /friends/:name/decks/:deck/copy  { username }      copy one of them into your decks
//
// Only friends (each in the other's friends list) can see or send each other's decks. A sent
// deck is a copy taken when it's sent, kept in the "deckGifts" collection (which /db doesn't
// serve) until it's accepted or turned down.

export const GIFTS = 'deckGifts';
export const MAX_PENDING_GIFTS = 20;

export class ShareError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const areFriends = (a, b) => !!a && !!b && a.username !== b.username
  && Array.isArray(a.friends) && a.friends.includes(b.username)
  && Array.isArray(b.friends) && b.friends.includes(a.username);

const quantity = (card) => Number(card && card.quantity) || 1;
export const deckSize = (deck) => ({
  main: (deck && Array.isArray(deck.mainDeck) ? deck.mainDeck : []).reduce((n, c) => n + quantity(c), 0),
  extra: (deck && Array.isArray(deck.extraDeck) ? deck.extraDeck : []).reduce((n, c) => n + quantity(c), 0),
});

// Just the cards: a deck as it's copied to someone else.
export const deckCopy = (deck) => ({
  mainDeck: structuredClone(Array.isArray(deck.mainDeck) ? deck.mainDeck : []),
  extraDeck: structuredClone(Array.isArray(deck.extraDeck) ? deck.extraDeck : []),
  ...(Array.isArray(deck.sideDeck) && deck.sideDeck.length ? { sideDeck: structuredClone(deck.sideDeck) } : {}),
});

// A deck's name as it's stored: no slashes (it's part of the deck's id), and not too long.
export const cleanDeckName = (wanted) => String(wanted ?? '').replace(/\//g, '-').trim().slice(0, 60).trim();

// A name for a copy among the player's decks: the wanted one, or with " (2)", " (3)"... added.
export function freeDeckName(wanted, taken) {
  const base = cleanDeckName(wanted) || 'Deck';
  let name = base;
  for (let n = 2; taken(name); n += 1) name = `${base} (${n})`;
  return name;
}
