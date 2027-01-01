// Synchro and Xyz Summon requirements, read from an Extra Deck monster's first line of text.
// Shared by the duel screen (src/utils/synchro.js, src/utils/xyz.js) and the practice bot.
import { inGroup } from './card-actions.js';

export const isSynchroMonster = (card) => !!card && (String(card.frameType || '').startsWith('synchro') || /\bSynchro\b/.test(card.type || ''));

export const isTuner = (card) => !!card && ((card.tunerNow && card.exists && !card.set) || (card.name === 'Tuned Magician' && card.exists && !card.set && !!card.geminiActive && !card.negated) || (Array.isArray(card.typeline) && card.typeline.includes('Tuner')) || /\bTuner\b/.test(card.type || ''));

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

// Star Drawing: "If this card is used for an Xyz Summon, you can treat it as a Level 5 monster."
export const xyzLevelFits = (card, level) => {
  const own = Number(card && (card.levelNow ?? card.level)) || 0;
  const also = card && !card.negated && String(card.desc || '').match(/If this card is used for an Xyz Summon, you can treat it as a Level (\d+) monster/i);
  return own === level || (!!also && Number(also[1]) === level);
};
export function xyzRequirement(card) {
  const text = ((card && card.desc) || '').split(/\r?\n/)[0].trim();
  const m = text.match(REQUIREMENT);
  // attribute, race: of the monster being Summoned, for materials that only fit some (restrictions.js materialBlock).
  const of = { attribute: card && card.attribute, race: card && card.race, desc: card && card.desc };
  if (!m) return { min: 2, max: null, level: null, text, ...of };
  const min = Number(m[1]);
  const max = m[3] ? Number(m[3]) : m[2] ? null : min;
  return { min, max, level: Number(m[4]), text, ...of };
}

// Xyz Summoning on top of another Xyz Monster (Downerd Magician, Constellar Ptolemy M7, the
// "C" Numbers): "You can also Xyz Summon this card by using a Rank 3 or lower Xyz Monster you
// control as the Xyz Material." { rankMax, archetype, name, except, main2 } or null. That monster's
// own materials go under the new one too (src/utils/xyz.js asMaterials).
const ON_XYZ = /(During your Main Phase 2, )?you can also Xyz Summon this card by using (?:a|an|1) (?:Rank (\d+) (?:or lower|or (\d+)) )?(?:"([^"]+)" )?Xyz Monster you control as (?:the Xyz )?material(?:, other than "([^"]+)")?\.(?: \(Transfer its materials to this card\.\))?/i;
const ON_NAMED = /(During your Main Phase 2, )?you can also Xyz Summon this card by using (?:a|an|1) "([^"]+)" you control as the Xyz Material\./i;
export function xyzOnXyz(card) {
  const text = (card && card.desc) || '';
  let m = text.match(ON_XYZ);
  if (m) return { main2: !!m[1], rankMin: m[3] ? Number(m[2]) : null, rankMax: m[3] ? Number(m[3]) : m[2] ? Number(m[2]) : null, archetype: m[4] || null, name: null, except: m[5] || null };
  m = text.match(ON_NAMED);
  if (m) return { main2: !!m[1], rankMax: null, archetype: null, name: m[2], except: null };
  return null;
}
export const isXyzOnXyzSentence = (s) => ON_XYZ.test(s) || ON_NAMED.test(s) || /^\(Transfer its materials to this card\.?\)?$/i.test(s);

// Why this face-up monster can't be the one Xyz Material of that kind of Summon, or null.
export function xyzOnXyzProblem(target, alt, { phase } = {}) {
  if (!alt) return 'has no such Summon';
  if (alt.main2 && phase && phase !== 'main2') return 'can only be Summoned this way in your Main Phase 2';
  if (!target || !target.exists || target.set) return 'is not a face-up monster';
  if (!isXyzMonster(target)) return 'is not an Xyz Monster';
  const rank = Number(target.level ?? target.rank);
  if (alt.rankMax != null && !(rank <= alt.rankMax && (alt.rankMin == null || rank >= alt.rankMin))) return alt.rankMin != null ? `is not Rank ${alt.rankMin} or ${alt.rankMax}` : `is not Rank ${alt.rankMax} or lower`;
  if (alt.name && target.name !== alt.name) return `is not "${alt.name}"`;
  if (alt.archetype && !inGroup(target, alt.archetype)) return `is not a "${alt.archetype}" Xyz Monster`;
  if (alt.except && target.name === alt.except) return `can't be "${alt.except}"`;
  return null;
}

// Contact Fusion: "Must first be Special Summoned (from your Extra Deck) by banishing the above
// cards you control." (the Dragon Cannons, VW-Tiger Catapult, Armityle) or "... by shuffling the
// above cards you control into the Deck." (the Neos Fusions, the Gladiator Beast Fusions). No
// Polymerization: the materials named on its first line leave your field and it is Special
// Summoned. { how: 'banish' | 'deck', parts: [{ name } | { archetype, n }] }, or null.
// The old wording: "This card can only be Special Summoned from your Extra Deck(,) by returning the above cards you control to the Deck."
export const CONTACT = /(?:Must (?:first )?be Special Summoned \(from your Extra Deck\)|This card can only be Special Summoned from your Extra Deck,?) by (banishing|shuffling|returning) the above cards you control(?: (?:in)?to the Deck)?\./i;
export function contactFusion(card) {
  if (!card || !/Fusion/.test(card.type || '')) return null;
  const m = String(card.desc || '').match(CONTACT);
  if (!m) return null;
  const parts = [];
  for (const term of String(card.desc).split(/\r?\n/)[0].split(/\s*\+\s*/)) {
    let t;
    if ((t = term.match(/^"([^"]+)"$/))) parts.push({ name: t[1] });
    else if ((t = term.match(/^(\d+) "([^"]+)" monsters?$/))) parts.push({ archetype: t[2], n: Number(t[1]) });
    else return null;
  }
  return parts.length ? { how: /^banish/i.test(m[1]) ? 'banish' : 'deck', parts } : null;
}
// Which of your monsters (Monster Zone indexes) make up its materials: { picks } or { missing } (what
// isn't there). Exact names first, then the "N "X" monsters" parts from the rest.
export function contactMaterials(card, board) {
  const cf = contactFusion(card);
  if (!cf) return null;
  const row = (board && board.m1) || [];
  const mons = row.map((slot, i) => ({ c: slot && slot.card ? slot.card : slot, i })).filter(({ c, i }) => i >= 1 && c && c.exists);
  const taken = new Set();
  const picks = [];
  for (const p of cf.parts.filter((x) => x.name)) {
    const hit = mons.find(({ c, i }) => !taken.has(i) && !c.set && String(c.name).toLowerCase() === p.name.toLowerCase()); // "Elemental Hero Neos" on Air Neos
    if (!hit) return { missing: `"${p.name}"` };
    taken.add(hit.i); picks.push(hit.i);
  }
  for (const p of cf.parts.filter((x) => x.archetype)) {
    const hits = mons.filter(({ c, i }) => !taken.has(i) && !c.set && inGroup(c, p.archetype) && /Monster/.test(c.type || '')).slice(0, p.n);
    if (hits.length < p.n) return { missing: `${p.n} "${p.archetype}" monster${p.n === 1 ? '' : 's'}` };
    for (const h of hits) { taken.add(h.i); picks.push(h.i); }
  }
  return { picks, how: cf.how };
}
