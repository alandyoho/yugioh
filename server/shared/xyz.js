// Xyz Materials (card.xyzMaterials): how many a monster has, and detaching them as a cost. A
// detached material goes to its owner's graveyard (material.user; boards by username).

import { sameCopy } from './copies.js';

const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const leaving = (card) => ({ ...card, exists: false, set: false, defensePosition: false, highlighted: false, counters: 0 });

// What can be detached in place of 1 of a monster's own materials, for its effect: its equipped Xyz Unit or
// Rising Sun Slash, a material of your Number 19: Freezadon (once per turn), a card of your hand banished
// face-down (Xyz Override, once per turn for each player). [{ card, kind, index, side? }]
export function standIns({ mine, theirs, index, me, turn }) {
  const up = (c, name) => !!c && c.exists && !c.set && !c.negated && c.name === name;
  const here = cardIn(((mine && mine.m1) || [])[index]);
  if (!here || !here.exists) return [];
  const out = [];
  ((mine && mine.st) || []).forEach((slot, i) => { const c = cardIn(slot); if ((up(c, 'Xyz Unit') || up(c, 'Rising Sun Slash')) && c.equippedTo && sameCopy(c.equippedTo, here)) out.push({ card: c, kind: 'equip', index: i }); });
  ((mine && mine.m1) || []).forEach((slot, i) => { const c = cardIn(slot); if (i !== index && up(c, 'Number 19: Freezadon') && c.standInTurn !== turn) (c.xyzMaterials || []).forEach((m, k) => out.push({ card: m, kind: 'freezadon', index: i, material: k })); });
  const field = [['mine', mine], ['theirs', theirs]].flatMap(([side, b]) => ((b && b.st) || []).map((slot, i) => ({ c: cardIn(slot), side, i }))).find((x) => up(x.c, 'Xyz Override') && (x.c.overrideTurns || {})[me] !== turn);
  if (field) ((mine && mine.hand) || []).forEach((c, i) => { if (c) out.push({ card: c, kind: 'override', index: i, side: field.side, at: field.i }); });
  return out;
}
// Only 1 of Freezadon's materials and 1 card of the hand: why these can't be used together, or null.
export const standInProblem = (used) => (used.filter((x) => x.kind === 'freezadon').length > 1 ? 'Number 19: Freezadon can only stand in for 1 material each turn.'
  : used.filter((x) => x.kind === 'override').length > 1 ? 'Xyz Override can only stand in for 1 material each turn.' : null);
// Pays with them: { mine, theirs }.
export function useStandIns({ mine, theirs, used, me, turn }) {
  let own = mine, foe = theirs;
  const put = (b, row, i, card) => { const list = [...b[row]]; list[i] = list[i] && list[i].card ? { ...list[i], card } : card; return { ...b, [row]: list }; };
  for (const x of used) {
    if (x.kind === 'equip') {
      const { equippedTo, ...gone } = x.card;
      own = { ...own, st: own.st.map((s, i) => (i === x.index ? { card: { defenseMode: false, exists: false } } : s)), graveyard: [...own.graveyard, leaving(gone)] };
    } else if (x.kind === 'freezadon') {
      const f = cardIn(own.m1[x.index]);
      own = { ...put(own, 'm1', x.index, { ...f, standInTurn: turn, xyzMaterials: f.xyzMaterials.filter((_, k) => k !== x.material) }), graveyard: [...own.graveyard, leaving(x.card)] };
    } else {
      own = { ...own, hand: own.hand.filter((c) => !(c && sameCopy(c, x.card))), banishedZone: [...(own.banishedZone || []), { ...leaving(x.card), faceDown: true }] };
      const b = x.side === 'mine' ? own : foe, world = cardIn(b.st[x.at]);
      const marked = put(b, 'st', x.at, { ...world, overrideTurns: { ...(world.overrideTurns || {}), [me]: turn } });
      if (x.side === 'mine') own = marked; else foe = marked;
    }
  }
  return { mine: own, theirs: foe };
}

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
