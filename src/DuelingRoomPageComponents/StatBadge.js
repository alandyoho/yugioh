import React from "react"
import { View, Text } from "react-native"
import { colors } from '../ui/theme';

// A monster's current ATK/DEF, shown on its zone only when card effects have changed them
// (green when higher than printed, red when lower). stats: from currentStats().
export default function StatBadge({ stats, upsideDown }) {
    if (!stats || !stats.changes.length) return null
    const atkDiff = stats.atk - stats.baseAtk, defDiff = stats.def - stats.baseDef
    if (!atkDiff && !defDiff) return null
    const color = (d) => (d > 0 ? "#7CFC9A" : d < 0 ? "#FF8A80" : colors.white)
    return (
        <View pointerEvents="none" accessibilityLabel={`ATK ${stats.atk}, DEF ${stats.def}`}
            style={{ position: "absolute", left: 1, right: 1, [upsideDown ? "top" : "bottom"]: 1, zIndex: 20, borderRadius: 4, backgroundColor: "rgba(0,0,0,0.78)", paddingVertical: 1, alignItems: "center", transform: upsideDown ? [{ rotate: "180deg" }] : [] }}>
            <Text style={{ fontSize: 9, fontWeight: "800" }}>
                <Text style={{ color: color(atkDiff) }}>{stats.atk}</Text>
                <Text style={{ color: colors.border }}>/</Text>
                <Text style={{ color: color(defDiff) }}>{stats.def}</Text>
            </Text>
        </View>
    )
}
