import { levelOf } from "../../server/shared/card-actions"
import { isXyzMonster, xyzRequirement, xyzOnXyz, xyzOnXyzProblem } from "../../server/shared/extra-summon"
import { materialBlock } from "../../server/shared/restrictions"
export { isXyzMonster, xyzRequirement, xyzOnXyz, xyzOnXyzProblem }
// Xyz Summons (Master Rule 2). An Xyz Monster is summoned from the Extra Deck by stacking the
// face-up monsters its text names on its first line, e.g. "2 Level 4 monsters". They become its
// Xyz Materials: they stay under it (stored as card.xyzMaterials) instead of counting as
// monsters on the field, effects detach them to the graveyard, and when the Xyz Monster leaves
// the field the server sends whatever is left to its owner's graveyard.
//
// The app only checks lightly: monsters that fit are highlighted, and others can still be used
// after a warning, since card effects can change Levels or allow other materials.

// "2", "2 to 5" or "2 or more", for telling the player what to pick.
export function countText({ min, max }) {
  if (max === min) return String(min);
  return max ? `${min} to ${max}` : `${min} or more`;
}

// Why a card on the field doesn't fit as a material, or null when it does.
export function materialProblem(card, requirement) {
  // Summoned on top of one Xyz Monster (Downerd Magician): that monster is the only material.
  if (requirement && requirement.overlay) return xyzOnXyzProblem(card, requirement.overlay);
  if (!card || !card.exists) return 'is not there';
  if (card.set) return 'is face-down (Xyz Materials must be face-up)';
  if (!/Monster/.test(card.type || '')) return 'is not a monster';
  if (card.isToken) return "is a Token (Tokens can't be Xyz Materials)";
  if (isXyzMonster(card)) return 'is an Xyz Monster, which has a Rank, not a Level';
  const block = materialBlock(card, 'xyz', requirement);
  if (block) return block.replace(`${card.name} `, '').replace(/\.$/, '');
  if (requirement.level && levelOf(card) !== requirement.level) return `is not a Level ${requirement.level} monster`;
  return null;
}

// A field card turned into an Xyz Material: off the field, with its own materials (if it was an
// Xyz Monster itself) moved under the new one, as the rules do.
export function asMaterials(card) {
  const { xyzMaterials = [], ...rest } = card;
  return [{ ...rest, exists: false, set: false, defensePosition: false, counters: 0 }, ...xyzMaterials];
}

// The requirement for an Xyz Summon whose first chosen monster is `first`: the card's usual
// materials, or, when `first` is an Xyz Monster the card can be Summoned on top of, that one
// monster alone (overlay). { requirement, problem }: problem says why the overlay can't be used
// now (Downerd Magician outside Main Phase 2).
export function xyzRequirementFor(card, first, { phase } = {}) {
  const usual = xyzRequirement(card);
  const alt = xyzOnXyz(card);
  if (!alt || !isXyzMonster(first)) return { requirement: usual, problem: null };
  const problem = xyzOnXyzProblem(first, alt, { phase });
  if (problem) return { requirement: usual, problem: `${first.name} ${problem}` };
  return { requirement: { ...usual, min: 1, max: 1, level: null, overlay: alt, text: `1 Xyz Monster you control (${first.name})` }, problem: null };
}
