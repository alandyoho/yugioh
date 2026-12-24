import { levelOf } from "../../server/shared/card-actions"
// Xyz Summons (Master Rule 2). An Xyz Monster is summoned from the Extra Deck by stacking the
// face-up monsters its text names on its first line, e.g. "2 Level 4 monsters". They become its
// Xyz Materials: they stay under it (stored as card.xyzMaterials) instead of counting as
// monsters on the field, effects detach them to the graveyard, and when the Xyz Monster leaves
// the field the server sends whatever is left to its owner's graveyard.
//
// The app only checks lightly: monsters that fit are highlighted, and others can still be used
// after a warning, since card effects can change Levels or allow other materials.

export const isXyzMonster = (card) => !!card && (card.frameType === 'xyz' || /\bxyz\b/i.test(card.type || ''));

// What the card's text asks for: { min, max, level, text }. max is null for "or more" with no
// limit; level is null when the text doesn't name one (then any count is only a guide).
// Handles "2 Level 4 monsters", "3 Level 4 Spellcaster-Type monsters", "2 Pyro-Type Level 4
// monsters", "2 or more (max. 5) Level 6 FIRE monsters" and "3 or more Level 6 monsters".
const REQUIREMENT = /^(\d+)( or more)?(?: \(max\. (\d+)\))?\s+(?:[^\n]*?\s)?Level (\d+)\b/i;

export function xyzRequirement(card) {
  const text = ((card && card.desc) || '').split(/\r?\n/)[0].trim();
  const m = text.match(REQUIREMENT);
  if (!m) return { min: 2, max: null, level: null, text };
  const min = Number(m[1]);
  const max = m[3] ? Number(m[3]) : m[2] ? null : min;
  return { min, max, level: Number(m[4]), text };
}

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
  if (requirement.level && levelOf(card) !== requirement.level) return `is not a Level ${requirement.level} monster`;
  return null;
}

// A field card turned into an Xyz Material: off the field, with its own materials (if it was an
// Xyz Monster itself) moved under the new one, as the rules do.
export function asMaterials(card) {
  const { xyzMaterials = [], ...rest } = card;
  return [{ ...rest, exists: false, set: false, defensePosition: false, counters: 0 }, ...xyzMaterials];
}
