// Monsters that must attack if they can, and what they must attack.
//   its own text       "This card must attack if able."
//   a mark             card.mustAttackTurn (the turn), card.mustAttackId (the only monster it can attack)
//   the other side     "All monsters your opponent controls must attack", Volcanic Doomfire
//   either side        Savage Colosseum, "All monsters must attack"
// The duel screen reminds the player when they leave the Battle Phase; attackProblems checks the target.
import { copyKey, isIt } from './copies.js';
import { asWorn } from './worn.js';
const cardIn = (slot) => (slot && slot.card ? slot.card : slot) || null;
const up = (c) => !!(c && c.exists && !c.set && !c.negated);
const cards = (b) => ['m1', 'st'].flatMap((row) => ((b && b[row]) || []).map((slot) => asWorn(cardIn(slot), row))).filter(up);
export const MUST_ATTACK = /This card must attack if able/i;
export const ALL_MUST = /(?:^|\. ?)All monsters must attack, if able/i;
export const THEIRS_MUST = /(?:^|\. ?|\n)All monsters your opponent controls must attack, if able/i;
export const MUST_ATTACK_THIS = /During your opponent's Battle Phase, your opponent must attack this monster with any Attack Position monsters they control/i;

// { source, targetId } when this monster must attack, or null. mine: its controller's board.
export function mustAttack(card, { mine, theirs, turn }) {
  if (!card || !card.exists || card.set) return null;
  if (card.mustAttackTurn != null && (card.mustAttackTurn === true || card.mustAttackTurn === turn)) {
    const there = card.mustAttackId != null && ((theirs && theirs.m1) || []).map(cardIn).some((c) => c && c.exists && isIt(c, card.mustAttackId));
    return { source: card.mustAttackBy || 'A card effect', targetId: there ? card.mustAttackId : null };
  }
  const fire = cards(theirs).find((c) => MUST_ATTACK_THIS.test(c.desc || ''));
  if (fire) return { source: fire.name, targetId: copyKey(fire) };
  const all = cards(theirs).find((c) => THEIRS_MUST.test(c.desc || '')) || [...cards(mine), ...cards(theirs)].find((c) => ALL_MUST.test(c.desc || ''));
  if (all) return { source: all.name, targetId: null };
  return !card.negated && MUST_ATTACK.test(card.desc || '') ? { source: card.name, targetId: null } : null;
}
// Why it can't attack this target (null: directly): it must attack another one.
export function forcedTargetProblem(attacker, target, { mine, theirs, turn }) {
  // Taunt, Bounzer Guard: while that monster is on the field, this turn's attacks go to it (card.luresTurn).
  const lure = turn != null ? ((theirs && theirs.m1) || []).map(cardIn).filter((c) => c && c.exists && c.luresTurn === turn) : [];
  if (lure.length && !(target && lure.some((c) => isIt(target, copyKey(c))))) return `${attacker.name} must attack ${lure[0].set ? 'the chosen face-down monster' : lure[0].name} this turn.`;
  const must = mustAttack(attacker, { mine, theirs, turn });
  if (!must || must.targetId == null || (target && isIt(target, must.targetId))) return null;
  const to = ((theirs && theirs.m1) || []).map(cardIn).find((c) => c && c.exists && isIt(c, must.targetId));
  return `${must.source}: ${attacker.name} must attack ${to ? to.name : 'that monster'}.`;
}
