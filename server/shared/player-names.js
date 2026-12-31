// What players are called on screen.
//
// A player's username is their permanent ID: it's the key of their profile, Decks, friends, duels
// and stats, it's in every duel's log and on every card in it, and it never changes. The name shown
// is a label on top (users/<ID>.shownName), so it can change at any time, also in the middle of a
// duel. Everything stored goes by the ID; names are put in when a text is shown or sent.
//
// names: { ID: shown name }, only for the players whose two differ.
export const shownName = (id, names) => (typeof id === 'string' && names && Object.hasOwn(names, id) ? names[id] : id);

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LETTER = 'A-Za-z0-9_-';
let last = { key: null, find: null };
// Every ID in a text, as a whole word, in one go. No shown name is another player's ID
// (server/src/playerNames.js), so doing it twice changes nothing.
export function withShownNames(text, names) {
  const ids = names ? Object.keys(names) : [];
  if (typeof text !== 'string' || !text || !ids.length) return text;
  const key = ids.join('\n');
  if (last.key !== key) last = { key, find: new RegExp(`(?<![${LETTER}])(?:${ids.sort((a, b) => b.length - a.length).map(escaped).join('|')})(?![${LETTER}])`, 'g') };
  return text.replace(last.find, (id) => names[id]);
}
