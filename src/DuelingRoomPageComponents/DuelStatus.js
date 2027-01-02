import React, { Component } from "react"
import { View, ScrollView, Dimensions, Animated, TouchableOpacity, StyleSheet } from "react-native"
import { DuelText as Text } from "../components/NameText"
import { duelText } from "../utils/playerNames"
import Modal from "../components/AppModal"
import Alert, { showMenu } from "../components/duelAlert"
import { colors, radius } from '../ui/duelTheme';
import { boardLayout } from '../utils/screenSize';
import { DuelButton, DuelWindow, TerminalButton, TerminalPanel, palette, terminalText } from '../ui/terminal';
import { DuelEarnings } from '../components/Badge';
import { phaseAfter } from '../../server/shared/turn-locks';

// Whose turn and phase it is, the coin toss, the duel log and the result, drawn over the
// middle of the duel screen. The duel itself is kept by the server in room.duel.

export const PHASES = ["draw", "standby", "main1", "battle", "main2", "end"]
const SHORT = { draw: "DP", standby: "SP", main1: "M1", battle: "BP", main2: "M2", end: "EP" }
const LONG = { draw: "Draw Phase", standby: "Standby Phase", main1: "Main Phase 1", battle: "Battle Phase", main2: "Main Phase 2", end: "End Phase" }

// Short enough for the phase button, which reads "NEXT PHASE / BATTLE ›": what it goes to, not where you are.
const BUTTON = { standby: "Standby", main1: "Main 1", battle: "Battle", main2: "Main 2", end: "End Phase" }

// The player going first has no Battle Phase on turn 1 (and so no Main Phase 2).
export const skipsBattle = (duel) => duel && duel.turn === 1
export function nextPhaseOf(duel) {
    return phaseAfter(duel) // null: the turn passes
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
        const windows = asking ? "Responses: Always Ask" : "Responses: When I Can"
        // A draw offer waiting (the server's drawOffer.js): yours to take back, or theirs to answer.
        const offer = this.props.duel && this.props.duel.drawOffer
        const draw = offer ? (offer.by === this.props.me ? "Take Back Draw Offer" : "Answer Draw Offer") : "Offer a Draw"
        const nudge = `Nudge ${this.props.rival || "Opponent"}`
        // Only while the duel is waiting on something (server/shared/unstick.js).
        const stuck = "Duel Stuck?"
        const options = [...(this.props.onNudge ? [nudge] : []), ...(!finished && this.props.onUnstick && this.props.stuck && this.props.stuck() ? [stuck] : []), "Replay Last Turn", "Duel Log", ...(this.props.onAlwaysAsk ? [windows] : []), ...(finished ? [] : [...(this.props.onDraw ? [draw] : []), "Surrender"]), "Cancel"]
        showMenu({ title: "Duel Menu", options, cancelButtonIndex: options.length - 1, destructiveButtonIndex: finished ? undefined : options.indexOf("Surrender") }, (index) => {
            if (options[index] === "Replay Last Turn") this.props.onReplay && this.props.onReplay()
            if (options[index] === nudge) this.props.onNudge()
            if (options[index] === stuck) this.props.onUnstick()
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
            if (options[index] === draw) {
                if (offer) return this.props.onDraw(offer.by === this.props.me ? "withdraw" : "answer")
                Alert.alert("Offer a draw?", `If ${this.props.rival || "your opponent"} accepts, ${this.props.match ? "this duel of the Match" : "the duel"} ends with no winner. You both keep playing until then.`, [
                    { text: "Cancel", style: "cancel" },
                    { text: "Offer a Draw", onPress: () => this.props.onDraw("offer") },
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
        const waiting = !!(this.props.onShowQuestion || this.props.onShowResponse)
        return (
            <TerminalPanel tone={waiting ? "amber" : "cyan"} active={finished || myTurn || waiting} sweepKey={`${duel.startedAt} ${duel.turn} ${duel.phase}`} style={styles.bar} contentStyle={styles.barContent}>
                {score ? <Text style={[terminalText.telemetry, styles.match]} numberOfLines={1}>{`DUEL ${this.props.match.number} · YOU ${score.mine}–${score.theirs} ${this.props.rival || "THEM"}`}</Text> : null}
                <View style={styles.row}>
                    <Text style={[terminalText.telemetry, styles.turn]} numberOfLines={1} accessibilityLabel={finished ? "Duel over" : `Turn ${duel.turn}, ${myTurn ? "your turn" : `${duel.turnPlayer}'s turn`}`}>
                        {finished ? "DUEL OVER" : `TURN ${String(duel.turn).padStart(2, "0")} · `}
                        {finished ? null : <Text style={myTurn && styles.mine}>{myTurn ? "YOUR TURN" : duel.turnPlayer}</Text>}
                    </Text>
                    <TouchableOpacity onPress={this.openMenu} hitSlop={{ top: 14, bottom: 10, left: 14, right: 14 }} style={styles.menu} accessibilityRole="button" accessibilityLabel="Duel menu">
                        <Text style={styles.menuText}>•••</Text>
                    </TouchableOpacity>
                </View>
                <View style={styles.phases} accessible accessibilityLabel={finished ? "Duel over" : LONG[duel.phase]}>
                    {PHASES.map((phase, i) => {
                        const current = phase === duel.phase && !finished
                        const done = finished || i < PHASES.indexOf(duel.phase)
                        const skipped = skipsBattle(duel) && (phase === "battle" || phase === "main2")
                        const color = current ? (myTurn ? palette.cyan : palette.text) : null
                        return (
                            <View key={phase} style={[styles.segment, skipped && styles.skipped]}>
                                <Text style={[terminalText.telemetry, color && { color }]}>{SHORT[phase]}</Text>
                                <View style={[styles.line, { backgroundColor: skipped ? "transparent" : color || (done ? palette.electric : palette.telemetry) }]} />
                            </View>
                        )
                    })}
                </View>
                {finished && (() => {
                    const r = this.rematchState()
                    return <TerminalButton disabled={r.waiting || this.state.rematchSending} onPress={r.choosing ? () => this.setState({ resultDismissed: false }) : () => this.askRematch()}
                        title={r.waiting ? r.label : r.choosing ? "Who goes first?" : r.label} accessibilityHint={r.invited && !r.going ? `${this.props.rival} wants a ${r.what}` : undefined} />
                })()}
                {!finished && (myTurn ?
                    <TerminalButton disabled={!!busy} feedback="rigid" onPress={this.props.onNextPhase} caption={next ? "NEXT PHASE" : undefined} title={next ? `${BUTTON[next]} ›` : "End Turn"} accessibilityLabel={next ? `Next phase: ${LONG[next]}` : "End Turn"} /> :
                    <Text style={[terminalText.phase, styles.waiting]} numberOfLines={1} adjustsFontSizeToFit>{LONG[duel.phase]}</Text>)}
                {this.props.onShowResponse && !this.props.onShowQuestion ? <TerminalButton tone="amber" onPress={this.props.onShowResponse} title="Respond" accessibilityHint="Shows the response window" /> : null}
                {this.props.onShowQuestion ? <TerminalButton tone="amber" onPress={this.props.onShowQuestion} title="Answer" accessibilityHint="Shows the waiting question" /> : null}
                {this.props.onShowDraw && !waiting ? <TerminalButton tone="amber" onPress={this.props.onShowDraw} title="Draw Offer" accessibilityHint="Shows your opponent's draw offer" /> : null}
                <TouchableOpacity onPress={() => this.setState({ logVisible: true })} accessibilityRole="button" accessibilityHint="Opens the duel log">
                    <Text style={styles.latest} numberOfLines={2}>{latest}</Text>
                </TouchableOpacity>
            </TerminalPanel>
        )
    }

    renderLog() {
        const log = (this.props.duel && Array.isArray(this.props.duel.log)) ? this.props.duel.log : []
        return (
            <Modal visible={this.state.logVisible} transparent animationType="fade" onRequestClose={() => this.setState({ logVisible: false })}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.logBox}>
                        <Text style={styles.logTitle}>Duel Log</Text>
                        <ScrollView style={{ flexGrow: 0 }} ref={v => { this.logScroll = v }} onContentSizeChange={() => this.logScroll && this.logScroll.scrollToEnd({ animated: false })}>
                            {log.map((entry, i) => <Text key={i} style={styles.logLine}>{entry.text}</Text>)}
                        </ScrollView>
                        <DuelButton variant="primary" title="Close" onPress={() => this.setState({ logVisible: false })} style={styles.button} />
                    </DuelWindow>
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
                <DuelWindow style={styles.resultBox}>
                    <Text style={[styles.resultTitle, { color: !winner ? colors.text : winner === me ? colors.success : colors.danger }]}>{title}</Text>
                    <Text style={styles.resultReason}>{reason}.</Text>
                    <Text style={styles.resultTurns}>The duel lasted {duel.turn} {duel.turn === 1 ? "turn" : "turns"}.</Text>
                    <DuelEarnings me={me} startedAt={duel.startedAt} />
                    {score ? <View style={styles.score} accessible accessibilityLabel={`Match score: you ${score.mine}, ${duelText(rival) || "your opponent"} ${score.theirs}`}>
                        <Text style={styles.scoreNumbers}>{score.mine} – {score.theirs}</Text>
                        <Text style={styles.scoreNote} numberOfLines={1}>{`You – ${rival || "Opponent"} · Best of 3`}</Text>
                    </View> : null}
                    {rival ? <Text style={styles.resultTurns}>{asked}</Text> : null}
                    {rematch.going && !busy && this.props.onSideDeck ? <DuelButton variant="secondary" title="Side Deck" onPress={this.props.onSideDeck} accessibilityHint="Swap cards for the next duel" style={styles.button} /> : null}
                    {rematch.choosing ? <View>
                        <Text style={styles.choose}>You choose who goes first in Duel {match.number + 1}.</Text>
                        <View style={{ flexDirection: "row" }}>
                            {[["Go First", me], ["Go Second", rival]].map(([label, first], i) => (
                                <DuelButton variant="primary" title={label} key={label} disabled={busy} onPress={() => this.askRematch(first)} accessibilityLabel={label} style={[styles.button, { flex: 1, marginLeft: i ? 10 : 0 }]} />
                            ))}
                        </View>
                    </View> :
                    <DuelButton variant="primary" title={rematch.label} disabled={busy} onPress={() => this.askRematch()} style={styles.button} />}
                    <DuelButton variant="secondary" title={rematch.going ? "Leave Match" : "Leave Duel"} onPress={this.props.onLeave} style={styles.button} />
                    <DuelButton variant="secondary" title="View the Board" onPress={() => this.setState({ resultDismissed: true })} style={styles.button} />
                </DuelWindow>
            </View>
        )
    }

    render() {
        const { duel } = this.props
        if (!duel) return null
        return (
            <React.Fragment>
                <View pointerEvents="box-none" style={[styles.barHolder, { top: boardLayout().barTop }]}>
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
    get coin() { return { position: "absolute", left: 40, right: 40, top: Dimensions.get("window").height * 0.3, zIndex: 55, alignItems: "center", backgroundColor: "rgba(4, 8, 20, 0.92)", borderWidth: 1, borderColor: colors.accent, borderRadius: 4, paddingVertical: 20 } },
    ...StyleSheet.create({
    barHolder: { position: "absolute", left: 98, right: 98, zIndex: 15 },
    bar: { width: "100%" },
    barContent: { paddingHorizontal: 8, paddingTop: 7, paddingBottom: 6 },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingLeft: 10 },
    turn: { flexShrink: 1 },
    mine: { color: palette.cyan },
    match: { marginBottom: 3, paddingLeft: 10 },
    menu: { paddingHorizontal: 4 },
    menuText: { fontSize: 11, lineHeight: 13, fontWeight: "800", letterSpacing: 1, color: palette.text },
    phases: { flexDirection: "row", gap: 3, marginTop: 5, marginBottom: 3 },
    segment: { flex: 1, alignItems: "center", gap: 3 },
    skipped: { opacity: 0.35 },
    line: { alignSelf: "stretch", height: 2 },
    waiting: { marginVertical: 19, textAlign: "center" },
    latest: { marginTop: 1, fontSize: 10, lineHeight: 12, color: palette.label, textAlign: "center" },
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    logBox: { width: "88%", maxHeight: "70%", padding: 16 },
    logTitle: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", marginBottom: 10, color: colors.text },
    logLine: { fontSize: 14, paddingVertical: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, color: colors.text },
    button: { marginTop: 12 },
    coinFace: { width: 90, height: 90, borderRadius: 45, backgroundColor: "#D4AF37", borderWidth: 4, borderColor: "#8C6D1F", justifyContent: "center", alignItems: "center" },
    coinFaceText: { fontSize: 44, fontWeight: "900", color: "#5B4410" },
    coinTitle: { marginTop: 10, fontSize: 24, fontWeight: "800", color: colors.text },
    coinText: { fontSize: 20, fontWeight: "700", color: colors.text },
    coinNote: { marginTop: 4, fontSize: 13, color: colors.text, textAlign: "center", paddingHorizontal: 30 },
    // Above everything on the board (the LP badges are at 50, the picking banners at 70).
    resultDim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 90, elevation: 90, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    resultBox: { width: "80%", padding: 20, alignItems: "stretch" },
    resultTitle: { fontSize: 34, fontWeight: "900", textAlign: "center", color: colors.text },
    resultReason: { marginTop: 8, fontSize: 16, textAlign: "center", color: colors.text },
    score: { marginTop: 14, paddingVertical: 10, borderRadius: radius.control, backgroundColor: colors.surfaceAlt, alignItems: "center" },
    scoreNumbers: { fontSize: 30, fontWeight: "900", color: colors.text },
    scoreNote: { fontSize: 13, color: colors.textMuted },
    choose: { marginTop: 12, fontSize: 15, fontWeight: "700", textAlign: "center", color: colors.text },
    resultTurns: { marginTop: 4, fontSize: 13, color: colors.textMuted, textAlign: "center" },
    })
}
