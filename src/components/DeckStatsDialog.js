import React from "react"
import { View, Text, ScrollView, StyleSheet } from "react-native"
import Modal from "./AppModal"
import { colors, type } from '../ui/theme';
import { DuelWindow, palette } from '../ui/terminal';
import AppButton from '../ui/AppButton';
import { deckStats, percent, OPENING_HAND } from '../utils/deckStats';

const ONE_TRIBUTE = palette.electric
const TWO_TRIBUTES = colors.warning

// Deck Stats: what a deck is made of, its monsters' Levels, and how likely each card is to be in
// your opening hand. deck: { mainDeck, extraDeck }.
export default function DeckStatsDialog({ deck, name, visible, onClose }) {
    if (!visible) return null
    const s = deckStats(deck)
    const tallest = Math.max(1, ...s.levels.map(l => l.count))
    const lastLevel = Math.max(4, ...s.levels.filter(l => l.count).map(l => l.level))
    const row = (label, value) => (
        <View style={styles.row} key={label}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{value}</Text>
        </View>
    )
    const split = (list, key) => list.map(x => `${x[key]} ${x.count}`).join(" · ")
    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.dim}>
                <DuelWindow style={styles.box}>
                    <Text style={styles.title}>Deck Stats</Text>
                    <Text style={styles.subtitle} numberOfLines={1}>{name}</Text>
                    <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ paddingBottom: 6 }}>
                        <View style={styles.tiles}>
                            {[["Main Deck", s.size], ["Monsters", s.monsters], ["Spells", s.spells], ["Traps", s.traps], ["Extra Deck", s.extraSize]].map(([label, n]) => (
                                <View key={label} style={styles.tile}>
                                    <Text style={styles.tileNumber}>{n}</Text>
                                    <Text style={styles.tileLabel}>{label}</Text>
                                </View>
                            ))}
                        </View>

                        {s.monsters > 0 && (
                            <>
                                <Text style={styles.heading}>Monster Levels</Text>
                                <View style={styles.chart} accessibilityLabel={`Monster Levels: ${s.levels.filter(l => l.count).map(l => `Level ${l.level}, ${l.count}`).join("; ")}`}>
                                    {s.levels.slice(0, lastLevel).map(l => (
                                        <View key={l.level} style={styles.barColumn}>
                                            <Text style={styles.barCount}>{l.count || ""}</Text>
                                            <View style={[styles.bar, { height: 4 + (l.count / tallest) * 80, backgroundColor: l.count ? (l.level <= 4 ? colors.accent : l.level <= 6 ? ONE_TRIBUTE : TWO_TRIBUTES) : colors.border }]} />
                                            <Text style={styles.barLabel}>{l.level}</Text>
                                        </View>
                                    ))}
                                </View>
                                <View style={styles.legend}>
                                    <Legend color={colors.accent} text={`No Tribute: ${s.tributes.none}`} />
                                    <Legend color={ONE_TRIBUTE} text={`1 Tribute: ${s.tributes.one}`} />
                                    <Legend color={TWO_TRIBUTES} text={`2 Tributes: ${s.tributes.two}`} />
                                </View>
                                <Text style={styles.note}>
                                    You open with at least one monster that needs no Tribute {percent(s.openWithSmallMonster)} of the time.
                                </Text>
                                {s.attributes.length > 0 && row("Attributes", split(s.attributes, "attribute"))}
                            </>
                        )}
                        {s.spellKinds.length > 0 && row("Spells", split(s.spellKinds, "kind"))}
                        {s.trapKinds.length > 0 && row("Traps", split(s.trapKinds, "kind"))}
                        {s.extraKinds.length > 0 && row("Extra Deck", split(s.extraKinds, "kind"))}

                        {s.odds.length > 0 && (
                            <>
                                <Text style={styles.heading}>Drawing each card</Text>
                                <View style={styles.oddsHeader}>
                                    <Text style={[styles.oddsName, styles.oddsHead]}>Card</Text>
                                    <Text style={[styles.oddsNumber, styles.oddsHead]}>In opening hand</Text>
                                    <Text style={[styles.oddsNumber, styles.oddsHead]}>With 1st draw</Text>
                                </View>
                                {s.odds.map(o => (
                                    <View key={o.name} style={styles.oddsRow}>
                                        <Text style={styles.oddsName} numberOfLines={1}>{o.name} <Text style={styles.copies}>×{o.copies}</Text></Text>
                                        <Text style={styles.oddsNumber}>{percent(o.opening)}</Text>
                                        <Text style={styles.oddsNumber}>{percent(o.firstDraw)}</Text>
                                    </View>
                                ))}
                                <Text style={styles.note}>The chance of at least one copy in your {OPENING_HAND}-card opening hand, and after your first draw.</Text>
                            </>
                        )}
                        {!s.size && !s.extraSize && <Text style={styles.note}>This deck has no cards yet.</Text>}
                    </ScrollView>
                    <AppButton title="Done" onPress={onClose} style={{ marginTop: 10 }} />
                </DuelWindow>
            </View>
        </Modal>
    )
}

const Legend = ({ color, text }) => (
    <View style={{ flexDirection: "row", alignItems: "center", marginRight: 12 }}>
        <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color, marginRight: 5 }} />
        <Text style={styles.legendText}>{text}</Text>
    </View>
)

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "92%", maxWidth: 440, padding: 16 },
    title: { ...StyleSheet.flatten(type.heading), textAlign: "left" },
    subtitle: { fontSize: 14, color: colors.textMuted, marginBottom: 10 },
    tiles: { flexDirection: "row", gap: 6 },
    tile: { flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: 4, paddingVertical: 8, alignItems: "center" },
    tileNumber: { fontSize: 20, fontWeight: "800", color: colors.text },
    tileLabel: { fontSize: 11, color: colors.textMuted, textAlign: "center" },
    heading: { fontSize: 15, fontWeight: "800", color: colors.text, marginTop: 16, marginBottom: 6 },
    chart: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 116 },
    barColumn: { flex: 1, alignItems: "center", justifyContent: "flex-end" },
    bar: { width: "62%", borderRadius: 3 },
    barCount: { fontSize: 11, fontWeight: "700", color: colors.text, marginBottom: 2 },
    barLabel: { fontSize: 11, color: colors.textMuted, marginTop: 3 },
    legend: { flexDirection: "row", flexWrap: "wrap", marginTop: 8 },
    legendText: { fontSize: 12, color: colors.textMuted },
    note: { fontSize: 12, color: colors.textMuted, marginTop: 8 },
    row: { flexDirection: "row", marginTop: 10 },
    label: { width: 84, fontSize: 13, fontWeight: "700", color: colors.text },
    value: { flex: 1, fontSize: 13, color: colors.text },
    oddsHeader: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingBottom: 4 },
    oddsHead: { fontSize: 11, fontWeight: "700", color: colors.textMuted },
    oddsRow: { flexDirection: "row", paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    oddsName: { flex: 1, fontSize: 13, color: colors.text },
    copies: { color: colors.textMuted },
    oddsNumber: { width: 82, fontSize: 13, color: colors.text, textAlign: "right" },
})
