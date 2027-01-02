// A direct attack that finds a monster in its way. When the attacked player had no monsters as the
// attack was declared and controls one before the Damage Step (Gorz, Tragoedia, Call of the
// Haunted), the attack doesn't go through: there's a replay. The attacking player chooses again
// (a monster to attack, or directly if a card lets it), or calls the attack off. It's still the
// same attack: nothing is paid again, "declares an attack" effects don't happen again, and the
// monster has attacked this turn either way.
//
//   duel.pendingAttack.openField   the attacked player had no monsters when it was declared (set by
//                                  the server, so an older app's attacks are marked too)
//   duel.pendingAttack.status      'replay' while the attacking player chooses again
import { sameAttack } from './copies.js';

const on = (slot) => { const c = slot && slot.card && typeof slot.card === 'object' ? slot.card : slot; return c && c.exists ? c : null; };
export const hasMonsters = (board) => ((board && board.m1) || []).some((slot) => !!on(slot));

export const replayNeeded = (pending, defenderBoard) => !!pending && pending.openField === true && pending.targetIndex == null
  && (pending.status === 'declared' || pending.status === 'responding') && hasMonsters(defenderBoard);

// The server rule: marks an attack as it's declared, or chosen again.
export function markOpenField(previous, room) {
  const pa = room && room.duel && room.duel.pendingAttack;
  if (!pa) return room;
  const was = previous && previous.duel && previous.duel.pendingAttack;
  if (sameAttack(was, pa) && !(was.status === 'replay' && pa.status === 'declared')) return room;
  const open = pa.targetIndex == null && !hasMonsters(room[pa.by === room.host ? 'guestBoard' : 'hostBoard']);
  if (!!pa.openField === open) return room;
  const { openField, ...rest } = pa;
  return { ...room, duel: { ...room.duel, pendingAttack: open ? { ...rest, openField: true } : rest } };
}

// The attacked player's answer when a replay is needed. gone: the attacked monster's name, when the attacking
// player's own card took it off the field (Meklord Factory); pendingAttack.targetIndex still says which it was.
export const replayWrite = (me, gone = null) => ({ 'duel.pendingAttack.status': 'replay', 'duel.event': { by: me, kind: 'attackReplay', ...(gone ? { gone } : {}) } });

// The attacking player's new choice: to is { index, card } on the other field, or null (directly).
export function chosenAgain(pending, to) {
  const { targetUid, openField, modifiers, ...rest } = pending;
  const targetName = to ? (to.card.set ? 'a face-down monster' : to.card.name) : null;
  return {
    'duel.pendingAttack': { ...rest, ...(modifiers ? { modifiers } : {}), status: 'declared', instead: true, targetIndex: to ? to.index : null, targetId: to ? to.card.id : null, targetName },
    'duel.battle': { by: pending.by, attacker: pending.attackerName, target: targetName },
  };
}
