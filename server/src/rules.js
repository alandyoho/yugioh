// Game rules the server applies to duel rooms, whichever screen or script made the move.
//
// Master Rule 2 Field Spells: only one Field Spell Card can be face-up on the whole field.
// When a player puts one face-up in their Field Zone, a face-up Field Spell in the other
// player's Field Zone is destroyed and goes to that player's graveyard. (Replacing your own is
// handled by the duel screens, which already send the old card to the graveyard.)

const BOARDS = ['hostBoard', 'guestBoard'];
export const FIELD_ZONE = 6; // index of the Field Zone in a board's "st" row

// The duel screens store a zone either as the card itself or as { card }.
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const isFaceUp = (card) => !!(card && card.exists && !card.set);
const fieldSpell = (doc, board) => {
  const row = doc && doc[board] && doc[board].st;
  return Array.isArray(row) ? cardIn(row[FIELD_ZONE]) : null;
};
// The same card still face-up there, as far as the stored copy can tell.
const sameCard = (a, b) => isFaceUp(a) && isFaceUp(b) && a.id === b.id && a.user === b.user;

export function applyFieldSpellRule(previous, next) {
  if (!next) return next;
  const newlyFaceUp = BOARDS.filter((board) => {
    const now = fieldSpell(next, board);
    return isFaceUp(now) && !sameCard(fieldSpell(previous, board), now);
  });
  // Exactly one player just put a Field Spell face-up: the other one's goes.
  if (newlyFaceUp.length !== 1) return next;
  const other = BOARDS.find((board) => board !== newlyFaceUp[0]);
  const destroyed = fieldSpell(next, other);
  if (!isFaceUp(destroyed)) return next;

  const board = next[other];
  const st = [...board.st];
  st[FIELD_ZONE] = { card: { defenseMode: false, exists: false } };
  const graveyard = [...(board.graveyard || []), { ...destroyed, exists: false, set: false, defensePosition: false }];
  return { ...next, [other]: { ...board, st, graveyard } };
}

export function applyRoomRules(previous, next) {
  return applyFieldSpellRule(previous, next);
}
