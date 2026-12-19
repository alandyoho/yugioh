// Card search against the public YGOPRODeck API (v7). This replaces the old "searchResults"
// Cloud Function, which called the retired v5 API and ran on a Node runtime Firebase no longer
// supports. Returns the same shape the function did: { data: { [cardId]: card } }, or
// { data: false } when the search fails.
const API = 'https://db.ygoprodeck.com/api/v7/cardinfo.php';
const TYPE_FILTERS = {
  spells: 'Spell Card',
  traps: 'Trap Card',
};
const MONSTER_EXCLUDES = new Set(['Spell Card', 'Trap Card', 'Skill Card', 'Token']);

export default async function searchCards({ name, type }) {
  const params = new URLSearchParams({ fname: name || '', sort: 'name', num: '25', offset: '0' });
  if (TYPE_FILTERS[type]) params.set('type', TYPE_FILTERS[type]);
  try {
    const response = await fetch(`${API}?${params.toString()}`);
    // The API answers 400 with an "error" message when nothing matches.
    if (response.status === 400) return { data: {} };
    if (!response.ok) throw new Error(`Card search failed with HTTP ${response.status}`);
    const { data = [] } = await response.json();
    const cards = type === 'monsters' ? data.filter(card => !MONSTER_EXCLUDES.has(card.type)) : data;
    const byId = {};
    for (const card of cards.slice(0, 10)) byId[card.id] = card;
    return { data: byId };
  } catch (err) {
    console.warn(err);
    return { data: false };
  }
}
