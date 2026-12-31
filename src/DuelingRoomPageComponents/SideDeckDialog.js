import React, { useEffect, useMemo, useState } from "react"
import Alert from "../components/duelAlert"
import { duelDeck } from "../../backend/client"
import { deckProblems } from "../../server/shared/banlist"
import { arrangeDeck, copiesOf, isExtraDeckCard, layoutOf, PILES } from "../../server/shared/side-deck"
import PickCardsDialog from "./PickCardsDialog"

const TITLES = { sideDeck: "Side Deck · tap to bring in", mainDeck: "Main Deck · tap to take out", extraDeck: "Extra Deck · tap to take out" }

// Between the duels of a Match: swap cards from the Side Deck with the Main and Extra Deck, one for
// one. The server keeps the swap for the rest of the Match and never tells the opponent.
export default function SideDeckDialog({ host, username, onClose }) {
    const [deck, setDeck] = useState(null)
    const [chosen, setChosen] = useState([])
    const [saving, setSaving] = useState(false)
    useEffect(() => {
        let open = true
        duelDeck({ host, username, op: "side" }).then(
            (answer) => open && setDeck(answer),
            (error) => { if (open) { onClose(); Alert.alert("Couldn't open your Side Deck", error.message) } })
        return () => { open = false }
    }, [])

    // One entry per copy, so a single copy of three can be swapped.
    const sections = useMemo(() => ["sideDeck", "extraDeck", "mainDeck"].map((pile) => ({
        title: TITLES[pile],
        items: ((deck && deck[pile]) || []).flatMap((card) => Array.from({ length: copiesOf(card) }, (_, i) => ({ key: `${pile}|${card.id}|${i}`, card }))),
    })), [deck])
    const coming = chosen.filter((key) => key.startsWith("sideDeck|")).length
    const going = chosen.length - coming

    // The Deck with the chosen cards swapped, or null when it isn't one for one.
    const swapped = useMemo(() => {
        if (!deck || !chosen.length || coming !== going) return null
        const layout = layoutOf(deck)
        const isExtra = (id) => isExtraDeckCard((deck.sideDeck || []).find((c) => String(c.id) === id))
        for (const key of chosen) {
            const [from, id] = key.split("|")
            const to = from !== "sideDeck" ? "sideDeck" : isExtra(id) ? "extraDeck" : "mainDeck"
            layout[from][id] -= 1
            if (!layout[from][id]) delete layout[from][id]
            layout[to][id] = (layout[to][id] || 0) + 1
        }
        const next = arrangeDeck(deck, layout)
        return next && { layout, problems: deckProblems(next) }
    }, [deck, chosen])

    const save = async (layout) => {
        if (saving) return
        setSaving(true)
        try {
            await duelDeck({ host, username, op: "swap", layout })
            onClose()
        } catch (error) {
            setSaving(false)
            Alert.alert("Couldn't swap those cards", error.message)
        }
    }
    const changed = !!deck && JSON.stringify(sorted(layoutOf(deck))) !== JSON.stringify(sorted(deck.original))
    const ready = !!swapped && !swapped.problems.length
    const status = !deck ? "Getting your Deck…"
        : swapped && swapped.problems.length ? swapped.problems[0]
        : !chosen.length ? "Swap one for one. Hold a card to read it."
        : `Out: ${going} · In: ${coming}`
    return (
        <PickCardsDialog
            title="Side Deck"
            subtitle="For the next duel of this Match"
            sections={sections}
            emptyText=""
            chosen={chosen}
            onToggle={(key) => setChosen((was) => (was.includes(key) ? was.filter((k) => k !== key) : [...was, key]))}
            status={status}
            ready={ready}
            confirmTitle={saving ? "Swapping…" : ready ? `Swap ${going}` : "Swap"}
            confirmDisabled={!ready || saving}
            onConfirm={() => save(swapped.layout)}
            onCancel={onClose}
            otherAction={changed && !saving ? { title: "Back to My Original Deck", onPress: () => save(deck.original) } : null}
        />
    )
}

const sorted = (layout) => PILES.map((pile) => Object.entries((layout && layout[pile]) || {}).sort(([a], [b]) => (a < b ? -1 : 1)))
