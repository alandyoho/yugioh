import { savingIn } from './saving.js';

// Is the duel waiting for this player: a question or window for them, or otherwise their turn?
export function waitingFor(room, name) {
  const duel = room && room.duel;
  if (!duel) return false;
  if (duel.result) return !(room.rematch || []).includes(name);
  const [saving] = savingIn(room);
  if (saving) return saving.chooser === name;
  if (duel.pendingChoice && duel.pendingChoice.chooser) return duel.pendingChoice.chooser === name;
  for (const open of [duel.pendingActivation, duel.pendingSummon]) if (open && open.by && !open.passed) return open.by !== name;
  const attack = duel.pendingAttack;
  if (attack && attack.by && attack.status === 'declared') return attack.by !== name;
  return duel.turnPlayer === name;
}
