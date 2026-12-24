// Synchro and Xyz Summon requirements, read from an Extra Deck monster's first line of text.
// Shared by the duel screen (src/utils/synchro.js, src/utils/xyz.js) and the practice bot.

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
