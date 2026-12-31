import { shownName, withShownNames } from '../../server/shared/player-names.js';

// The names players are shown by, as the server last sent them (backend/client.js). The app goes by
// usernames everywhere, which never change; these are for the screen only.
let now = { names: {}, inDuel: {} };
const duels = new Map(); // whoever shows a duel -> its players' usernames
const listeners = new Set();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function update(names) {
  // Texts in a duel only swap the names of its own players: another player's could be a word on a card.
  const inDuel = Object.fromEntries([...duels.values()].flat().filter((id) => id && Object.hasOwn(names, id)).map((id) => [id, names[id]]));
  if (same(names, now.names) && same(inDuel, now.inDuel)) return;
  now = { names, inDuel };
  for (const listener of [...listeners]) listener();
}

export const setPlayerNames = (names) => { if (names && typeof names === 'object') update(names); };
export const setMyName = (username, name) => {
  const { [username]: _, ...rest } = now.names;
  update(name === username ? rest : { ...rest, [username]: name });
};
// owner: the screen showing the duel. No players: it's gone.
export const setDuelPlayers = (owner, players) => {
  if (players) duels.set(owner, players);
  else duels.delete(owner);
  update(now.names);
};

export const subscribeNames = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const currentNames = () => now;

export const shown = (username) => shownName(username, now.names);
// For a sentence in a duel, with its players' usernames in it.
export const duelText = (text) => withShownNames(text, now.inDuel);
