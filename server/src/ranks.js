// Each player's rank (shared/ranks.js), sent wherever their picture is. Worked out from the duel
// records like the badges, so nothing is stored. Kept in memory until another duel is recorded or
// the player finishes a lesson: lists of players ask for everyone's at once. (XP drops with time,
// but never past the rank's floor.)
import { xpOf } from '../shared/xp.js';
import { RECORDS } from './duelRecords.js';

export function createRanks(db, tutorialCollection) {
  const count = db.raw.prepare('SELECT COUNT(*) AS n, MAX(id) AS last FROM documents WHERE collection = ?');
  let at = null, records = null, known = new Map();
  // The rank's id, or null.
  return function rankOf(username) {
    if (!username) return null;
    const { n, last } = count.get(RECORDS);
    const now = `${n} ${last}`;
    if (now !== at) { at = now; records = null; known = new Map(); }
    const tutorial = db.getDocument(tutorialCollection, username);
    const units = Object.keys((tutorial && tutorial.units) || {}).length;
    const kept = known.get(username);
    if (kept && kept.units === units) return kept.rank;
    if (!records) records = db.listDocuments(RECORDS).map(({ data }) => data);
    const { rank } = xpOf(records, username, tutorial);
    known.set(username, { units, rank });
    return rank;
  };
}
