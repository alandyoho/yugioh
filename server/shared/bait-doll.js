// Bait Doll: whether a Set Trap could be activated right now, and what it then does.
import { parseActions, boardNeedsProblem, timingProblem, candidates, withCount, leavesAfterUse } from './card-actions.js';
import { momentHolds } from './moments.js';

// The effect the Trap is activated with: { effect } to carry out, { effect: null } for a Continuous Trap that only
// turns face-up, or null when its timing is wrong (it waits for a moment, or has nothing to pay or target).
// mine and theirs as its controller sees them.
export function baited(card, { mine, theirs, duel, user, self = null, mainDeck = [], extraDeck = [] }) {
  if (!card || !/Trap/.test(card.type || '')) return null;
  const onField = parseActions(card).effects.filter((e) => e.from.includes('spelltraps'));
  const stays = !leavesAfterUse(card);
  const usable = (e) => {
    if (e.trigger || (e.whenText && momentHolds(e.whenText, { mine, theirs, card, turn: duel && duel.turn, duel, me: user }) !== true)) return false;
    if (timingProblem(e, duel, user, card) || boardNeedsProblem(e, mine, theirs, card) || e.needsDamage) return false;
    return e.steps.filter((s) => s.pick && !s.optional && (s.cost || s.pick.target) && !s.pick.self)
      .every((s) => candidates({ mine, theirs, mainDeck, extraDeck, step: withCount(s, mine, [], 0, null, { theirs, self, turn: duel && duel.turn }), self, source: card }).length > 0);
  };
  // A Continuous Trap's "once per turn" effects and triggers come later: activating it only turns it face-up.
  const now = onField.filter((e) => !(stays && (e.limit || e.trigger || e.whenText)));
  if (stays && !now.length) return { effect: null };
  const effect = now.find(usable);
  return effect ? { effect } : null;
}
