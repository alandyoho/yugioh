import { levelOf } from "../../server/shared/card-actions"
import { isSynchroMonster, isTuner, synchroRequirement } from "../../server/shared/extra-summon"
import { materialBlock, otherMaterialProblems } from "../../server/shared/restrictions"
export { isSynchroMonster, isTuner, synchroRequirement }
// Synchro Summons. A Synchro Monster is Special Summoned from the Extra Deck by sending face-up
// monsters you control to the graveyard: Tuners plus non-Tuners whose Levels add up exactly to
// the Synchro Monster's Level. Its first line of text names them, e.g. "1 Tuner + 1 or more
// non-Tuner monsters", "\"Junk Synchron\" + 1 or more non-Tuner monsters" or
// "1 DARK Tuner + 2+ non-Tuner monsters".
//
// The app only checks lightly, as it does for Xyz Summons: it says what doesn't fit and lets the
// player go ahead anyway, since card effects change Levels and allow other materials.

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

// Genomix Fighter: with it among the materials, all of them are the Type it declared this turn (card.genomix).
export function asDeclaredType(materials, turn) {
  const by = materials.find((m) => m && m.genomix && m.genomixTurn === turn && !m.negated);
  return by ? materials.map((m) => ({ ...m, race: by.genomix })) : materials;
}

// What's wrong with the chosen materials as a whole, as sentences (empty when they fit).
export function synchroProblems(card, materials, requirement = synchroRequirement(card)) {
  const problems = [];
  // Debris Dragon ("except for the Synchro Summon of a Dragon monster"), Ronintoadin.
  for (const m of materials) { const block = materialBlock(m, 'synchro', card); if (block) problems.push(block); }
  // Debris Dragon: "The other Synchro Material(s) cannot be Level 4."
  problems.push(...otherMaterialProblems(materials, levelOf))
  // Phantom King Hydride: a non-Tuner instead, when that's what fits.
  let tuners = materials.filter(isTuner);
  for (const m of materials) if (m.name === 'Phantom King Hydride' && !m.negated && tuners.length > requirement.tuners) tuners = tuners.filter((t) => t !== m);
  const others = materials.length - tuners.length;
  if (tuners.length !== requirement.tuners) problems.push(`It needs ${plural(requirement.tuners, 'Tuner')}, and ${tuners.length} ${tuners.length === 1 ? 'is' : 'are'} chosen.`);
  for (const name of requirement.tunerNames) {
    if (!tuners.some((t) => t.name === name)) problems.push(`Its Tuner must be "${name}".`);
  }
  if (others < requirement.min || (requirement.max != null && others > requirement.max)) {
    const wanted = requirement.max == null ? `${requirement.min} or more` : String(requirement.min);
    problems.push(`It needs ${wanted} non-Tuner${requirement.min === 1 && requirement.max === 1 ? '' : 's'}, and ${others} ${others === 1 ? 'is' : 'are'} chosen.`);
  }
  const level = Number(card && card.level) || 0;
  const total = levelTotal(materials, card);
  if (level && !levelTotals(materials, card).includes(level)) problems.push(`The materials' Levels add up to ${total}, not ${level}.`);
  return problems;
}

// Road Synchron: "When using this card as Synchro Material for the Synchro Summon of a monster
// other than "Road Warrior", reduce this card's Level by 2."
const SYNCHRO_LEVEL_DOWN = /When using this card as Synchro Material for the Synchro Summon of a monster other than "([^"]+)", reduce this card's Level by (\d+)/i;
export const materialLevel = (c, summoned) => {
  const m = SYNCHRO_LEVEL_DOWN.exec((c && c.desc) || '');
  const level = levelOf(c);
  return m && !(summoned && summoned.name === m[1]) ? Math.max(1, level - Number(m[2])) : level;
};
export const levelTotal = (materials, summoned) => materials.reduce((sum, c) => sum + materialLevel(c, summoned), 0);
// Tuningware: "can be treated as a Level 2 monster when used for a Synchro Summon": every total it could be.
export const levelTotals = (materials, summoned) => materials.reduce((sums, c) => {
  const levels = [...new Set([materialLevel(c, summoned), ...(c.name === 'Tuningware' && !c.negated ? [2] : [])])];
  return [...new Set(sums.flatMap((n) => levels.map((l) => n + l)))];
}, [0]);

// "1 Tuner + 1 or more non-Tuners", for telling the player what to pick.
export function requirementText(requirement) {
  const tuner = requirement.tunerNames.length ? requirement.tunerNames.map((n) => `"${n}"`).join(' + ') : plural(requirement.tuners, 'Tuner');
  const count = requirement.max == null ? `${requirement.min} or more` : String(requirement.min);
  return `${tuner} + ${count} non-Tuner${requirement.min === 1 && requirement.max === 1 ? '' : 's'}`;
}

// The sets of these monsters ([{ card, index }]) that Synchro Summon `card`, each with the monster
// in zone `must` (Formula Synchron: "Synchro Summon using this card you control"): arrays of zones.
export function synchroSets(card, monsters, must) {
  const usable = monsters.filter((m) => m.card && !synchroMaterialProblem(m.card));
  const out = [];
  for (let bits = 1; bits < 1 << usable.length; bits++) {
    const set = usable.filter((_, i) => bits & (1 << i));
    if (must != null && !set.some((m) => m.index === must)) continue;
    if (!synchroProblems(card, set.map((m) => m.card)).length) out.push(set.map((m) => m.index));
  }
  return out;
}
