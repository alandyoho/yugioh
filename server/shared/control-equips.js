// Equip Spells that take control (Snatch Steal: "Equip only to a monster your opponent
// controls. Take control of the equipped monster."), kept by the server (applyControlEquips):
//   - equipped to the opponent's monster, the monster moves to the Spell's side (card.controlBy:
//     the Spell's id; card.controlTaken) and the Spell's equippedTo follows it;
//   - once that Spell isn't on the field equipped to it, the monster goes back to its owner
//     (their graveyard, with no room);
//   - "During each of your opponent's Standby Phases: They gain 1000 Life Points" while it's face-up.

import { sameCopy, uidOf, copyKey, isIt } from './copies.js';
import { vacant } from './blocked-zones.js';
const BOARDS = ['hostBoard', 'guestBoard'];
const SLOTS = [1, 2, 3, 4, 5];
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const exists = (c) => !!(c && c.exists);
const emptySlot = () => ({ card: { defenseMode: false, exists: false } });
const otherBoard = (b) => (b === 'hostBoard' ? 'guestBoard' : 'hostBoard');
// Falling Down: "equip this card to it. Take control of it."
// The Mask of Remnants, equipped by Masked Beast Des Gardius.
const TAKES = /\bControl of the equipped monster is switched\b|\bTake control of the equipped monster\b|equip this card to it\. Take control of it\./i;
// Dark Necrofear: "While this card is equipped to a monster by this effect, take control of that monster."
export const TAKES_BY_EFFECT = /While this card is equipped to a monster by this effect, take control of that monster/i;
const GAIN = /During each of your opponent's Standby Phases: They gain (\d+) (?:LP|Life Points)/i;
// Mask of the Accursed: "Once per turn, during your Standby Phase: Inflict 500 damage to the
// controller of the equipped monster."
const BURN = /during your Standby Phase: Inflict (\d+) damage to the controller of the equipped monster/i;

export const takesControlWhenEquipped = (card) => !!(card && TAKES.test(card.desc || ''));

export function applyControlEquips(previous, next) {
  if (!next || !next.hostBoard || !next.guestBoard) return next;
  let out = next;
  const set = (board, key, list) => { out = { ...out, [board]: { ...out[board], [key]: list } }; };
  // 1. Newly equipped: the monster comes over.
  for (const board of BOARDS) {
    (out[board].st || []).forEach((slot, i) => {
      const spell = cardIn(slot);
      const to = exists(spell) && !spell.set && spell.equippedTo;
      if (!to || !(spell.takesControl || takesControlWhenEquipped(spell) || TAKES_BY_EFFECT.test(spell.desc || '')) || to.board === board) return;
      const monster = cardIn(out[to.board].m1 && out[to.board].m1[to.index]);
      if (!exists(monster) || (to.id != null && !sameCopy(monster, to))) return;
      const free = SLOTS.find((k) => vacant(out[board].m1[k]));
      if (!free) return;
      const theirs = [...out[to.board].m1];
      theirs[to.index] = emptySlot();
      set(to.board, 'm1', theirs);
      const mine = [...out[board].m1];
      mine[free] = { ...monster, controlTaken: true, controlBy: copyKey(spell) };
      set(board, 'm1', mine);
      const st = [...out[board].st];
      st[i] = { ...spell, equippedTo: { board, index: free, id: monster.id, ...uidOf(monster) } };
      set(board, 'st', st);
    });
  }
  // 2. The Spell is gone: the monster goes back.
  for (const board of BOARDS) {
    (out[board].m1 || []).forEach((slot, i) => {
      const monster = cardIn(slot);
      if (!exists(monster) || (monster.controlBy == null && monster.controlWhile == null)) return;
      // The Charmers: "while this card is face-up on the field" (card.controlWhile: that card's id).
      const held = monster.controlWhile != null
        ? [...(out[board].m1 || []), ...(out[board].st || [])].some((s) => { const c = cardIn(s); return exists(c) && !c.set && isIt(c, monster.controlWhile); })
        : (out[board].st || []).some((s) => { const c = cardIn(s); return exists(c) && isIt(c, monster.controlBy) && c.equippedTo && sameCopy(c.equippedTo, monster); });
      if (held) return;
      const home = otherBoard(board);
      const m1 = [...out[board].m1];
      m1[i] = emptySlot();
      set(board, 'm1', m1);
      const { controlTaken, controlBy, controlUntil, controlWhile, ...back } = monster;
      const free = SLOTS.find((k) => vacant(out[home].m1[k]));
      if (free) { const h = [...out[home].m1]; h[free] = { ...back, exists: true }; set(home, 'm1', h); }
      else set(home, 'graveyard', [...(out[home].graveyard || []), { ...back, exists: false, set: false, defensePosition: false }]);
    });
  }
  // 3. Snatch Steal's Standby Phase gift to the player it took from.
  const duel = out.duel;
  const was = previous && previous.duel;
  if (duel && duel.phase === 'standby' && !duel.result && !(was && was.phase === 'standby' && was.turn === duel.turn)) {
    const turnBoard = duel.turnPlayer === out.host ? 'hostBoard' : duel.turnPlayer === out.opponent ? 'guestBoard' : null;
    if (turnBoard) {
      let gain = 0;
      for (const s of out[otherBoard(turnBoard)].st || []) {
        const c = cardIn(s);
        const m = exists(c) && !c.set && !c.negated ? (c.desc || '').match(GAIN) : null;
        if (m) gain += Number(m[1]);
      }
      if (gain) out = { ...out, [turnBoard]: { ...out[turnBoard], lifePoints: (Number(out[turnBoard].lifePoints) || 0) + gain } };
      // The turn player's equips that burn the equipped monster's controller.
      for (const s of out[turnBoard].st || []) {
        const c = cardIn(s);
        const m = exists(c) && !c.set && !c.negated && c.equippedTo ? (c.desc || '').match(BURN) : null;
        if (!m) continue;
        const to = c.equippedTo;
        const target = out[to.board] && cardIn((out[to.board].m1 || [])[to.index]);
        if (!exists(target) || (to.id !== undefined && !sameCopy(target, to))) continue;
        out = { ...out, [to.board]: { ...out[to.board], lifePoints: Math.max(0, (Number(out[to.board].lifePoints) || 0) - Number(m[1])) } };
      }
    }
  }
  return out;
}
