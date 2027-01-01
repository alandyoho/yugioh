import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Animated, Dimensions } from "react-native"
import { DuelText as Text } from "../components/NameText"
import { duelText } from "../utils/playerNames"
import Modal from "../components/AppModal"
import { createAudioPlayer } from "expo-audio"
import { colors } from '../ui/duelTheme';
import Avatar from '../components/Avatar';
import Badge from '../components/Badge';
import { badgeOf } from '../../server/shared/badges';
import { DuelButton, DuelWindow, TerminalPanel, palette, terminalText } from '../ui/terminal';

// Life Points: a large number for each player that counts to its new value when it changes,
// and a calculator to change it.

export const LOW_LIFE_POINTS = 1000
const COUNT_MS = 900
// The player's picture, in the empty tile beside their panel (below yours, above your opponent's).
const PICTURE = 44, PICTURE_GAP = 11 // leaves room for a rank's ring, on the shortest screens too
// The bigger one at the top of the calculator: as large as the screen's height leaves room for,
// and none on the shortest screens, where the buttons need all of it.
const CALCULATOR_HEIGHT = 560 // without the picture
const bigPicture = () => {
    const room = (Dimensions.get("window").height - CALCULATOR_HEIGHT) / 1.5
    return room < 50 ? 0 : Math.round(Math.min(112, room))
}

// Falling ticks for damage or paying, rising ticks and a chime for gaining.
const SOUNDS = { damage: require("../../assets/lp-damage.wav"), gain: require("../../assets/lp-gain.wav") }
const players = {}
function playCountingSound(kind) {
    try {
        if (!players[kind]) players[kind] = createAudioPlayer(SOUNDS[kind])
        const other = players[kind === "damage" ? "gain" : "damage"]
        if (other) other.pause()
        players[kind].seekTo(0)
        players[kind].play()
    } catch (error) {
        console.log("life points sound failed", error)
    }
}

export class LifePointsCounter extends Component {
    constructor(props) {
        super(props)
        this.state = { shown: props.lifePoints }
        this.pulse = new Animated.Value(0)
    }
    componentDidUpdate(prev) {
        const { lifePoints } = this.props
        if (typeof lifePoints !== "number" || lifePoints === prev.lifePoints) return
        if (typeof prev.lifePoints !== "number" || typeof this.state.shown !== "number") {
            this.setState({ shown: lifePoints })
            return
        }
        this.countTo(lifePoints, lifePoints < prev.lifePoints)
    }
    componentWillUnmount() { cancelAnimationFrame(this.frame) }
    countTo(target, damage) {
        cancelAnimationFrame(this.frame)
        const from = this.state.shown
        const startedAt = Date.now()
        if (this.props.soundEnabled) playCountingSound(damage ? "damage" : "gain")
        if (damage && this.props.onDamage) this.props.onDamage(from - target)
        this.pulse.setValue(1)
        Animated.timing(this.pulse, { toValue: 0, duration: COUNT_MS + 300, useNativeDriver: false }).start()
        const step = () => {
            const t = Math.min(1, (Date.now() - startedAt) / COUNT_MS)
            this.setState({ shown: Math.round(from + (target - from) * t) })
            if (t < 1) this.frame = requestAnimationFrame(step)
        }
        this.frame = requestAnimationFrame(step)
    }
    render() {
        const { shown } = this.state
        const { name, hand, active } = this.props
        const badge = badgeOf(this.props.badge)
        const value = typeof shown === "number" ? shown : 8000
        const low = value <= LOW_LIFE_POINTS
        const scale = this.pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] })
        return (
            <TouchableOpacity onPress={this.props.onPress} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} style={this.props.style}
                accessibilityRole="button" accessibilityLabel={`${duelText(name)}${badge ? `, ${badge.name} badge` : ""}: ${Math.max(0, value)} Life Points, ${hand} in hand`}>
                <TerminalPanel tone={low ? "amber" : active ? "cyan" : "muted"} active={active} cut={9} contentStyle={styles.counter}>
                    <Text style={terminalText.telemetry} numberOfLines={1}>{name}</Text>
                    <Animated.Text numberOfLines={1} adjustsFontSizeToFit style={[terminalText.value, low && styles.low, { transform: [{ scale }] }]}>{Math.max(0, value)}</Animated.Text>
                    <View style={styles.hand}>
                        {badge && <Badge id={badge.id} size={18} />}
                        <Text style={terminalText.telemetry} numberOfLines={1}>{`HAND ${hand}`}</Text>
                    </View>
                </TerminalPanel>
                <Avatar imageURL={this.props.imageURL} rank={this.props.rank} size={PICTURE} edge style={[styles.picture, this.props.pictureAbove ? styles.above : styles.below]} />
            </TouchableOpacity>
        )
    }
}

const QUICK = [100, 500, 1000]

export class LifePointsCalculator extends Component {
    state = { target: "me", amount: "" }
    componentDidUpdate(prev) {
        if (this.props.visible && !prev.visible) this.setState({ target: this.props.initialTarget || "me", amount: "" })
    }
    press = (key) => {
        this.setState(({ amount }) => {
            if (key === "⌫") return { amount: amount.slice(0, -1) }
            const next = (amount + key).replace(/^0+/, "")
            return { amount: next.length > 6 ? amount : next }
        })
    }
    add = (n) => this.setState(({ amount }) => ({ amount: String((Number(amount) || 0) + n) }))
    apply = (newLifePoints) => {
        const { target } = this.state
        const player = this.props.players[target]
        this.props.onApply(target, Math.max(0, Math.round(newLifePoints)), player)
    }
    render() {
        const { visible, players, onClose } = this.props
        if (!visible || !players) return null
        const { target, amount } = this.state
        const player = players[target]
        const current = typeof player.lifePoints === "number" ? player.lifePoints : 8000
        const n = Number(amount) || 0
        const picture = bigPicture()
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        {/* The margin is the room a rank's ring takes around the picture. */}
                        {!!picture && <Avatar imageURL={player.imageURL} rank={player.rank} size={picture} moving edge style={{ alignSelf: "center", margin: Math.round(picture * 0.2) }} />}
                        <View style={styles.tabs}>
                            {["me", "them"].map(key => (
                                <TouchableOpacity key={key} onPress={() => this.setState({ target: key })} style={[styles.tab, target === key && styles.tabOn]}>
                                    <Text style={[styles.tabName, target === key && styles.tabTextOn]} numberOfLines={1}>{key === "me" ? "You" : players.them.name}</Text>
                                    <Text style={[styles.tabLp, target === key && styles.tabTextOn]}>{players[key].lifePoints ?? 8000}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <Text style={styles.amount}>{amount || "0"}</Text>
                        <View style={styles.quickRow}>
                            {QUICK.map(q => (
                                <TouchableOpacity key={q} onPress={() => this.add(q)} style={styles.quick}><Text style={styles.quickText}>+{q}</Text></TouchableOpacity>
                            ))}
                        </View>
                        <View style={styles.pad}>
                            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"].map(key => (
                                <TouchableOpacity key={key} onPress={() => this.press(key)} style={styles.key}><Text style={styles.keyText}>{key}</Text></TouchableOpacity>
                            ))}
                        </View>
                        <View style={styles.actions}>
                            <TouchableOpacity disabled={!n} onPress={() => this.apply(current - n)} style={[styles.action, styles.damage, !n && styles.off]}>
                                <Text style={styles.actionText}>− {n || ""}</Text>
                                <Text style={styles.actionSub}>Damage / pay</Text>
                            </TouchableOpacity>
                            <TouchableOpacity disabled={!n} onPress={() => this.apply(current + n)} style={[styles.action, styles.gain, !n && styles.off]}>
                                <Text style={styles.actionText}>+ {n || ""}</Text>
                                <Text style={styles.actionSub}>Gain</Text>
                            </TouchableOpacity>
                        </View>
                        <View style={styles.actions}>
                            <TouchableOpacity onPress={() => this.apply(Math.ceil(current / 2))} style={[styles.action, styles.plain]}>
                                <Text style={[styles.actionText, styles.plainText]}>Halve</Text>
                                <Text style={[styles.actionSub, styles.plainText]}>{current} → {Math.ceil(current / 2)}</Text>
                            </TouchableOpacity>
                            <TouchableOpacity disabled={!amount} onPress={() => this.apply(n)} style={[styles.action, styles.plain, !amount && styles.off]}>
                                <Text style={[styles.actionText, styles.plainText]}>Set</Text>
                                <Text style={[styles.actionSub, styles.plainText]}>to {amount || "…"}</Text>
                            </TouchableOpacity>
                        </View>
                        <DuelButton variant="text" title="Cancel" onPress={onClose} style={styles.close} />
                    </DuelWindow>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    counter: { alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 9 },
    hand: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
    picture: { position: "absolute", alignSelf: "center" },
    above: { bottom: "100%", marginBottom: PICTURE_GAP },
    below: { top: "100%", marginTop: PICTURE_GAP },
    low: { color: palette.amber },
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "88%", maxWidth: 380, padding: 14 },
    tabs: { flexDirection: "row", marginBottom: 8 },
    tab: { flex: 1, marginHorizontal: 3, borderWidth: 1.5, borderColor: colors.accent, borderRadius: 4, paddingVertical: 6, alignItems: "center" },
    tabOn: { backgroundColor: colors.accent },
    tabName: { fontSize: 13, fontWeight: "700", color: colors.text },
    tabLp: { fontSize: 18, fontWeight: "900", color: colors.text },
    tabTextOn: { color: colors.onAccent },
    amount: { fontFamily: terminalText.value.fontFamily, fontSize: 40, fontWeight: "700", textAlign: "center", fontVariant: ["tabular-nums"], color: colors.text },
    quickRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
    quick: { flex: 1, marginHorizontal: 3, backgroundColor: colors.surfaceAlt, borderRadius: 4, paddingVertical: 8, alignItems: "center" },
    quickText: { fontSize: 15, fontWeight: "700", color: colors.text },
    pad: { flexDirection: "row", flexWrap: "wrap" },
    key: { width: "33.33%", paddingVertical: 10, alignItems: "center" },
    keyText: { fontFamily: terminalText.value.fontFamily, fontSize: 22, fontWeight: "600", color: colors.text },
    actions: { flexDirection: "row", marginTop: 6 },
    action: { flex: 1, marginHorizontal: 3, borderRadius: 4, paddingVertical: 8, alignItems: "center" },
    damage: { borderWidth: 1.5, borderColor: colors.danger, backgroundColor: colors.dangerSoft },
    gain: { borderWidth: 1.5, borderColor: colors.success, backgroundColor: colors.accentSoft },
    plain: { borderWidth: 1.5, borderColor: colors.accent },
    off: { opacity: 0.35 },
    actionText: { color: colors.text, fontSize: 18, fontWeight: "800" },
    actionSub: { color: colors.text, fontSize: 12 },
    plainText: { color: colors.accent },
    close: { marginTop: 10, alignItems: "center", paddingVertical: 6 },
})
