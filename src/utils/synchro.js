import { levelOf } from "../../server/shared/card-actions"
// Synchro Summons. A Synchro Monster is Special Summoned from the Extra Deck by sending face-up
// monsters you control to the graveyard: Tuners plus non-Tuners whose Levels add up exactly to
// the Synchro Monster's Level. Its first line of text names them, e.g. "1 Tuner + 1 or more
// non-Tuner monsters", "\"Junk Synchron\" + 1 or more non-Tuner monsters" or
// "1 DARK Tuner + 2+ non-Tuner monsters".
//
// The app only checks lightly, as it does for Xyz Summons: it says what doesn't fit and lets the
// player go ahead anyway, since card effects change Levels and allow other materials.

export const isSynchroMonster = (card) => !!card && (String(card.frameType || '').startsWith('synchro') || /\bSynchro\b/.test(card.type || ''));

export const isTuner = (card) => !!card && ((Array.isArray(card.typeline) && card.typeline.includes('Tuner')) || /\bTuner\b/.test(card.type || ''));

// What the card's text asks for: { tuners, tunerNames, min, max, text }. tunerNames lists Tuners
// the text names in quotes ("Junk Synchron"); min and max count the non-Tuners (max null for
// "or more").
export function synchroRequirement(card) {
  const text = ((card && card.desc) || '').split(/\r?\n/)[0].trim();
  let tuners = 0, min = 0, open = false;
  const tunerNames = [];
  for (const part of text.split(/\s\+\s/)) {
    const quoted = part.match(/^"([^"]+)"$/);
    const count = part.match(/^(\d+)(\+|\s+or more)?/);
    const n = count ? Number(count[1]) : 1;
    // A part naming Tuners ("1 Tuner", "2 Tuners", "1 DARK Tuner") or, first, a named card
    // ("Junk Synchron" + ...), which is its Tuner.
    const tunerPart = (/\bTuners?\b/.test(part) && !/non-Tuner/i.test(part)) || (quoted && tuners === 0 && min === 0);
    if (tunerPart) {
      tuners += n;
      if (quoted) tunerNames.push(quoted[1]);
    } else {
      min += n;
      if (count && count[2]) open = true;
    }
  }
  if (!tuners) return { tuners: 1, tunerNames: [], min: 1, max: null, text };
  return { tuners, tunerNames, min: min || 1, max: open ? null : (min || 1), text };
}

// Why a card on the field can't be a Synchro Material at all, or null.
export function synchroMaterialProblem(card) {
  if (!card || !card.exists) return 'is not there';
  if (card.set) return 'is face-down (Synchro Materials must be face-up)';
  if (!/Monster/.test(card.type || '')) return 'is not a monster';
  if (/\bXyz\b/i.test(card.type || '') || card.frameType === 'xyz') return 'is an Xyz Monster, which has a Rank, not a Level';
  if (/\bLink\b/.test(card.type || '')) return 'is a Link Monster, which has no Level';
  return null;
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// What's wrong with the chosen materials as a whole, as sentences (empty when they fit).
export function synchroProblems(card, materials, requirement = synchroRequirement(card)) {
  const problems = [];
  const tuners = materials.filter(isTuner);
  const others = materials.length - tuners.length;
  if (tuners.length !== requirement.tuners) problems.push(`It needs ${plural(requirement.tuners, 'Tuner')}, and ${tuners.length} ${tuners.length === 1 ? 'is' : 'are'} chosen.`);
  for (const name of requirement.tunerNames) {
    if (!tuners.some((t) => t.name === name)) problems.push(`Its Tuner must be "${name}".`);
  }
  if (others < requirement.min || (requirement.max != null && others > requirement.max)) {
    const wanted = requirement.max == null ? `${requirement.min} or more` : String(requirement.min);
    problems.push(`It needs ${wanted} non-Tuner${requirement.min === 1 && requirement.max === 1 ? '' : 's'}, and ${others} ${others === 1 ? 'is' : 'are'} chosen.`);
  }
  const total = levelTotal(materials);
  const level = Number(card && card.level) || 0;
  if (level && total !== level) problems.push(`The materials' Levels add up to ${total}, not ${level}.`);
  return problems;
}

export const levelTotal = (materials) => materials.reduce((sum, c) => sum + levelOf(c), 0);

// "1 Tuner + 1 or more non-Tuners", for telling the player what to pick.
export function requirementText(requirement) {
  const tuner = requirement.tunerNames.length ? requirement.tunerNames.map((n) => `"${n}"`).join(' + ') : plural(requirement.tuners, 'Tuner');
  const count = requirement.max == null ? `${requirement.min} or more` : String(requirement.min);
  return `${tuner} + ${count} non-Tuner${requirement.min === 1 && requirement.max === 1 ? '' : 's'}`;
}
