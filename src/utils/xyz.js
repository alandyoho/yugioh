import { levelOf } from "../../server/shared/card-actions"
import { isXyzMonster, xyzRequirement } from "../../server/shared/extra-summon"
import { materialBlock } from "../../server/shared/restrictions"
export { isXyzMonster, xyzRequirement }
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
  if (!card || !card.exists) return 'is not there';
  if (card.set) return 'is face-down (Xyz Materials must be face-up)';
  if (!/Monster/.test(card.type || '')) return 'is not a monster';
  if (isXyzMonster(card)) return 'is an Xyz Monster, which has a Rank, not a Level';
  if (materialBlock(card, 'xyz')) return "can't be used as an Xyz Material";
  if (requirement.level && levelOf(card) !== requirement.level) return `is not a Level ${requirement.level} monster`;
  return null;
}

// A field card turned into an Xyz Material: off the field, with its own materials (if it was an
// Xyz Monster itself) moved under the new one, as the rules do.
export function asMaterials(card) {
  const { xyzMaterials = [], ...rest } = card;
  return [{ ...rest, exists: false, set: false, defensePosition: false, counters: 0 }, ...xyzMaterials];
}
