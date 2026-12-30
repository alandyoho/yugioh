import React from "react"
import { View, Text } from "react-native"
import { restrictionLabels } from "../../server/shared/restrictions"
import { colors } from '../ui/duelTheme';

// What a face-up monster's own text says about it ("Can't attack", "Piercing"), shown at the top
// of its zone. The first label, and how many more there are; Examine lists them all.
// context: { own, other } boards, for restrictions that depend on the field.
// upsideDown: on the opponent's half, which is drawn rotated; the tag is turned back to read.
export default function RestrictionTag({ card, turn, context, upsideDown }) {
    if (!card || !card.exists || card.set) return null
    const labels = restrictionLabels(card, turn, context)
    if (!labels.length) return null
    const warn = /^Can't attack/.test(labels[0])
    return (
        <View pointerEvents="none" accessibilityLabel={labels.join(", ")}
            style={{ position: "absolute", left: 1, right: 1, [upsideDown ? "bottom" : "top"]: 1, zIndex: 20, transform: upsideDown ? [{ rotate: "180deg" }] : [], borderRadius: 4, backgroundColor: warn ? "rgba(176,0,32,0.88)" : "rgba(20,60,140,0.88)", paddingVertical: 1, paddingHorizontal: 2, alignItems: "center" }}>
            <Text numberOfLines={2} style={{ fontSize: 8, fontWeight: "800", color: colors.text, textAlign: "center" }}>
                {labels[0]}{labels.length > 1 ? ` +${labels.length - 1}` : ""}
            </Text>
        </View>
    )
}
