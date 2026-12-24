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
