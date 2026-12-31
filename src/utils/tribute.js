// Tribute Summons: how many monsters a card needs to be Tributed to Normal Summon or Set it.
// Light checking: the app suggests the number from the card's Level and text, and lets the
// player use a different number (after asking), since card effects change it.

const WORDS = { one: 1, two: 2, three: 3 }
const isMainDeckMonster = (card) => !!card && /Monster/.test(card.type || "") &&
    !/Fusion|Synchro|Xyz|Link/.test(card.type || "") && !["fusion", "synchro", "xyz", "link"].includes(card.frameType)

// The number of Tributes the card normally needs: 0 for Level 4 or lower.
export function tributesNeeded(card) {
    if (!isMainDeckMonster(card)) return 0
    // Victory Dragon, Testament of the Arcane Lords (which monsters: restrictions.js tributeRule).
    if (/(?:must be Tribute Summoned by (?:Tributing|offering)|To Tribute Summon this card, you must Tribute) 3 /.test(card.desc || "")) return 3
    // "Requires 3 Tributes to Normal Summon"; the Wicked gods: "This card cannot be Normal Summoned or
    // Set except by Tributing 3 monsters."
    const m = /Requires? (\d|one|two|three) (?:"[^"]+" )?Tributes? to Normal Summon|cannot be Normal Summoned or Set except by Tributing (\d|one|two|three) monsters/i.exec(card.desc || "")
    if (m) { const n = m[1] || m[2]; return WORDS[n.toLowerCase()] || Number(n) }
    const level = Number(card.levelNow ?? card.level) || 0 // Star Blast: lowered in the hand
    return level >= 7 ? 2 : level >= 5 ? 1 : 0
}

// How many Tributes this monster counts as for the Summon of that one: 2 for Double Coston ("This
// card can be treated as 2 Tributes for the Tribute Summon of a DARK monster"), Kaiser Sea Horse
// and the like, if the monster summoned fits; otherwise 1.
export function tributeWorth(tribute, summoned, board = null) {
    // The First Monarch, after its Attribute was declared: "can be treated as 2 Tributes for the Tribute Summon of a monster with the same Attribute".
    if (tribute && summoned && tribute.monarch && !tribute.negated && tribute.attribute === summoned.attribute) return 2
    // Advance Force: "You can Tribute 1 Level 5 or higher monster to Tribute Summon a Level 7 or higher monster."
    const force = board && (board.st || []).map(z => (z && z.card ? z.card : z)).some(c => c && c.exists && !c.set && !c.negated && c.name === "Advance Force")
    if (force && tribute && Number(tribute.levelNow ?? tribute.level) >= 5 && !/xyz/i.test(tribute.type || "") && summoned && Number(summoned.levelNow ?? summoned.level) >= 7) return 2
    // Darklord Zerato: "If you have 4 or more DARK monsters with different names in your Graveyard, you can Tribute Summon this card by Tributing 1 DARK monster."
    const deep = /If you have (\d+) or more ([A-Z]+) monsters with different names in your (?:GY|Graveyard), you can Tribute Summon this card by Tributing 1 ([A-Z]+) monster/.exec((summoned && summoned.desc) || "")
    if (deep && board && tribute && tribute.attribute === deep[3] && new Set((board.graveyard || []).filter(c => c && c.attribute === deep[2] && /Monster/.test(c.type || "")).map(c => c.name)).size >= Number(deep[1])) return 2
    if (/You can Tribute 1 monster, or no monsters, to Normal Summon/i.test((summoned && summoned.desc) || "")) return 2
    // Red-Eyes Zombie Dragon: "You can Tribute Summon this card in Attack Position by Tributing 1 Zombie monster."
    const one = /You can Tribute Summon this card(?: in (?:face-up )?Attack Position| face-up)? by Tributing 1 ([A-Z][A-Za-z-]+?)(?:-Type)? monster\./.exec((summoned && summoned.desc) || "")
    if (one && [tribute && tribute.race, tribute && tribute.attribute].includes(one[1])) return 2
    // Gravekeeper's Visionary: "by Tributing 1 "Gravekeeper's" monster"; the Mega Monarchs: "1 Tribute Summoned monster".
    const named = /You can (?:Tribute|Normal) Summon this (?:card|monster)(?: in (?:face-up )?Attack Position)? by Tributing 1 (?:"([^"]+)"|(Tribute Summoned)) monster/.exec((summoned && summoned.desc) || "")
    if (named && tribute && !tribute.set && (named[1] ? String(tribute.name || "").includes(named[1]) : tribute.tributeSummoned)) return 2
    // Gravekeeper's Oracle: "You can Tribute 3 monsters or 1 "Gravekeeper's" monster to Tribute Summon (but not Set) this card."
    const orOne = /You can Tribute 3 monsters or 1 "([^"]+)" monster to Tribute Summon/.exec((summoned && summoned.desc) || "")
    if (orOne && tribute && String(tribute.name || "").includes(orOne[1])) return 2
    // Cosmic Horror Gangi'el: a monster your opponent owns (one whose control you took).
    if (tribute && tribute.controlTaken && /If you're Tributing a monster on your side of the field that is owned by your opponent, this card can be Normal Summoned with 1 Tribute/i.test((summoned && summoned.desc) || "")) return 2
    // The Tyrant Neptune: "by Tributing 1 monster".
    if (/You can Tribute Summon this card by Tributing 1 monster\./.test((summoned && summoned.desc) || "")) return 2
    // Unshaven Angler, Dark Effigy: "When Tribute Summoning a WATER monster, you can treat this 1 monster as 2 Tributes".
    // Worm King: "This card can be Tribute Summoned in face-up Attack Position by Tributing 1 Reptile-Type "Worm" monster."
    const kin = /This card can be Tribute Summoned in face-up Attack Position by Tributing 1 ([A-Z][a-z]+)-Type "([^"]+)" monster/.exec((summoned && summoned.desc) || "")
    if (kin && tribute && tribute.race === kin[1] && String(tribute.name || "").includes(kin[2])) return 2
    // Worm Queen: "You can Tribute Summon this card in face-up Attack Position by Tributing 1 Reptile-Type "Worm" monster."
    const typed = /You can Tribute Summon this card in face-up Attack Position by Tributing 1 ([A-Z][a-z]+)-Type "([^"]+)" monster/.exec((summoned && summoned.desc) || "")
    if (typed && tribute && !tribute.set && tribute.race === typed[1] && String(tribute.name || "").includes(typed[2])) return 2
    // Phantom Beast Rock-Lizard: "If you're Tributing a "Phantom Beast" monster or "Gazelle the King of Mythical Beasts"".
    const either = /If you're Tributing an? "([^"]+)" monster or "([^"]+)", this card can be Normal Summoned with 1 Tribute/.exec((summoned && summoned.desc) || "")
    if (either && tribute && !tribute.set && (String(tribute.name || "").includes(either[1]) || tribute.name === either[2])) return 2
    const treat = /(?:When Tribute Summoning|If you Tribute Summon) an? (DARK|LIGHT|WATER|FIRE|EARTH|WIND) (Normal )?[Mm]onster, you can treat this 1 monster as 2 Tributes/.exec((tribute && tribute.desc) || "")
    if (treat && summoned && summoned.attribute === treat[1] && (!treat[2] || /Normal/.test(summoned.type || ""))) return 2
    // Gellenduo: "for the Tribute Summon of a LIGHT Fairy monster".
    const both = /can be treated as 2 Tributes for the Tribute Summon of an? (DARK|LIGHT|WATER|FIRE|EARTH|WIND) ([A-Z][a-z-]+)(?:-Type)? monster/.exec((tribute && tribute.desc) || "")
    if (both) return summoned && summoned.attribute === both[1] && summoned.race === both[2] ? 2 : 1
    // Steelswarm Genome: "for the Tribute Summon of a "Steelswarm" monster".
    const family = /can be treated as 2 Tributes for the Tribute Summon of an? "([^"]+)" monster/.exec((tribute && tribute.desc) || "")
    // Arcana Force VI - The Lovers: only while its coin came up heads.
    if (family && /Heads: This card can be treated as 2/.test(tribute.desc) && tribute.arcana !== "heads") return 1
    if (family) return summoned && String(summoned.name || "").includes(family[1]) ? 2 : 1
    const m = /can be treated as 2 Tributes for the Tribute Summon of an? (DARK|LIGHT|WATER|FIRE|EARTH|WIND|[A-Z][a-z-]+?)(?:-Type)? monster/.exec((tribute && tribute.desc) || "")
    if (!m || !summoned) return 1
    const want = m[1].toLowerCase()
    return [summoned.attribute, summoned.race].some((x) => String(x || "").toLowerCase() === want) ? 2 : 1
}

// True when the card's own text lets it be Normal Summoned with no Tributes (e.g. Beast King
// Barbaros, Gilford the Legend's relatives).
// board: the player's, for "If you control a "Photon" or "Galaxy" monster, you can ..." (Galaxy Knight).
// Blackwing - Sirocco the Dawn: "If your opponent controls a monster and you control no monsters" (boards: [yours, theirs]).
const SKIPS_ALONE = /If your opponent controls a monster and you control no monsters, you can Normal Summon(?:\/Set)? this card without Tribut(?:ing|es)/i
// Panther Shark: "If your opponent controls 2 or more monsters"; B.E.S. Big Core MK-2: "If you control no monsters".
const SKIPS_FOES = /If your opponent controls (\d+) or more monsters, you can Normal Summon this card without Tributing/i
const SKIPS_EMPTY = /If you control no monsters, you can Normal Summon this card without Tributing/i
const SKIPS_IF = /If you control an? "([^"]+)"(?: or "([^"]+)")? monster, you can Normal Summon this card without Tributing/i
export const canSkipTributes = (card, board = null, other = null, turn = null) => {
    // Ancient Gear Factory: the monster revealed for it, this turn.
    if (card && card.factoryTurn && card.factoryTurn === turn) return true
    const has = (b) => ((b || {}).m1 || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists)
    // Fog King: 1 Tribute, or none.
    if (/You can Tribute 1 monster, or no monsters, to Normal Summon/i.test((card && card.desc) || "")) return true
    // Gravity Behemoth.
    if (/If it is not the first turn of the Duel and there are no cards on the field, you can Normal Summon this card without Tributing/i.test((card && card.desc) || "")) return !!(board && other && turn > 1) && ![board, other].some(b => ["m1", "st"].some(row => (b[row] || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists)))
    if (board && other && SKIPS_ALONE.test((card && card.desc) || "")) return has(other) && !has(board)
    // Swift Gaia: "If this is the only card in your hand, you can Normal Summon it without Tributing."
    if (board && /If this is the only card in your hand, you can Normal Summon it without Tributing/i.test((card && card.desc) || "")) return (board.hand || []).filter(Boolean).length === 1
    // Parsec, the Interstellar Dragon: "If you control a Level 8 monster".
    const leveled = /If you control a Level (\d+) monster, you can Normal Summon this card without Tributing/i.exec((card && card.desc) || "")
    if (leveled) return ((board && board.m1) || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists && !c.set && !/XYZ/i.test(c.type || "") && Number(c.levelNow || c.level) === Number(leveled[1]))
    const foes = SKIPS_FOES.exec((card && card.desc) || "")
    if (foes && board && other) return ((other || {}).m1 || []).map(s => (s && s.card ? s.card : s)).filter(c => c && c.exists).length >= Number(foes[1])
    if (board && SKIPS_EMPTY.test((card && card.desc) || "")) return !has(board)
    // Mecha Sea Dragon Plesion: "a face-up Sea Serpent-Type monster"; Genex Furnace: "a face-up "Genex Controller"".
    const upOnes = (b, fits) => ((b || {}).m1 || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists && !c.set && fits(c))
    const kin = /If you control a face-up ([A-Z][A-Za-z]*(?: [A-Z][a-z]+)?)-Type monster, you can Normal Summon this card without Tributing/.exec((card && card.desc) || "")
    if (kin) return upOnes(board, c => c.race === kin[1])
    const friend = /If you control a face-up "([^"]+)", you can Normal Summon this card without Tributing/.exec((card && card.desc) || "")
    if (friend) return upOnes(board, c => c.name === friend[1])
    // Hammer Bounzer: "If your opponent controls a card and you control no cards".
    const cards = (b) => ["m1", "st"].some(row => ((b || {})[row] || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists))
    if (/If your opponent controls a card and you control no cards, you can Normal Summon this card without Tributing/.test((card && card.desc) || "")) return cards(other) && !cards(board)
    // Cyber Shark: "If you control a WATER monster".
    const water = /If you control an? ([A-Z]+) monster, you can Normal Summon this card without Tributing/.exec((card && card.desc) || "")
    if (water && board) return (board.m1 || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists && !c.set && c.attribute === water[1])
    const m = SKIPS_IF.exec((card && card.desc) || "")
    if (m && board) return (board.m1 || []).map(s => (s && s.card ? s.card : s)).some(c => c && c.exists && !c.set && [m[1], m[2]].some(n => n && String(c.name || "").includes(n)))
    return SKIPS_ALWAYS(card)
}
const SKIPS_ALWAYS = (card) => /Normal Summon(ed)? (this card )?without Tributing/i.test((card && card.desc) || "")

const HALVED_WITHOUT = /Normal Summon(?:ed)?(?:\/Set)? (?:this card )?without Tributing, but its original ATK(?: and |\/)DEF become halved/i
const LEVEL_WITHOUT = /Normal Summon this card without Tributing, but its original ATK is halved and its Level becomes (\d+)/i
export const noTributeLevel = (card) => { const m = LEVEL_WITHOUT.exec((card && card.desc) || ""); return m ? Number(m[1]) : null }
export const noTributeDef = (card) => (HALVED_WITHOUT.test((card && card.desc) || "") ? Math.floor((Number(card.def) || 0) / 2) : null)
// The original ATK a monster gets when it's Normal Summoned without its Tributes (Hieratic
// Dragon of Eset: "You can Normal Summon this card without Tributing, but its original ATK
// becomes 1000"), or null.
export function noTributeAtk(card) {
    // Fusilier Dragon, the Dual-Mode Beast: "but its original ATK and DEF become halved" (its DEF: noTributeDef).
    if (HALVED_WITHOUT.test((card && card.desc) || "")) return Math.floor((Number(card.atk) || 0) / 2)
    // Genomix Fighter: "but its original ATK is halved and its Level becomes 3" (its Level: noTributeLevel).
    if (LEVEL_WITHOUT.test((card && card.desc) || "")) return Math.floor((Number(card.atk) || 0) / 2)
    const m = /Normal Summon(?:ed)?(?:\/Set)? (?:this card )?without Tributing, but its original ATK becomes (\d+)/i.exec((card && card.desc) || "")
    return m ? Number(m[1]) : null
}

// "This card cannot attack during the turn it is Special Summoned this way": its own Special
// Summon from the hand (Hieratic Dragon of Tefnuit).
export const noAttackWhenSummonedFromHand = (card) => /cannot attack (?:during )?the turn (?:it|this card) (?:is|was) Special Summoned this way/i.test((card && card.desc) || "")

// A tributed monster and its Xyz Materials, as they go to the graveyard.
export function asTributed(card) {
    const { xyzMaterials = [], destroyedTurn, ...rest } = card
    return [{ ...rest, exists: false, set: false, defensePosition: false, counters: 0, highlighted: false }, ...xyzMaterials]
}

// Elemental HERO Necroshade: "Once, while this card is in the Graveyard, 1 Level 5 or higher
// "Elemental HERO" monster you Normal Summon can be Summoned without Tributing." The index of a
// Necroshade in the graveyard that hasn't been used this way (card.necroshadeUsed), or -1.
export function necroshadeIndex(card, graveyard, set) {
    if (set || !card || !/Monster/.test(card.type || "") || (Number(card.level) || 0) < 5 || !/^Elemental HERO\b/.test(card.name || "")) return -1
    return (graveyard || []).findIndex(c => c && c.name === "Elemental HERO Necroshade" && !c.necroshadeUsed)
}

// Black Sonic, Delta Crow - Anti Reverse: "If you control exactly 3 "Blackwing" monsters (and no other
// monsters), you can activate this card from your hand." True for a Trap with no such condition.
export const handTrapCondition = (card, board) => {
    const m = /If you control exactly 3 "([^"]+)" monsters( \(and no other monsters\))?, you can activate this card from your hand/i.exec((card && card.desc) || "")
    if (!m) return true
    const mine = ((board && board.m1) || []).map(s => (s && s.card ? s.card : s)).filter(c => c && c.exists)
    return mine.filter(c => !c.set && String(c.name || "").includes(m[1])).length === 3 && (!m[2] || mine.length === 3)
}
