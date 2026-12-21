// Tribute Summons: how many monsters a card needs to be Tributed to Normal Summon or Set it.
// Light checking: the app suggests the number from the card's Level and text, and lets the
// player use a different number (after asking), since card effects change it.

const WORDS = { one: 1, two: 2, three: 3 }
const isMainDeckMonster = (card) => !!card && /Monster/.test(card.type || "") &&
    !/Fusion|Synchro|Xyz|Link/.test(card.type || "") && !["fusion", "synchro", "xyz", "link"].includes(card.frameType)

// The number of Tributes the card normally needs: 0 for Level 4 or lower.
export function tributesNeeded(card) {
    if (!isMainDeckMonster(card)) return 0
    const m = /Requires? (\d|one|two|three) Tributes? to Normal Summon/i.exec(card.desc || "")
    if (m) return WORDS[m[1].toLowerCase()] || Number(m[1])
    const level = Number(card.level) || 0
    return level >= 7 ? 2 : level >= 5 ? 1 : 0
}

// True when the card's own text lets it be Normal Summoned with no Tributes (e.g. Beast King
// Barbaros, Gilford the Legend's relatives).
export const canSkipTributes = (card) => /Normal Summon(ed)? (this card )?without Tributing/i.test((card && card.desc) || "")

// A tributed monster and its Xyz Materials, as they go to the graveyard.
export function asTributed(card) {
    const { xyzMaterials = [], ...rest } = card
    return [{ ...rest, exists: false, set: false, defensePosition: false, counters: 0, highlighted: false }, ...xyzMaterials]
}
