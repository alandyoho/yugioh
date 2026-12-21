// Game rules the server applies to duel rooms, whichever screen or script made the move.
//
// Master Rule 2 Field Spells: only one Field Spell Card can be face-up on the whole field.
// When a player puts one face-up in their Field Zone, a face-up Field Spell in the other
// player's Field Zone is destroyed and goes to that player's graveyard. (Replacing your own is
// handled by the duel screens, which already send the old card to the graveyard.)

import { applyDuelRules } from './duel.js';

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

// Xyz Materials: an Xyz Monster keeps its materials (card.xyzMaterials) only while it is in a
// Monster Zone. Wherever else it ends up (graveyard, banished, hand, a Spell & Trap Zone), its
// materials go to the graveyard of that board. Checking where the card is, rather than which
// write moved it, keeps this right whatever order the screens save the zones in.
export function applyXyzMaterialRule(next) {
  if (!next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const board = result[boardName];
    if (!board) continue;
    const freed = [];
    const changed = {};
    for (const [zone, slots] of Object.entries(board)) {
      if (zone === 'm1' || !Array.isArray(slots)) continue;
      let touched = false;
      const cleaned = slots.map((slot) => {
        const card = cardIn(slot);
        if (!card || !Array.isArray(card.xyzMaterials) || !card.xyzMaterials.length) return slot;
        touched = true;
        freed.push(...card.xyzMaterials);
        const { xyzMaterials, ...rest } = card;
        return slot && slot.card ? { ...slot, card: rest } : rest;
      });
      if (touched) changed[zone] = cleaned;
    }
    if (!freed.length) continue;
    const graveyard = [...(changed.graveyard || board.graveyard || []), ...freed.map((c) => ({ ...c, exists: false, set: false, defensePosition: false }))];
    result = { ...result, [boardName]: { ...board, ...changed, graveyard } };
  }
  return result;
}

// Equip Spells: an equipped card (card.equippedTo = { board, index, id }) stays only while that
// monster is still face-up or face-down in that Monster Zone. Once the monster leaves, the
// equipped card goes to its owner's graveyard, as the rules say.
export function applyEquipRule(next) {
  if (!next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const board = result[boardName];
    if (!board || !Array.isArray(board.st)) continue;
    board.st.forEach((slot, i) => {
      const card = cardIn(slot);
      const to = card && card.exists && card.equippedTo;
      if (!to || typeof to !== 'object') return;
      const target = cardIn(result[to.board]?.m1?.[to.index]);
      if (target && target.exists && (to.id === undefined || target.id === to.id)) return;
      const ownerBoard = card.user && card.user === result.opponent ? 'guestBoard' : card.user && card.user === result.host ? 'hostBoard' : boardName;
      const here = result[boardName];
      const st = [...here.st];
      st[i] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [boardName]: { ...here, st } };
      const { equippedTo, ...rest } = card;
      const owner = result[ownerBoard] || {};
      result = { ...result, [ownerBoard]: { ...owner, graveyard: [...(owner.graveyard || []), { ...rest, exists: false, set: false, defensePosition: false }] } };
    });
  }
  return result;
}

export function applyRoomRules(previous, next, options) {
  return applyDuelRules(previous, applyEquipRule(applyXyzMaterialRule(applyFieldSpellRule(previous, next))), options);
}
