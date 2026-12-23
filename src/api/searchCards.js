// Card search. Normally the game server's card library (see the server's cardSearch.js);
// YGOPRODeck's public API (v7) only when the server has none. This replaces the old "searchResults"
// Cloud Function, which called the retired v5 API and ran on a Node runtime Firebase no longer
// supports. Returns the same shape the function did: { data: { [cardId]: card } }, or
// { data: false } when the search fails, plus total: how many cards match in all (results come
// 50 at a time; offset asks for the next ones).
import { searchCardLibrary } from '../../backend/client';

const API = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';
// The game follows Master Rule 2, so only cards released in English before Master Rule 3
// arrived (the first Pendulum cards came out in the TCG on 2014-07-10) can be added to decks.
// That leaves out Pendulum and Link Monsters and every card printed after them.
export const LAST_CARD_DATE = '2014-07-09';
const TYPE_FILTERS = {
  spells: 'Spell Card',
  traps: 'Trap Card',
};
const MONSTER_EXCLUDES = new Set(['Spell Card', 'Trap Card', 'Skill Card', 'Token']);

// Results are keyed "#<id>" rather than by id: JavaScript lists number-like keys in number
// order, which would lose the best-match-first order.
const keyed = (cards) => {
  const byKey = {};
  for (const card of cards) byKey[`#${card.id}`] = card;
  return byKey;
};

// Searches the game server's card library first (instant, names and card text, only cards
// in the game's pool). Only if the server has no card library does it ask YGOPRODeck.
// filters: see the server's cardSearch.js. YGOPRODeck searches ignore them.
export default async function searchCards({ name, type, filters, sort, limit = 50, offset = 0 }) {
  try {
    const { cards, total } = await searchCardLibrary(name, type, limit, filters, sort, offset);
    return { data: keyed(cards), total };
  } catch (err) {
    if (err && err.status !== 503) {
      console.warn(err);
      return { data: false };
    }
  }
  if (offset) return { data: {}, total: 0 };
  return searchYgoprodeck({ name, type });
}

async function searchYgoprodeck({ name, type }) {
  const params = new URLSearchParams({ fname: name || '', sort: 'name', num: '25', offset: '0', enddate: LAST_CARD_DATE, dateregion: 'tcg_date' });
  if (TYPE_FILTERS[type]) params.set('type', TYPE_FILTERS[type]);
  try {
    const response = await fetch(`${API}?${params.toString()}`);
    // The API answers 400 with an "error" message when nothing matches.
    if (response.status === 400) return { data: {} };
    if (!response.ok) throw new Error(`Card search failed with HTTP ${response.status}`);
    const { data = [] } = await response.json();
    const cards = type === 'monsters' ? data.filter(card => !MONSTER_EXCLUDES.has(card.type)) : data;
    return { data: keyed(cards.slice(0, 10)) };
  } catch (err) {
    console.warn(err);
    return { data: false };
  }
}
