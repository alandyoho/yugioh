// What a player just drew, for the cards that react to it (moments.js):
//   duel.drew { n, turn, phase, by, how: 'normal' | 'effect', ids }   n goes up by one each time
export function noteDrew(duel, by, cards, how) {
  if (!duel || !cards.length) return duel;
  const n = ((duel.drew && duel.drew.n) || 0) + 1;
  return { ...duel, drew: { n, turn: duel.turn ?? null, phase: duel.phase || null, by, how, ids: cards.map((c) => c.id), ...(cards.length && cards.every((c) => c.uid) ? { uids: cards.map((c) => c.uid) } : {}) } };
}
// The draw an update made, or null.
export const newDraw = (before, after) => { const d = after && after.drew; return d && d.n !== ((before && before.drew && before.drew.n) || 0) ? d : null; };
