import React from "react"
import { View, Text } from "react-native"

// A zone that can't be used (server/shared/blocked-zones.js): crossed out, with the card that blocks it.
export default function BlockedZone({ slot, upsideDown }) {
    const card = slot && slot.card ? slot.card : slot
    if (!card || card.exists || !card.blocked) return null
    return (
        <View pointerEvents="none" accessibilityLabel={`This zone can't be used: ${card.blocked}`} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 10, backgroundColor: "rgba(120,20,20,0.35)", justifyContent: "center", alignItems: "center", padding: 2, ...(upsideDown ? { transform: [{ rotate: "180deg" }] } : {}) }}>
            <Text style={{ fontSize: 28, fontWeight: "900", color: "#FFF", lineHeight: 30 }}>✕</Text>
            <Text numberOfLines={2} style={{ fontSize: 9, color: "#FFF", textAlign: "center" }}>{card.blocked}</Text>
        </View>
    )
}
