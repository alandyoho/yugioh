// Numbers about a deck, for the Deck Stats popup. A deck is { mainDeck, extraDeck }, each card
// once with its quantity.

const qty = (card) => Number(card && card.quantity) || 1
const isSpell = (c) => /Spell/.test(c.type || "")
const isTrap = (c) => /Trap/.test(c.type || "")

// n choose k, as a float (decks are small enough for this to be exact in practice).
function choose(n, k) {
    if (k < 0 || k > n) return 0
    let r = 1
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
    return r
}

// The chance of holding at least one of `copies` cards after drawing `drawn` from a deck of `size`.
export function chanceToDraw(copies, size, drawn) {
    if (copies <= 0 || size <= 0) return 0
    if (drawn >= size) return 1
    return 1 - choose(size - copies, drawn) / choose(size, drawn)
}

export const OPENING_HAND = 5

export function deckStats(deck) {
    const main = (deck && Array.isArray(deck.mainDeck) ? deck.mainDeck : [])
    const extra = (deck && Array.isArray(deck.extraDeck) ? deck.extraDeck : [])
    const count = (cards, test = () => true) => cards.filter(test).reduce((n, c) => n + qty(c), 0)
    const monsters = main.filter(c => !isSpell(c) && !isTrap(c))
    const size = count(main)

    // Main Deck monsters by Level: 1-12, and how many need Tributes.
    const levels = Array.from({ length: 12 }, (_, i) => ({ level: i + 1, count: 0 }))
    for (const c of monsters) {
        const level = Number(c.level)
        if (level >= 1 && level <= 12) levels[level - 1].count += qty(c)
    }
    const tributes = {
        none: levels.slice(0, 4).reduce((n, l) => n + l.count, 0),
        one: levels.slice(4, 6).reduce((n, l) => n + l.count, 0),
        two: levels.slice(6).reduce((n, l) => n + l.count, 0),
    }
    // Spells and Traps by kind (Normal, Continuous, Quick-Play...), most first.
    const kinds = (test) => {
        const by = {}
        for (const c of main.filter(test)) by[c.race || "Normal"] = (by[c.race || "Normal"] || 0) + qty(c)
        return Object.entries(by).map(([kind, n]) => ({ kind, count: n })).sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind))
    }
    const attributes = {}
    for (const c of monsters) if (c.attribute) attributes[c.attribute] = (attributes[c.attribute] || 0) + qty(c)
    // Extra Deck by kind.
    const extraKinds = {}
    for (const c of extra) {
        const kind = /Synchro/.test(c.type) ? "Synchro" : /XYZ|Xyz/.test(c.type) ? "Xyz" : /Fusion/.test(c.type) ? "Fusion" : "Other"
        extraKinds[kind] = (extraKinds[kind] || 0) + qty(c)
    }
    // Each card's chance to be in the opening hand (5 cards), and by the first draw (6).
    const odds = main.map(c => ({
        name: c.name,
        copies: qty(c),
        opening: chanceToDraw(qty(c), size, OPENING_HAND),
        firstDraw: chanceToDraw(qty(c), size, OPENING_HAND + 1),
    })).sort((a, b) => b.copies - a.copies || a.name.localeCompare(b.name))
    const sum = (list) => list.reduce((n, x) => n + x.count, 0)
    return {
        size,
        extraSize: count(extra),
        monsters: count(monsters),
        spells: count(main, isSpell),
        traps: count(main, isTrap),
        levels,
        tributes,
        spellKinds: kinds(isSpell),
        trapKinds: kinds(isTrap),
        attributes: Object.entries(attributes).map(([attribute, n]) => ({ attribute, count: n })).sort((a, b) => b.count - a.count),
        extraKinds: Object.entries(extraKinds).map(([kind, n]) => ({ kind, count: n })).sort((a, b) => b.count - a.count),
        odds,
        // The chance of opening with at least one monster you can Normal Summon without a Tribute.
        openWithSmallMonster: chanceToDraw(tributes.none, size, OPENING_HAND),
        sum,
    }
}

export const percent = (p) => (p >= 0.995 ? "100%" : p > 0 && p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`)
