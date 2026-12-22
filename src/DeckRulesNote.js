import React from "react"
import { Text, View, Alert } from "react-native"
import { deckProblems, statusOf, limitOf, LIST_NAME } from "../server/shared/banlist"

// What's wrong with a deck under the 2014 rules, shown in the deck builder. Nothing when it's fine.
export const DeckRulesNote = ({ deck }) => {
    const problems = deck ? deckProblems(deck) : []
    if (!problems.length) return null
    return (
        <View accessibilityLabel="Deck rules" style={{ marginHorizontal: 20, marginBottom: 8, padding: 10, borderRadius: 8, backgroundColor: "#FDECEC", borderWidth: 1, borderColor: "#E0A0A0" }}>
            <Text style={{ fontWeight: "800", fontSize: 15, color: "#8B0000" }}>Can't be used in a duel yet</Text>
            {problems.map((problem) => <Text key={problem} style={{ fontSize: 14, color: "#5A0000", marginTop: 2 }}>{`• ${problem}`}</Text>)}
        </View>
    )
}

// After adding a card: explain a refusal from addCardsToDeck ("forbidden" or "max quantity reached").
export const explainAddResult = (result, card) => {
    if (result === "forbidden") Alert.alert(`${card.name} is Forbidden`, `It can't be put in a deck under the ${LIST_NAME}.`)
    else if (result === "max quantity reached") {
        const limit = limitOf(card)
        const why = statusOf(card) ? `${card.name} is ${statusOf(card)}` : "A deck can have at most 3 copies of a card"
        Alert.alert("No more copies", `${why}: the deck already has ${limit === 1 ? "its 1 copy" : `${limit} copies`}.`)
    }
}
