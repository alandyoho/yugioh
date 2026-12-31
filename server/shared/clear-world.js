// Clear World: each player receives effects for the Attributes of the monsters they control. The player
// controlling a face-up Clear Vice Dragon is unaffected.
//   LIGHT hand shown (the phone's handCardFlip)   DARK no attacks with 2+ monsters (simple-rules.js)
//   EARTH, WATER a prompt (duel.followUps), FIRE 1000 damage, WIND 500 LP per Spell (top-rules.js)
const on = (slot) => { const c = slot && slot.card ? slot.card : slot; return c && c.exists ? c : null; };
const up = (c) => !!c && !c.set && !c.negated;
const rowOf = (b, row) => ((b && b[row]) || []).map(on).filter(Boolean);

// The face-up Clear World whose effect for this Attribute the player on `board` receives, or null.
export function clearWorldOn(board, other, attribute) {
  const world = [board, other].flatMap((b) => rowOf(b, 'st')).find((c) => up(c) && c.name === 'Clear World');
  if (!world || rowOf(board, 'm1').some((c) => up(c) && c.name === 'Clear Vice Dragon')) return null;
  return rowOf(board, 'm1').some((c) => !c.set && c.attribute === attribute) ? world : null;
}
