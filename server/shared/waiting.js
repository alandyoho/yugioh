import { savingIn } from './saving.js';

// Is the duel waiting for this player: a question or window for them, or otherwise their turn?
export function waitingFor(room, name) {
  const duel = room && room.duel;
  if (!duel) return false;
  if (duel.result) return !(room.rematch || []).includes(name);
  const [saving] = savingIn(room);
  if (saving) return saving.chooser === name;
  // A question that has its answer waits for nobody.
  const choice = duel.pendingChoice;
  if (choice && choice.chooser && !(duel.choiceAnswer && duel.choiceAnswer.at === choice.at)) return choice.chooser === name;
  // A Chain link being carried out: its own player.
  const chain = duel.pendingActivation;
  if (chain && chain.resolving) {
    const link = [...(Array.isArray(chain.chain) ? chain.chain : []), chain].find((l) => l && l.at === chain.resolving);
    if (link && link.by) return link.by === name;
  }
  for (const open of [duel.pendingActivation, duel.pendingSummon]) if (open && open.by && !open.passed) return open.by !== name;
  const attack = duel.pendingAttack;
  if (attack && attack.by && attack.status === 'declared') return attack.by !== name;
  return duel.turnPlayer === name;
}
