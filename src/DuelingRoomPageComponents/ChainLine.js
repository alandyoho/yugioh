import React from "react"
import { ScrollView, StyleSheet, View } from "react-native"
import { DuelText as Text } from "../components/NameText"
import { duelText } from "../utils/playerNames"
import { colors } from "../ui/duelTheme"
import { palette, terminalText } from "../ui/terminal"
import { chainRows } from "../utils/chainRows"

const WORDS = { negated: "Negated", resolving: "Resolving now", done: "Done" }

// The Chain as a line, Chain Link 1 at the top. It resolves from the last link up to the first: the
// link being carried out is bright, and finished ones are faded. Your links are cyan, theirs amber.
export default function ChainLine({ pending, me, note = false }) {
    const rows = chainRows(pending, me)
    if (!rows.length) return null
    return (
        <View style={styles.holder}>
            <ScrollView style={styles.scroll} alwaysBounceVertical={false}>
                {rows.map((row, i) => {
                    const color = row.mine ? palette.cyan : palette.amber
                    const over = row.status === "negated" || row.status === "done"
                    const now = row.status === "resolving"
                    return (
                        <View key={row.number} style={styles.row} accessible
                            accessibilityLabel={`Chain Link ${row.number}: ${row.name}, ${duelText(row.by)}${WORDS[row.status] ? `, ${WORDS[row.status]}` : ""}`}>
                            <View style={[styles.rail, over && styles.over]}>
                                <View style={[styles.line, i === 0 && styles.hidden]} />
                                <View style={[styles.node, { borderColor: color }, now && { backgroundColor: color }]}>
                                    <Text style={[styles.number, { color: now ? palette.baseDeep : color }]}>{row.number}</Text>
                                </View>
                                <View style={[styles.line, i === rows.length - 1 && styles.hidden]} />
                            </View>
                            <Text numberOfLines={1} style={[styles.name, over && styles.quiet, row.status === "negated" && styles.negated]}>{row.name}</Text>
                            <Text numberOfLines={1} style={[styles.by, now && { color }]}>{WORDS[row.status] || row.by}</Text>
                        </View>
                    )
                })}
            </ScrollView>
            {note ? <Text style={styles.note}>The last link resolves first.</Text> : null}
        </View>
    )
}

const styles = StyleSheet.create({
    holder: { marginTop: 4, marginBottom: 6 },
    scroll: { flexGrow: 0, maxHeight: 170 },
    row: { flexDirection: "row", alignItems: "center", height: 34 },
    over: { opacity: 0.55 },
    rail: { width: 24, height: 34, alignItems: "center", marginRight: 8 },
    line: { flex: 1, width: 1.5, backgroundColor: palette.telemetry },
    hidden: { backgroundColor: "transparent" },
    node: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
    number: { fontFamily: terminalText.value.fontFamily, fontSize: 11, lineHeight: 14, fontWeight: "700" },
    name: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.text },
    quiet: { color: colors.textMuted },
    negated: { textDecorationLine: "line-through" },
    by: { maxWidth: 110, marginLeft: 8, fontSize: 12, fontWeight: "600", color: colors.textMuted },
    note: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
})
