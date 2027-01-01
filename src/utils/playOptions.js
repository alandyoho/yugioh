// The ways to play a card that its window offers (CardDetail), so nothing has to be dragged: each is
// the same move as dropping the card on that zone.
//   card, from: "hand", or the pile popup it's in ("ExtraDeckView" | "MainDeckView" | "SendToGraveyard" | "SendToBanishedZone")
//   board: your board; mine: the card belongs to you
//   tributes: its Normal Summon needs Tributes; trapFromHand: this Trap can be activated from the hand
//   materials: for an Xyz Monster in the Extra Deck, your Monster Zones its Xyz Summon can start on
// Returns [{ label, type, zone }]: type is what the move is ("SpecialSummon", "Set"...), zone where
// it goes, like ["m1", 3]. Left out when there's no zone for it.
import { isSynchroMonster } from "../../server/shared/extra-summon.js"
import { legalZones } from "./legalZones.js"

const cardIn = (slot) => (slot && slot.card ? slot.card : slot)
const zoneOf = (name) => [name.slice(0, -1), Number(name.slice(-1))]
// The Token at the front of the Extra Deck popup, which stands for any Token.
export const isTokenCard = (card) => !!card && card.id === "token"
// The middle zone first, as most players do.
const ORDER = [3, 2, 4, 1, 5, 6]

export function playOptions({ card, from, board, mine = true, tributes = false, trapFromHand = false, materials = [] }) {
    if (!card || !board || !board.m1 || !board.st) return []
    const zones = legalZones({ card, from, board, mine }).map(zoneOf)
    const exists = ([row, i]) => { const c = cardIn(board[row][i]); return !!(c && c.exists) }
    const first = (row, test) => ORDER.map((i) => zones.find(([r, n]) => r === row && n === i)).find((z) => z && test(z))
    const option = (label, zone, type = label.replace(/ /g, "")) => (zone ? [{ label, type, zone }] : [])
    const free = first("m1", (z) => !exists(z))
    if (isTokenCard(card)) return option("Place Token", free, "SpecialSummon")
    if (/Monster/.test(card.type || "")) {
        // With every zone full, a monster that will be used for the Summon makes the room.
        const full = free || ORDER.map((i) => ["m1", i]).find((z) => z[1] < 6 && exists(z))
        if (from === "hand") {
            if (/Ritual/.test(card.type)) return [...option("Ritual Summon", full), ...option("Special Summon", free)]
            return [...option("Normal Summon", tributes ? full : free), ...option("Set", tributes ? full : free), ...option("Special Summon", free)]
        }
        // From a pile it's always a Special Summon. Out of the Extra Deck it starts the card's own kind:
        // an Xyz Monster on a monster that can be its material, a Synchro Monster with its picker.
        const start = from === "ExtraDeckView" && (isSynchroMonster(card) ? full : materials.length ? ["m1", materials[0]] : null)
        return option("Special Summon", start || free)
    }
    // A Spell or Trap in the graveyard or banished isn't played from there, except by its effect.
    if (from === "SendToGraveyard" || from === "SendToBanishedZone") return []
    const place = first("st", () => true)
    if (from !== "hand") return [...option("Place Face-up", place, "Activate"), ...option("Set", place)]
    return [...(/Trap/.test(card.type || "") && !trapFromHand ? [] : option("Activate", place)), ...option("Set", place)]
}
