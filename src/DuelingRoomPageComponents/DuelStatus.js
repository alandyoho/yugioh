import React, { Component } from "react"
import { View, Text, Modal, ScrollView, Dimensions, Animated, TouchableOpacity, StyleSheet, Alert } from "react-native"
import showActionSheet from "../utils/showActionSheet"
import { colors, radius } from '../ui/theme';
import { boardLayout } from '../utils/screenSize';

// Whose turn and phase it is, the coin toss, the duel log and the result, drawn over the
// middle of the duel screen. The duel itself is kept by the server in room.duel.

export const PHASES = ["draw", "standby", "main1", "battle", "main2", "end"]
const SHORT = { draw: "DP", standby: "SP", main1: "M1", battle: "BP", main2: "M2", end: "EP" }
const LONG = { draw: "Draw Phase", standby: "Standby Phase", main1: "Main Phase 1", battle: "Battle Phase", main2: "Main Phase 2", end: "End Phase" }

// The player going first has no Battle Phase on turn 1 (and so no Main Phase 2).
export const skipsBattle = (duel) => duel && duel.turn === 1
export function nextPhaseOf(duel) {
    if (!duel) return null
    if (duel.phase === "end") return null // the turn passes
    if (duel.phase === "main1" && skipsBattle(duel)) return "end"
    return PHASES[PHASES.indexOf(duel.phase) + 1] || "end"
}

export default class DuelStatus extends Component {
    state = { logVisible: false, coinVisible: false, resultDismissed: false }
    coinOpacity = new Animated.Value(0)

    componentDidMount() { this.checkCoinToss() }
    componentDidUpdate(prev) {
        this.checkCoinToss()
        const was = prev.duel && prev.duel.result
        const now = this.props.duel && this.props.duel.result
        if (!was && now && this.state.resultDismissed) this.setState({ resultDismissed: false })
        // A new duel (a rematch): its result card is shown again when it ends.
        if (prev.duel && this.props.duel && prev.duel.startedAt !== this.props.duel.startedAt) this.setState({ resultDismissed: false, rematchSending: false })
    }
    componentWillUnmount() { clearTimeout(this.coinTimer) }

    // Show the coin toss once per duel, only at its very start.
    checkCoinToss() {
        const { duel } = this.props
        if (!duel || this.shownCoinFor === duel.startedAt) return
        this.shownCoinFor = duel.startedAt
        if (duel.turn !== 1 || duel.result) return
        this.setState({ coinVisible: true })
        this.coinOpacity.setValue(0)
        Animated.timing(this.coinOpacity, { toValue: 1, duration: 400, useNativeDriver: false }).start()
        this.coinTimer = setTimeout(() => {
            Animated.timing(this.coinOpacity, { toValue: 0, duration: 400, useNativeDriver: false }).start(() => this.setState({ coinVisible: false }))
        }, 3500)
    }

    openMenu = () => {
        const finished = !!(this.props.duel && this.props.duel.result)
        const asking = !!this.props.alwaysAsk
        const windows = asking ? "Response Windows: Always Ask" : "Response Windows: When I Can Respond"
        const options = ["Replay Last Turn", "Duel Log", ...(this.props.onAlwaysAsk ? [windows] : []), ...(finished ? [] : ["Surrender"]), "Cancel"]
        showActionSheet({ options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: finished ? undefined : options.indexOf("Surrender"), tintColor: colors.accent }, (index) => {
            if (options[index] === "Replay Last Turn") this.props.onReplay && this.props.onReplay()
            if (options[index] === "Duel Log") this.setState({ logVisible: true })
            if (options[index] === windows) {
                // "Always ask": every card your opponent activates, and every monster they Summon,
                // waits for your answer, even when you have nothing to respond with (as in the
                // real game, so a window opening doesn't tell them you hold a response).
                Alert.alert("Response Windows", "When should you get the chance to respond to your opponent's cards and Summons?", [
                    { text: "When I Can Respond", onPress: () => this.props.onAlwaysAsk(false) },
                    { text: "Always Ask", onPress: () => this.props.onAlwaysAsk(true) },
                    { text: "Cancel", style: "cancel" },
                ])
            }
            if (options[index] === "Surrender") {
                Alert.alert(this.props.match ? "Surrender this duel?" : "Surrender?", this.props.match ? "Your opponent wins this duel of the Match." : "Your opponent wins the duel.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Surrender", style: "destructive", onPress: this.props.onSurrender },
                ])
            }
        })
    }

    renderBar() {
        const { duel, me, busy } = this.props
        const myTurn = duel.turnPlayer === me
        const next = nextPhaseOf(duel)
        const log = Array.isArray(duel.log) ? duel.log : []
        const latest = log.length ? log[log.length - 1].text : ""
        const finished = !!duel.result
        const score = this.score()
        return (
            <View style={styles.bar}>
                {score ? <Text style={styles.match} numberOfLines={1}>{`Match · Duel ${this.props.match.number} · You ${score.mine} – ${score.theirs} ${this.props.rival || "them"}`}</Text> : null}
                <View style={styles.row}>
                    <Text style={styles.turn} numberOfLines={1}>
                        {finished ? "Duel over" : `Turn ${duel.turn} · ${myTurn ? "Your turn" : `${duel.turnPlayer}'s turn`}`}
                    </Text>
                    <TouchableOpacity onPress={this.openMenu} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.menu}>
                        <Text style={styles.menuText}>•••</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.phases}>
                    {PHASES.map(phase => {
                        const current = phase === duel.phase && !finished
                        const skipped = skipsBattle(duel) && (phase === "battle" || phase === "main2")
                        return (
                            <View key={phase} style={[styles.chip, current && (myTurn ? styles.chipMine : styles.chipTheirs), skipped && styles.chipSkipped]}>
                                <Text style={[styles.chipText, current && styles.chipTextCurrent]}>{SHORT[phase]}</Text>
                            </View>
                        )
                    })}
                </View>
                {finished && (() => {
                    const r = this.rematchState()
                    return (
                        <TouchableOpacity disabled={r.waiting || this.state.rematchSending} onPress={r.choosing ? () => this.setState({ resultDismissed: false }) : () => this.askRematch()} style={[styles.next, (r.waiting || this.state.rematchSending) && { opacity: 0.6 }]}>
                            <Text style={styles.nextText} numberOfLines={1}>{r.waiting ? r.label : r.going ? (r.choosing ? "Choose who goes first ▸" : "Next Duel ▸") : r.invited ? `${this.props.rival} wants a ${r.what} · Accept ▸` : `${r.label} ▸`}</Text>
                        </TouchableOpacity>
                    )
                })()}
                {!finished && (myTurn ?
                    <TouchableOpacity disabled={busy} onPress={this.props.onNextPhase} style={[styles.next, busy && { opacity: 0.5 }]}>
                        <Text style={styles.nextText}>{next ? `${LONG[next]} ▸` : "End Turn ▸"}</Text>
                    </TouchableOpacity> :
                    <Text style={styles.waiting} numberOfLines={1}>{LONG[duel.phase]}</Text>)}
                {this.props.onShowResponse && !this.props.onShowQuestion ? (
                    <TouchableOpacity onPress={this.props.onShowResponse} style={[styles.next, styles.question]} accessibilityRole="button">
                        <Text style={styles.nextText}>Show the response window ▸</Text>
                    </TouchableOpacity>
                ) : null}
                {this.props.onShowQuestion ? (
                    <TouchableOpacity onPress={this.props.onShowQuestion} style={[styles.next, styles.question]} accessibilityRole="button">
                        <Text style={styles.nextText}>Show the waiting question ▸</Text>
                    </TouchableOpacity>
                ) : null}
                <TouchableOpacity onPress={() => this.setState({ logVisible: true })}>
                    <Text style={styles.latest} numberOfLines={2}>{latest}</Text>
                </TouchableOpacity>
            </View>
        )
    }

    renderLog() {
        const log = (this.props.duel && Array.isArray(this.props.duel.log)) ? this.props.duel.log : []
        return (
            <Modal visible={this.state.logVisible} transparent animationType="fade" onRequestClose={() => this.setState({ logVisible: false })}>
                <View style={styles.dim}>
                    <View style={styles.logBox}>
                        <Text style={styles.logTitle}>Duel Log</Text>
                        <ScrollView style={{ flexGrow: 0 }} ref={v => { this.logScroll = v }} onContentSizeChange={() => this.logScroll && this.logScroll.scrollToEnd({ animated: false })}>
                            {log.map((entry, i) => <Text key={i} style={styles.logLine}>{entry.text}</Text>)}
                        </ScrollView>
                        <TouchableOpacity onPress={() => this.setState({ logVisible: false })} style={styles.button}>
                            <Text style={styles.buttonText}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        )
    }

    renderCoin() {
        const { duel, me } = this.props
        if (!this.state.coinVisible || !duel) return null
        const first = duel.firstPlayer === me ? "You go first" : `${duel.firstPlayer} goes first`
        return (
            <Animated.View pointerEvents="none" style={[styles.coin, { opacity: this.coinOpacity }]}>
                {/* No coin in a Match's later duels when the last one's loser chose. */}
                {duel.coin ? <View style={styles.coinFace}><Text style={styles.coinFaceText}>{duel.coin === "heads" ? "H" : "T"}</Text></View> : null}
                <Text style={styles.coinTitle}>{duel.coin ? `Coin toss: ${duel.coin === "heads" ? "Heads" : "Tails"}` : `Duel ${(this.props.match && this.props.match.number) || ""}`}</Text>
                <Text style={styles.coinText}>{first}</Text>
                {duel.firstPlayer === me && <Text style={styles.coinNote}>The first player doesn't draw or attack on turn 1.</Text>}
            </Animated.View>
        )
    }

    // The Match's score from this player's side, or null in a single duel (the server's match.js).
    score() {
        const { match, hosting } = this.props
        if (!match || !match.wins) return null
        const { host, guest } = match.wins
        return hosting ? { mine: host, theirs: guest } : { mine: guest, theirs: host }
    }
    // What the button after a duel does, depending on who has asked (room.rematch): "Rematch",
    // "Accept Rematch" or "Waiting for …". In a Match that's still going it starts the next duel
    // (going), and whoever lost the last one chooses who goes first (choosing).
    rematchState() {
        const { rematch = [], me, rival, match, duel } = this.props
        const going = !!(match && !match.over)
        const what = match ? "new Match" : "rematch"
        const label = going ? "Next Duel" : match ? "New Match" : "Rematch"
        if (rematch.includes(me)) return { going, what, label: `Waiting for ${rival || "your opponent"}…`, waiting: true }
        const choosing = going && !!(duel && duel.result && duel.result.loser === me)
        if (rival && rematch.includes(rival)) return { going, what, choosing, label: going ? label : `Accept ${label}`, invited: true }
        return { going, what, choosing, label }
    }
    askRematch = async (first) => {
        if (this.state.rematchSending || !this.props.onRematch) return
        this.setState({ rematchSending: true })
        try { await this.props.onRematch(first) } finally { this.setState({ rematchSending: false }) }
    }

    renderResult() {
        const { duel, me, match, rival } = this.props
        if (!duel || !duel.result || this.state.resultDismissed) return null
        const { reason } = duel.result
        const score = this.score()
        // The Match's result once it's decided, otherwise this duel's.
        const decided = !!(score && match.over)
        const winner = decided ? match.winner : duel.result.winner
        const what = decided ? " the Match" : score ? ` Duel ${match.number}` : ""
        const title = !winner ? (decided ? "The Match Is a Draw" : "Draw") : winner === me ? `You Win${what}!` : `You Lose${what}`
        const rematch = this.rematchState()
        const busy = rematch.waiting || this.state.rematchSending
        const asked = rematch.invited ? (rematch.going ? `${rival} is ready for the next duel.` : `${rival} wants a ${rematch.what}.`)
            : rematch.waiting ? (rematch.going ? "You're ready for the next duel." : `You asked for a ${rematch.what}.`)
            : rematch.going && duel.result.winner === me ? `${rival} chooses who goes first.` : ""
        return (
            <View style={styles.resultDim}>
                <View style={styles.resultBox}>
                    <Text style={[styles.resultTitle, { color: !winner ? colors.text : winner === me ? colors.success : colors.danger }]}>{title}</Text>
                    <Text style={styles.resultReason}>{reason}.</Text>
                    <Text style={styles.resultTurns}>The duel lasted {duel.turn} {duel.turn === 1 ? "turn" : "turns"}.</Text>
                    {score ? <View style={styles.score} accessible accessibilityLabel={`Match score: you ${score.mine}, ${rival || "your opponent"} ${score.theirs}`}>
                        <Text style={styles.scoreNumbers}>{score.mine} – {score.theirs}</Text>
                        <Text style={styles.scoreNote} numberOfLines={1}>{`You – ${rival || "Opponent"} · Best of 3`}</Text>
                    </View> : null}
                    {rival ? <Text style={styles.resultTurns}>{asked}</Text> : null}
                    {rematch.choosing ? <View>
                        <Text style={styles.choose}>You choose who goes first in Duel {match.number + 1}.</Text>
                        <View style={{ flexDirection: "row" }}>
                            {[["Go First", me], ["Go Second", rival]].map(([label, first], i) => (
                                <TouchableOpacity key={label} disabled={busy} onPress={() => this.askRematch(first)} accessibilityRole="button" accessibilityLabel={label}
                                    style={[styles.button, { flex: 1, marginLeft: i ? 10 : 0 }, busy && { opacity: 0.6 }]}>
                                    <Text style={styles.buttonText}>{label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    </View> :
                    <TouchableOpacity disabled={busy} onPress={() => this.askRematch()} style={[styles.button, busy && { opacity: 0.6 }]}
                        accessibilityRole="button" accessibilityLabel={rematch.label}>
                        <Text style={styles.buttonText}>{rematch.label}</Text>
                    </TouchableOpacity>}
                    <TouchableOpacity onPress={this.props.onLeave} style={[styles.button, styles.buttonPlain]}>
                        <Text style={[styles.buttonText, { color: colors.accent }]}>{rematch.going ? "Leave Match" : "Leave Duel"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => this.setState({ resultDismissed: true })} style={[styles.button, styles.buttonPlain]}>
                        <Text style={[styles.buttonText, { color: colors.accent }]}>View the Board</Text>
                    </TouchableOpacity>
                </View>
            </View>
        )
    }

    render() {
        const { duel } = this.props
        if (!duel) return null
        return (
            <React.Fragment>
                <View pointerEvents="box-none" style={[styles.barHolder, { top: boardLayout().bandCenter - 52 }]}>
                    {this.renderBar()}
                </View>
                {this.renderCoin()}
                {this.renderResult()}
                {this.renderLog()}
            </React.Fragment>
        )
    }
}

// coin depends on the window, so it is worked out each time it is drawn.
const styles = {
    get coin() { return { position: "absolute", left: 40, right: 40, top: Dimensions.get("window").height * 0.3, zIndex: 40, alignItems: "center", backgroundColor: "rgba(0,0,0,0.8)", borderRadius: 16, paddingVertical: 20 } },
    ...StyleSheet.create({
    barHolder: { position: "absolute", left: 92, right: 88, zIndex: 15, alignItems: "center" },
    bar: { width: "100%", backgroundColor: "rgba(255,255,255,0.92)", borderRadius: 10, borderWidth: 1, borderColor: colors.text, paddingHorizontal: 8, paddingVertical: 6 },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    turn: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
    match: { fontSize: 11, fontWeight: "700", color: colors.accent, marginBottom: 2 },
    menu: { paddingHorizontal: 4 },
    menuText: { fontSize: 13, fontWeight: "800", letterSpacing: 1 },
    phases: { flexDirection: "row", justifyContent: "space-between", marginTop: 5 },
    chip: { flex: 1, marginHorizontal: 1, paddingVertical: 3, borderRadius: 4, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
    chipMine: { backgroundColor: colors.accent, borderColor: colors.accent },
    chipTheirs: { backgroundColor: colors.textMuted, borderColor: colors.textMuted },
    chipSkipped: { opacity: 0.3 },
    chipText: { fontSize: 10, fontWeight: "700", color: colors.textMuted },
    chipTextCurrent: { color: colors.white },
    next: { marginTop: 6, backgroundColor: colors.accent, borderRadius: 8, paddingVertical: 6, alignItems: "center" },
    nextText: { color: colors.white, fontSize: 13, fontWeight: "700" },
    question: { backgroundColor: colors.text },
    waiting: { marginTop: 6, textAlign: "center", fontSize: 13, color: colors.textMuted, fontWeight: "700", paddingVertical: 6 },
    latest: { marginTop: 4, fontSize: 10, color: colors.text },
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    logBox: { width: "88%", maxHeight: "70%", backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    logTitle: { fontSize: 20, fontWeight: "800", marginBottom: 10 },
    logLine: { fontSize: 14, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    button: { marginTop: 12, backgroundColor: colors.accent, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center" },
    buttonPlain: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.accent },
    buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
    coinFace: { width: 90, height: 90, borderRadius: 45, backgroundColor: "#D4AF37", borderWidth: 4, borderColor: "#8C6D1F", justifyContent: "center", alignItems: "center" },
    coinFaceText: { fontSize: 44, fontWeight: "900", color: "#5B4410" },
    coinTitle: { marginTop: 10, fontSize: 24, fontWeight: "800", color: colors.white, textShadowColor: colors.text, textShadowRadius: 6 },
    coinText: { fontSize: 20, fontWeight: "700", color: colors.white, textShadowColor: colors.text, textShadowRadius: 6 },
    coinNote: { marginTop: 4, fontSize: 13, color: colors.white, textShadowColor: colors.text, textShadowRadius: 6, textAlign: "center", paddingHorizontal: 30 },
    // Above everything on the board (the LP badges are at 50, the picking banners at 70).
    resultDim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 90, elevation: 90, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    resultBox: { width: "80%", backgroundColor: colors.white, borderRadius: radius.card, padding: 20, alignItems: "stretch" },
    resultTitle: { fontSize: 34, fontWeight: "900", textAlign: "center" },
    resultReason: { marginTop: 8, fontSize: 16, textAlign: "center" },
    score: { marginTop: 14, paddingVertical: 10, borderRadius: radius.control, backgroundColor: colors.surfaceAlt, alignItems: "center" },
    scoreNumbers: { fontSize: 30, fontWeight: "900", color: colors.text },
    scoreNote: { fontSize: 13, color: colors.textMuted },
    choose: { marginTop: 12, fontSize: 15, fontWeight: "700", textAlign: "center" },
    resultTurns: { marginTop: 4, fontSize: 13, color: colors.textMuted, textAlign: "center" },
    })
}
