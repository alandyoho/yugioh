import React from "react"
import { Text, View } from "react-native"
import Alert from "./components/duelAlert"
import { deckProblems, statusOf, limitOf, LIST_NAME, SIDE_MAX } from "../server/shared/banlist"
import { PILES } from "../server/shared/side-deck"
import { colors, radius } from './ui/theme';

// What's wrong with a deck under the 2014 rules, shown in the deck builder. Nothing when it's fine.
export const DeckRulesNote = ({ deck }) => {
    const problems = deck ? deckProblems(deck) : []
    if (!problems.length) return null
    return (
        <View accessibilityLabel="Deck rules" style={{ marginHorizontal: 20, marginBottom: 8, padding: 10, borderRadius: radius.control, backgroundColor: colors.dangerSoft, borderWidth: 1, borderColor: colors.dangerBorder }}>
            <Text style={{ fontWeight: "800", fontSize: 15, color: colors.text }}>Can't be used in a duel yet</Text>
            {problems.map((problem) => <Text key={problem} style={{ fontSize: 14, color: colors.text, marginTop: 2 }}>{`• ${problem}`}</Text>)}
        </View>
    )
}

// A card's place on the 2014 list, over its picture in the deck builder's search results:
// nothing for a card a deck may have 3 of.
const BADGE_COLORS = { Forbidden: colors.danger, Limited: colors.warning, "Semi-Limited": colors.warning }
// compact: a small badge for a card in the search grid.
export const StatusBadge = ({ card, compact }) => {
    const status = statusOf(card)
    if (!status) return null
    const label = compact
        ? (status === "Forbidden" ? "FORBIDDEN" : `${status === "Limited" ? "LIMITED" : "SEMI"} · ${limitOf(card)}`)
        : (status === "Forbidden" ? "FORBIDDEN" : `${status.toUpperCase()} · ${limitOf(card)}`)
    return (
        <View pointerEvents="none" accessibilityLabel={`${status}${status === "Forbidden" ? "" : `, at most ${limitOf(card)}`}`}
            style={{ position: "absolute", top: compact ? 4 : "38%", alignSelf: "center", paddingVertical: compact ? 2 : 4, paddingHorizontal: compact ? 6 : 12, borderRadius: 14, backgroundColor: BADGE_COLORS[status], borderWidth: compact ? 1 : 2, borderColor: colors.surface }}>
            <Text style={{ color: colors.onAccent, fontWeight: "900", fontSize: compact ? 9 : 15, letterSpacing: 0.5 }}>{label}</Text>
        </View>
    )
}

// A Side Deck that can't take another card.
export const explainSideFull = () => Alert.alert("Your Side Deck is full", `It can have at most ${SIDE_MAX} cards.`)

// How many copies of a card a deck has outside one of its parts ("mainDeck", "extraDeck", "sideDeck").
export const copiesElsewhere = (deck, card, pile) => (card ? PILES.filter((p) => p !== pile).flatMap((p) => (deck && deck[p]) || [])
    .filter((c) => c.name === card.name).reduce((n, c) => n + (Number(c.quantity) || 1), 0) : 0)

// After adding a card: explain a refusal from addCardsToDeck ("forbidden", "side full" or "max quantity reached").
export const explainAddResult = (result, card) => {
    if (result === "forbidden") Alert.alert(`${card.name} is Forbidden`, `It can't be put in a deck under the ${LIST_NAME}.`)
    else if (result === "side full") explainSideFull()
    else if (result === "max quantity reached") {
        const limit = limitOf(card)
        const why = statusOf(card) ? `${card.name} is ${statusOf(card)}` : "A deck can have at most 3 copies of a card"
        Alert.alert("No more copies", `${why}: the deck already has ${limit === 1 ? "its 1 copy" : `${limit} copies`}.`)
    }
}
