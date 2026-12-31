// What the badges for Decks and friends count (shared/badges.js, those with `kept`). Unlike duels
// these leave no record, and a Deck can be deleted, so the most a player ever had is kept:
// milestones/<username> = { built, friends, at: { badge: when it was earned } }.
//
//   built     their Decks with at least 40 cards in the Main Deck. One whose Main Deck is still that of
//             a starter Deck, of the friend's it was copied from or of another of theirs doesn't count
//   friends   players who are their friend and they theirs, without the practice bot
import crypto from 'node:crypto';
import { BADGES } from '../shared/badges.js';
import { cardCount, copiesOf } from '../shared/side-deck.js';
import { areFriends } from './deckSharing.js';

export const MILESTONES = 'milestones';
const DECK_MIN = 40;

// The same for two Main Decks with the same cards, in any order. cards: [{ name, quantity }]
export function deckPrint(cards) {
  const copies = {};
  for (const card of cards || []) if (card && card.name) copies[card.name] = (copies[card.name] || 0) + copiesOf(card);
  return crypto.createHash('sha1').update(JSON.stringify(Object.entries(copies).sort(([a], [b]) => (a < b ? -1 : 1)))).digest('hex').slice(0, 16);
}

// starters: the deckPrints of the starter Decks. botName: () => the practice bot's, or null.
export function createMilestones(db, { starters, botName }) {
  const count = (username) => {
    const mine = db.getDocument('users', username);
    const list = (field) => [...new Set(mine && Array.isArray(mine[field]) ? mine[field] : [])];
    const built = new Set();
    for (const name of list('decks')) {
      const deck = db.getDocument('decks', `${username}-${name}`);
      if (!deck || cardCount(deck.mainDeck) < DECK_MIN) continue;
      const print = deckPrint(deck.mainDeck);
      if (print !== deck.copyOf && !starters.has(print)) built.add(print);
    }
    const bot = botName();
    return { built: built.size, friends: list('friends').filter((name) => name !== bot && areFriends({ ...mine, username }, { ...db.getDocument('users', name), username: name })).length };
  };
  return {
    of: (username) => db.getDocument(MILESTONES, username),
    // Counts them again and answers what's kept.
    record(username, now = Date.now()) {
      const before = db.getDocument(MILESTONES, username) || { built: 0, friends: 0, at: {} };
      const has = count(username);
      const next = { built: Math.max(before.built, has.built), friends: Math.max(before.friends, has.friends), at: { ...before.at } };
      for (const b of BADGES) if (b.kept && !next.at[b.id] && b.count(next) >= b.goal) next.at[b.id] = now;
      if (next.built !== before.built || next.friends !== before.friends || Object.keys(next.at).length !== Object.keys(before.at).length) db.putDocument(MILESTONES, username, next);
      return next;
    },
    forget: (username) => db.deleteDocument(MILESTONES, username),
  };
}
