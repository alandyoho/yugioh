import { applyStep, levelOf, matchesFilter } from './card-actions.js';
// Ritual Summons. A Ritual Monster is Special Summoned from the hand with a Ritual Spell: you
// Tribute monsters from your hand or field whose Levels add up to what the Spell asks, then the
// Spell goes to the graveyard. Most Spells of this era say "total Levels equal 8 or more" and
// name the one monster they summon; a few ask for exactly the Ritual Monster's Level, and a few
// (Advanced Ritual Art, Earth Chant) work for any Ritual Monster.
//
// Shared by the duel screen (src/utils/ritual.js re-exports it) and the bot.
//
// The app checks lightly, as it does for other summons: it says what doesn't fit and lets the
// player go ahead anyway.

export const isRitualMonster = (card) => !!card && (String(card.frameType || "").startsWith("ritual") || /\bRitual\b.*Monster/.test(card.type || ""))
export const isRitualSpell = (card) => !!card && /Spell/.test(card.type || "") && card.race === "Ritual"

// True when the Spell names this monster, or names no Ritual Monster at all (it works for any).
export function spellFits(spell, monster) {
    const desc = (spell && spell.desc) || ""
    if (desc.includes(`"${monster.name}"`)) return true
    // Forbidden Arts of the Gishki: 'any "Gishki" Ritual Monster'.
    const group = desc.match(/used to Ritual Summon any "([^"]+)" Ritual Monster/)
    if (group) return matchesFilter(monster, { named: group[1] })
    return !/Ritual Summon "[^"]+"|used to Ritual Summon "/.test(desc)
}

// The Ritual Spell to use for this monster: one in the hand that names it, then one that works
// for any, then a face-up one on the field. { from: "hand" | "st", index, card } or null.
export function findRitualSpell(monster, hand = [], st = []) {
    const inHand = (named) => hand.findIndex(c => isRitualSpell(c) && (named ? (c.desc || "").includes(`"${monster.name}"`) : spellFits(c, monster)))
    for (const named of [true, false]) {
        const i = inHand(named)
        if (i !== -1) return { from: "hand", index: i, card: hand[i] }
    }
    const j = st.findIndex(c => c && c.exists && !c.set && isRitualSpell(c) && spellFits(c, monster))
    return j === -1 ? null : { from: "st", index: j, card: st[j] }
}

// What the Tributes' Levels must add up to: { level, exact }.
export function ritualRequirement(spell, monster) {
    const level = Number(monster && monster.level) || 0
    const desc = (spell && spell.desc) || ""
    const of = monster ? { attribute: monster.attribute || null, race: monster.race || null } : {}
    if (/Levels? (?:exactly )?equal (?:exactly )?the Level of/i.test(desc)) return { level, exact: true, ...of }
    const exact = desc.match(/Levels? (?:exactly equal|equal exactly) (\d+)/i)
    if (exact) return { level: Number(exact[1]), exact: true, ...of }
    const atLeast = desc.match(/(?:Levels?|Level Stars) (?:equal|is) (\d+) or more/i)
    if (atLeast) return { level: Number(atLeast[1]), exact: false, ...of }
    return { level, exact: false, ...of }
}

// Advanced Ritual Art: "send Normal Monsters from your Deck to the GY" instead of Tributing.
export const ritualFromDeck = (spell) => /send Normal Monsters from your Deck to the (?:GY|Graveyard)/i.test((spell && spell.desc) || "")

// Forbidden Arts of the Gishki: face-up monsters on either side of the field, and none from the hand.
export const ritualFromField = (spell) => /Tribute face-up monsters from anywhere on the field/i.test((spell && spell.desc) || "")
// ... and the Ritual Monster's ATK is halved: your Monster Zones with the one at `index` changed.
export const ritualHalves = (spell) => /Halve the ATK of the monster Ritual Summoned by this effect/i.test((spell && spell.desc) || "")
export function halveRitual(m1, index) {
    const pick = { from: ["monsters"], side: "mine", filter: { kind: "monster" }, n: 1, all: false, upTo: false }
    const mine = { m1, st: [], hand: [], graveyard: [], banishedZone: [] }
    return applyStep({ mine, theirs: { ...mine, m1: [] }, step: { do: "stats", pick, set: { atk: "half" }, until: null }, picks: [{ side: "mine", zone: "monsters", index, card: m1[index] }] }).mine.m1
}

export const levelSum = (cards) => cards.reduce((sum, c) => sum + levelOf(c), 0)

// What's wrong with the chosen Tributes, as sentences (empty when they fit).
// Ritual Raven: "If you Ritual Summon a DARK Ritual Monster, this 1 card can be used as the entire
// Tribute." The Attribute it stands in for, or null.
export const WHOLE_TRIBUTE = /If you Ritual Summon (?:an? )?([A-Z]+) Ritual Monster, this 1 card can be used as the entire Tribute|If you Ritual Summon exactly 1 ([A-Z]+) Ritual Monster with a card effect that requires use of monsters, this card can be used as the entire requirement/
export function ritualProblems(tributes, requirement) {
    const total = levelSum(tributes)
    if (!tributes.length) return ["No monsters are chosen to Tribute."]
    if (tributes.length === 1 && requirement && requirement.attribute) {
        const m = String(tributes[0].desc || "").match(WHOLE_TRIBUTE)
        if (m && !tributes[0].negated && (m[1] || m[2]) === String(requirement.attribute).toUpperCase()) return []
    }
    if (requirement.exact && total !== requirement.level) return [`Their Levels add up to ${total}, and the Spell asks for exactly ${requirement.level}.`]
    if (!requirement.exact && total < requirement.level) return [`Their Levels add up to ${total}, and the Spell asks for ${requirement.level} or more.`]
    return []
}

export const requirementWords = (r) => r.exact ? `exactly ${r.level}` : `${r.level} or more`

// Gishki Photomirror: "You must also pay Life Points equal to the Level of the Ritual Summoned monster x 500".
export const ritualPay = (spell, monster) => (spell && spell.name === 'Gishki Photomirror' ? levelOf(monster) * 500 : 0);
