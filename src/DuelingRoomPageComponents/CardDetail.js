import React, { Component } from "react"
import { Animated, Dimensions, Image, PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native"
import { colors } from "../ui/duelTheme"
import { DuelButton, DuelWindow, terminalText } from "../ui/terminal"

// The card you're looking at, in a panel at the bottom of the duel screen (docs/terminal-ui-spec.md,
// section 4): its picture, current ATK and DEF, its text, and what you can do with it. Tap the
// picture for the full card; drag the panel down, or tap outside it, to close.
//   stats         from currentStats(), for a monster on the field: what it has now
//   place         where it is, "Your graveyard"
//   restrictions  what its text stops right now (shared/restrictions.js)
//   actions       [{ label, onPress }]; "Use Effect", or else a primary one, is drawn as the main one
//   smallImage(card) -> the uri this phone has stored, or the small picture's address
const DRAG_TO_CLOSE = 90
const isMonster = (card) => /Monster/.test(card.type || "")

// 1600 now and 1200 printed: "1600", "+400".
export function statParts(now, printed) {
    if (now == null || now === "") return null
    const change = typeof now === "number" && typeof printed === "number" ? now - printed : 0
    return { value: String(now), change: change ? `${change > 0 ? "+" : "−"}${Math.abs(change)}` : "", up: change > 0 }
}

export default class CardDetail extends Component {
    state = { large: false }
    drag = new Animated.Value(0)
    settle = () => Animated.spring(this.drag, { toValue: 0, useNativeDriver: true }).start()
    pan = PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && g.dy > Math.abs(g.dx),
        onPanResponderMove: (_, g) => this.drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => (g.dy > DRAG_TO_CLOSE || g.vy > 0.9 ? this.props.onClose() : this.settle()),
        onPanResponderTerminate: () => this.settle(),
    })
    renderStat(label, parts, short) {
        if (!parts) return null
        return (
            <View style={[styles.stat, short && styles.statShort]} accessible accessibilityLabel={`${label} ${parts.value}${parts.change ? `, ${parts.change}` : ""}`}>
                <Text style={terminalText.telemetry}>{label}</Text>
                <View style={styles.statRow}>
                    <Text style={styles.statValue}>{parts.value}</Text>
                    {parts.change ? <Text style={[styles.statChange, { color: parts.up ? colors.accent : colors.warning }]}>{parts.change}</Text> : null}
                </View>
            </View>
        )
    }
    render() {
        const { card, stats, place, restrictions = [], actions = [], smallImage, onClose } = this.props
        if (!card) return null
        const screen = Dimensions.get("window")
        const picture = card.card_images[0].image_url
        if (this.state.large) {
            return (
                <TouchableOpacity activeOpacity={1} onPress={() => this.setState({ large: false })} style={[styles.large, { width: screen.width, height: screen.height }]}
                    accessibilityRole="button" accessibilityLabel={`${card.name}, full picture. Tap to go back.`}>
                    <Image source={{ uri: picture }} resizeMode="contain" style={{ width: screen.width * 0.88, height: screen.height * 0.8 }} />
                </TouchableOpacity>
            )
        }
        const monster = isMonster(card)
        // A short iPhone: a smaller picture and stats, so the card's text still shows.
        const short = screen.height < 700
        const artWidth = short ? (monster ? 84 : 112) : 148
        // Flashes the scroll bar, so text that goes on below the edge can be noticed.
        const scroll = { ref: (v) => { this.text = v }, indicatorStyle: "white", onLayout: () => this.text && this.text.flashScrollIndicators && this.text.flashScrollIndicators() }
        const materials = card.xyzMaterials || []
        const line = (monster ? [card.attribute, card.race, card.type] : [card.race, card.type]).filter(Boolean).join(" · ")
        const level = card.linkval ? ["LINK", card.linkval] : /XYZ/i.test(card.type || "") ? ["RANK", card.level] : ["LEVEL", card.level]
        const main = actions.find(a => a.label === "Use Effect") || actions.find(a => a.primary)
        const rules = (
            <>
                {restrictions.map(text => <Text key={text} style={styles.restriction}>{text}</Text>)}
                <Text style={styles.rules}>{card.desc}</Text>
            </>
        )
        return (
            <Animated.View style={[styles.holder, short && styles.holderShort, { maxHeight: screen.height * (short ? 0.96 : 0.92), transform: [{ translateY: this.drag }] }]}>
                <DuelWindow style={styles.panel}>
                    <View {...this.pan.panHandlers}>
                        <View style={styles.handle} />
                        <View style={styles.head}>
                            <View style={styles.names}>
                                <Text style={styles.name} numberOfLines={2} accessibilityRole="header">{card.name}</Text>
                                <Text style={styles.line} numberOfLines={2}>{line}</Text>
                                {place || card.counters ? <Text style={styles.line}>{[place, card.counters ? `${card.counters} ${card.counters === 1 ? "counter" : "counters"}` : null].filter(Boolean).join(" · ")}</Text> : null}
                            </View>
                            <DuelButton variant="text" size="small" title="Close" onPress={onClose} />
                        </View>
                    </View>
                    <View style={styles.middle}>
                        <TouchableOpacity activeOpacity={0.85} onPress={() => this.setState({ large: true })} accessibilityRole="imagebutton" accessibilityLabel={`${card.name}. Tap for the full picture.`}>
                            <Image source={{ uri: picture }} resizeMode="contain" style={{ width: artWidth, height: Math.round(artWidth * 86 / 59) }} />
                        </TouchableOpacity>
                        {monster ? (
                            <View style={[styles.stats, short && styles.statsShort]}>
                                {this.renderStat("ATK", stats ? statParts(stats.atk, stats.baseAtk) : statParts(card.atk), short)}
                                {card.linkval ? null : this.renderStat("DEF", stats ? statParts(stats.def, stats.baseDef) : statParts(card.def), short)}
                                {this.renderStat(level[0], statParts(level[1]), short)}
                            </View>
                        ) : <ScrollView {...scroll} style={[styles.beside, { maxHeight: Math.round(artWidth * 86 / 59) }]}>{rules}</ScrollView>}
                    </View>
                    {materials.length ? (
                        <View style={styles.materials}>
                            <Text style={styles.line}>{`Xyz Materials (${materials.length})`}</Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.materialRow}>
                                {materials.map((m, i) => <Image key={`${m.id}-${i}`} accessibilityLabel={m.name} source={{ uri: smallImage(m) }} resizeMode="contain" style={styles.material} />)}
                            </ScrollView>
                        </View>
                    ) : null}
                    {monster ? <ScrollView {...scroll} style={[styles.below, { maxHeight: screen.height * 0.35 }]}>{rules}</ScrollView> : null}
                    {main ? <DuelButton title={main.label} onPress={main.onPress} style={styles.main} /> : null}
                    {actions.length > (main ? 1 : 0) ? (
                        <View style={styles.actions}>
                            {actions.filter(a => a !== main).map(a => <DuelButton key={a.label} variant="secondary" size="small" title={a.label} onPress={a.onPress} style={styles.action} />)}
                        </View>
                    ) : null}
                </DuelWindow>
            </Animated.View>
        )
    }
}

const styles = StyleSheet.create({
    holder: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 12, paddingBottom: 28 },
    holderShort: { paddingBottom: 10 },
    panel: { flexShrink: 1, paddingHorizontal: 16, paddingBottom: 16 },
    handle: { alignSelf: "center", width: 36, height: 3, marginTop: 8, marginBottom: 6, backgroundColor: colors.border },
    head: { flexDirection: "row", alignItems: "flex-start" },
    names: { flex: 1 },
    name: { fontFamily: terminalText.phase.fontFamily, fontSize: 18, lineHeight: 22, fontWeight: "700", color: colors.text },
    line: { fontSize: 12, lineHeight: 16, color: colors.textMuted, marginTop: 2 },
    middle: { flexDirection: "row", gap: 12, marginTop: 10 },
    stats: { flex: 1, gap: 8 },
    stat: { minHeight: 54, justifyContent: "center", paddingHorizontal: 10, borderLeftWidth: 2, borderLeftColor: colors.accent, backgroundColor: colors.surfaceAlt },
    statsShort: { gap: 5 },
    statShort: { minHeight: 37, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    statRow: { flexDirection: "row", alignItems: "baseline", gap: 8 },
    statValue: terminalText.value,
    statChange: { ...terminalText.value, fontSize: 15, lineHeight: 20 },
    beside: { flex: 1 },
    below: { flexGrow: 0, flexShrink: 1, marginTop: 12 },
    rules: { fontSize: 14, lineHeight: 19, color: colors.text },
    restriction: { fontSize: 13, lineHeight: 18, fontWeight: "700", color: colors.warning, marginBottom: 4 },
    materials: { marginTop: 10 },
    materialRow: { flexGrow: 0, marginTop: 4 },
    material: { width: 44, height: 64, marginRight: 6 },
    main: { marginTop: 14 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
    action: { flexGrow: 1, flexBasis: "46%", minHeight: 48, paddingHorizontal: 6 },
    large: { alignItems: "center", justifyContent: "center" },
})
