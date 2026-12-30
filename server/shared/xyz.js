// Xyz Materials (card.xyzMaterials): how many a monster has, and detaching them as a cost. A
// detached material goes to its owner's graveyard (material.user; boards by username).

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

export const materialsOf = (card) => ((card && card.xyzMaterials) || []).length;

// Detaches n materials (the oldest first) from the monster in zone index of board.m1. board is
// changed in place, so pass a copy; other is the other player's board, for a material they own.
// Returns the detached materials, or null if the monster doesn't have n.
export function detach({ board, other, index, n, owner }) {
  const slot = board.m1[index];
  const card = cardIn(slot);
  if (!card || materialsOf(card) < n) return null;
  const mats = [...card.xyzMaterials];
  const gone = mats.splice(0, n);
  const updated = { ...card, xyzMaterials: mats };
  board.m1[index] = slot && slot.card ? { ...slot, card: updated } : updated;
  for (const m of gone) {
    const home = other && owner && m.user && m.user !== owner ? other : board;
    home.graveyard = [...(home.graveyard || []), leaving(m)];
  }
  return gone;
}

// Detaching from a chosen monster on either side (Kurivolt, Overlay Owl): the materials go to the
// graveyard of the player whose board the monster is on, as every other detach does.
export function detachFromChosen({ mine, theirs, side, index, taken }) {
  const board = side === 'mine' ? mine : theirs;
  const slot = board.m1[index], here = slot && slot.card ? slot.card : slot;
  const materials = (here && here.xyzMaterials) || [];
  const left = { ...here, xyzMaterials: materials.filter((_, i) => !taken.includes(i)) };
  const m1 = [...board.m1];
  m1[index] = slot && slot.card ? { ...slot, card: left } : left;
  const after = { ...board, m1, graveyard: [...(board.graveyard || []), ...taken.map((i) => ({ ...materials[i], exists: false, set: false, defensePosition: false }))] };
  return side === 'mine' ? { mine: after, theirs } : { mine, theirs: after };
}
