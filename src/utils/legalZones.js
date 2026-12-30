// Which zones on your side light up while you drag a card: where it can be played or moved to.
// Only a guide. Dropping it elsewhere still works as before, since card effects make exceptions.
//   card, from: "hand" | "field" | "ExtraDeckView" | "MainDeckView" | "SendToGraveyard" | "SendToBanishedZone"
//   at: its own zone, like ["m1", 3], when it's on the field
//   board: your board; mine: the card belongs to you
// Returns names like "m13" (Monster Zone 3), "st6" (the Field Zone) and "graveyard0".
import { isXyzMonster, isSynchroMonster } from "../../server/shared/extra-summon.js"
import { vacant } from "../../server/shared/blocked-zones.js"
import { isExtraDeckCard } from "./extraDeck.js"

const cardIn = (slot) => (slot && slot.card ? slot.card : slot)
const ROW = [1, 2, 3, 4, 5]
const isField = (card) => card.race === "Field" && /Spell/.test(card.type || "")
const isMonster = (card) => /Monster|Token/.test(card.type || "") || card.id === "token"
const PILE_OF = { SendToGraveyard: "graveyard", SendToBanishedZone: "banishedZone", MainDeckView: "mainDeck", ExtraDeckView: "extraDeck" }

export function legalZones({ card, from, at = null, board, mine = true }) {
    if (!card || !board || !board.m1 || !board.st) return []
    const free = (row) => ROW.filter((i) => vacant(board[row][i])).map((i) => `${row}${i}`)
    const monster = isMonster(card)
    let zones
    if (from === "field") zones = at && at[0] === "st" && at[1] === 6 ? [] : free(at ? at[0] : "m1")
    // A new Field Spell replaces the old one.
    else if (!monster) zones = isField(card) ? (blocked(board.st[6]) ? [] : ["st6"]) : free("st")
    else {
        zones = free("m1")
        // Dropped onto a monster you control to choose it as a material.
        const onto = isXyzMonster(card) ? from !== "hand" : isSynchroMonster(card) && from === "ExtraDeckView"
        if (onto) zones.push(...ROW.filter((i) => { const c = cardIn(board.m1[i]); return c && c.exists && !c.set }).map((i) => `m1${i}`))
    }
    // From the hand only the zones it can be played in: every pile takes any card, which says nothing.
    if (from === "hand" || !mine || card.id === "token") return zones
    const piles = ["graveyard", "banishedZone", isExtraDeckCard(card) ? "extraDeck" : "mainDeck"].filter((p) => p !== PILE_OF[from])
    return [...zones, ...piles.map((p) => `${p}0`)]
}

const blocked = (slot) => { const c = cardIn(slot); return !!(c && !c.exists && c.blocked) }
