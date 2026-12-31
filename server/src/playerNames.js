// Changing the name a player is shown by: POST /players/rename { username, name }. Only the label
// changes; the username stays their permanent ID (shared/player-names.js).
export class NameError extends Error {
  constructor(status, message, code = 'invalid-argument') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const NAME_MIN = 3, NAME_MAX = 16;
export function nameProblem(name) {
  if (typeof name !== 'string' || name.length < NAME_MIN || name.length > NAME_MAX) return `Use ${NAME_MIN} to ${NAME_MAX} characters.`;
  if (!/^[A-Za-z0-9_]+$/.test(name)) return 'Use only letters, numbers and _.';
  if (!/^[A-Za-z]/.test(name)) return 'Start with a letter.';
  return null;
}

// Someone else's name, or someone else's ID (also one they no longer show). Capitals don't make a
// different name. profiles: [{ id, data }]
export function nameTaken(profiles, name, except = null) {
  const wanted = String(name).toLowerCase();
  return profiles.some(({ id, data }) => id !== except && (id.toLowerCase() === wanted || String((data && data.shownName) || '').toLowerCase() === wanted));
}

export const namesOfAll = (profiles) => Object.fromEntries(profiles.filter(({ id, data }) => data && data.shownName && data.shownName !== id).map(({ id, data }) => [id, data.shownName]));

// Call it inside a transaction.
export function changeName(db, id, name, { botName = null } = {}) {
  const profiles = db.listDocuments('users');
  const mine = profiles.find((p) => p.id === id);
  if (!mine) throw new NameError(404, 'No such player', 'not-found');
  if (id === botName) throw new NameError(403, "The practice bot can't be renamed", 'permission-denied');
  // Back to the first name, whatever it looks like.
  if (name !== id) {
    const problem = nameProblem(name);
    if (problem) throw new NameError(400, problem);
    if (nameTaken(profiles, name, id)) throw new NameError(409, 'That username is taken.', 'already-exists');
  }
  const { shownName: _, ...rest } = mine.data;
  db.putDocument('users', id, name === id ? rest : { ...rest, shownName: name });
}
