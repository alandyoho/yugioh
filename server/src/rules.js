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

const ownerOf = (doc, card, fallback) => (card && card.user && card.user === doc.opponent ? 'guestBoard' : card && card.user && card.user === doc.host ? 'hostBoard' : fallback);
const gone = (card) => { const { equippedTo, banishWhenLeaves, xyzMaterials, ...rest } = card; return { ...rest, exists: false, set: false, defensePosition: false }; };

// A card tied to the monster its effect Special Summoned (card.equippedTo with bond: true, set by
// the duel screen for Call of the Haunted, Premature Burial, Limit Reverse): when the card leaves
// the field, that monster is destroyed. (The other way round, the monster leaving, is the Equip
// rule below.)
export function applyBondRule(previous, next) {
  if (!previous || !next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const before = previous[boardName]?.st;
    if (!Array.isArray(before)) continue;
    before.forEach((slot, i) => {
      const card = cardIn(slot);
      const to = card && card.exists && card.equippedTo;
      if (!to || !to.bond) return;
      const now = cardIn(result[boardName]?.st?.[i]);
      if (now && now.exists && now.id === card.id) return; // still there
      const target = cardIn(result[to.board]?.m1?.[to.index]);
      if (!target || !target.exists || (to.id !== undefined && target.id !== to.id)) return;
      const here = result[to.board];
      const m1 = [...here.m1];
      m1[to.index] = { card: { defenseMode: false, exists: false } };
      result = { ...result, [to.board]: { ...here, m1 } };
      const ownerBoard = ownerOf(result, target, to.board);
      const owner = result[ownerBoard] || {};
      const materials = (target.xyzMaterials || []).map(gone);
      // A monster that's banished when it leaves the field goes there instead.
      const updated = target.banishWhenLeaves
        ? { ...owner, banishedZone: [...(owner.banishedZone || []), gone(target)], graveyard: [...(owner.graveyard || []), ...materials] }
        : { ...owner, graveyard: [...(owner.graveyard || []), gone(target), ...materials] };
      result = { ...result, [ownerBoard]: updated };
    });
  }
  return result;
}

// A monster Special Summoned "but banish it when it leaves the field" (card.banishWhenLeaves):
// once it has left its Monster Zone, it's banished from wherever it went (graveyard or hand).
export function applyBanishOnLeaveRule(previous, next) {
  if (!previous || !next) return next;
  let result = next;
  for (const boardName of BOARDS) {
    const before = previous[boardName]?.m1;
    if (!Array.isArray(before)) continue;
    before.forEach((slot, i) => {
      const card = cardIn(slot);
      if (!card || !card.exists || !card.banishWhenLeaves) return;
      const now = cardIn(result[boardName]?.m1?.[i]);
      if (now && now.exists && now.id === card.id) return;
      for (const b of BOARDS) {
        for (const pile of ['graveyard', 'hand']) {
          const list = result[b]?.[pile];
          if (!Array.isArray(list)) continue;
          const k = list.map((c) => c && c.id === card.id && c.banishWhenLeaves).lastIndexOf(true);
          if (k < 0) continue;
          const moved = gone(list[k]);
          const ownerBoard = ownerOf(result, moved, b);
          const rest = list.filter((_, j) => j !== k);
          result = { ...result, [b]: { ...result[b], [pile]: rest } };
          const owner = result[ownerBoard];
          result = { ...result, [ownerBoard]: { ...owner, banishedZone: [...(owner.banishedZone || []), moved] } };
          return;
        }
      }
    });
  }
  return result;
}

// Records the turn a monster arrived face-up in a Monster Zone (card.summonedTurn), for cards
// that "cannot attack the turn they are Summoned" (shared/restrictions.js). However it got
// there: Normal, Tribute, Special, Xyz or Fusion Summon, or an effect. A monster Set face-down
// isn't Summoned, and flipping one face-up later doesn't count.
export function applySummonTurnRule(previous, next) {
  const turn = next && next.duel && next.duel.turn;
  if (!turn) return next;
  let out = next;
  for (const board of ['hostBoard', 'guestBoard']) {
    const row = next[board] && next[board].m1;
    if (!Array.isArray(row)) continue;
    const before = (previous && previous[board] && previous[board].m1) || [];
    let changed = null;
    row.forEach((slot, i) => {
      const card = slot && slot.card ? slot.card : slot;
      if (!card || !card.exists || card.set || card.summonedTurn === turn) return;
      const old = before[i] && before[i].card ? before[i].card : before[i];
      const arrived = !(old && old.exists && old.id === card.id);
      if (!arrived) return;
      changed = changed || [...row];
      changed[i] = { ...card, summonedTurn: turn };
    });
    if (changed) out = { ...out, [board]: { ...out[board], m1: changed } };
  }
  return out;
}

// A monster's own original ATK change (card.originalAtk) lasts only while it's on the field: a
// card in the hand, graveyard or banished has its printed ATK again.
export function applyLeftFieldRule(next) {
  let out = next;
  for (const board of ['hostBoard', 'guestBoard']) {
    for (const pile of ['hand', 'graveyard', 'banishedZone']) {
      const list = out && out[board] && out[board][pile];
      if (!Array.isArray(list) || !list.some((c) => c && c.originalAtk != null)) continue;
      out = { ...out, [board]: { ...out[board], [pile]: list.map((c) => {
        if (!c || c.originalAtk == null) return c;
        const { originalAtk, ...rest } = c;
        return rest;
      }) } };
    }
  }
  return out;
}

export function applyRoomRules(previous, next, options) {
  const linked = applyBondRule(previous, next);
  return applyDuelRules(previous, applyLeftFieldRule(applySummonTurnRule(previous, applyBanishOnLeaveRule(previous, applyEquipRule(applyXyzMaterialRule(applyFieldSpellRule(previous, linked)))))), options);
}
