import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Dimensions } from "react-native"
import { colors, radius } from '../ui/theme';
import AppButton from '../ui/AppButton';
import { duelReplay } from '../../backend/client';

const CARD_BACK = require("../../assets/default_card.png")
const PHASE = { draw: "Draw Phase", standby: "Standby Phase", main1: "Main Phase 1", battle: "Battle Phase", main2: "Main Phase 2", end: "End Phase" }
const STEP_MS = 1600

// "Replay Last Turn": the other player's latest turn, one log entry at a time, on a small copy
// of the board. The frames come from the server (server/src/replay.js), which turns their
// face-down cards over.
//   host, me, opponent: usernames; myBoard: "hostBoard" or "guestBoard"; onClose()
export default class ReplayDialog extends Component {
    state = { loading: true, error: null, replay: null, index: 0, playing: false }

    async componentDidMount() {
        try {
            const { replay } = await duelReplay(this.props.host, this.props.me)
            this.setState({ loading: false, replay, index: 0, playing: !!replay && replay.frames.length > 1 }, this.schedule)
        } catch (error) {
            this.setState({ loading: false, error: error.message })
        }
    }
    componentWillUnmount() { clearTimeout(this.timer) }

    schedule = () => {
        clearTimeout(this.timer)
        const { playing, replay, index } = this.state
        if (!playing || !replay) return
        if (index >= replay.frames.length - 1) return this.setState({ playing: false })
        this.timer = setTimeout(() => this.setState(s => ({ index: s.index + 1 }), this.schedule), STEP_MS)
    }
    go = (index) => {
        clearTimeout(this.timer)
        this.setState({ index, playing: false })
    }
    togglePlay = () => {
        const { replay, index, playing } = this.state
        if (playing) return this.go(index)
        const from = index >= replay.frames.length - 1 ? 0 : index
        this.setState({ index: from, playing: true }, this.schedule)
    }

    renderCard(card, key, size) {
        const style = [{ width: size.w, height: size.h }, styles.zone]
        if (!card) return <View key={key} style={style} />
        const rotate = card.defensePosition ? [{ transform: [{ rotate: "90deg" }] }] : []
        const source = card.set || !card.image ? CARD_BACK : { uri: card.image }
        return (
            <View key={key} style={style}>
                <Image source={source} style={[{ width: size.w - 4, height: size.h - 4 }, ...rotate]} resizeMode="contain" accessibilityLabel={card.set ? "A face-down card" : card.name} />
                {card.materials ? <Text style={styles.badge}>{card.materials}</Text> : null}
            </View>
        )
    }
    renderPile(label, pile, size) {
        return (
            <View style={{ alignItems: "center" }}>
                {this.renderCard(pile && pile.top, label, size)}
                <Text style={styles.count}>{label} {pile ? pile.count : 0}</Text>
            </View>
        )
    }
    // One player's half of the board. Flipped for the other player, like the duel screen.
    renderSide(board, name, top, size) {
        if (!board) return null
        const zones = (row) => <View style={styles.row}>{row.slice(1, 6).map((c, i) => this.renderCard(c, i, size))}</View>
        const monsters = zones(board.m1)
        const spells = zones(board.st)
        const info = (
            <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{name}</Text>
                <Text style={styles.lp}>{board.lifePoints ?? "–"} LP</Text>
                <Text style={styles.count}>Hand {board.hand} · Deck {board.deck ?? "–"}</Text>
            </View>
        )
        const piles = (
            <View style={styles.piles}>
                {this.renderPile("GY", board.graveyard, size)}
                {this.renderPile("Banished", board.banishedZone, size)}
            </View>
        )
        return (
            <View style={[styles.side, top && styles.sideTop]}>
                {top ? info : null}
                <View style={styles.sideRow}>
                    <View>{top ? <>{spells}{monsters}</> : <>{monsters}{spells}</>}</View>
                    {piles}
                </View>
                {top ? null : info}
            </View>
        )
    }

    render() {
        const { onClose, me, opponent, myBoard } = this.props
        const { loading, error, replay, index, playing } = this.state
        const width = Math.min(Dimensions.get("window").width * 0.92, 420)
        const size = { w: Math.floor((width - 32 - 70) / 5.3), h: Math.floor(((width - 32 - 70) / 5.3) * 1.45) }
        const theirBoard = myBoard === "hostBoard" ? "guestBoard" : "hostBoard"
        const frame = replay && replay.frames[index]
        const last = replay ? replay.frames.length - 1 : 0
        // Turn 1 has no board from before it, so its first frame is already a move.
        const offset = replay && replay.frames[0] && !replay.frames[0].start ? 1 : 0
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <View style={[styles.box, { width }]}>
                        <Text style={styles.title}>{replay ? `${replay.player}'s turn ${replay.turn}` : "Replay last turn"}</Text>
                        {loading ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 40 }} /> : null}
                        {error ? <Text style={styles.message}>Couldn't load the replay: {error}</Text> : null}
                        {!loading && !error && !replay ? <Text style={styles.message}>{opponent} hasn't taken a turn yet in this duel.</Text> : null}
                        {frame ? (
                            <>
                                <Text style={styles.step}>
                                    {frame.start ? "Before their turn" : `Move ${index + offset} of ${last + offset}`} · {PHASE[frame.phase] || ""}
                                </Text>
                                {this.renderSide(frame.boards[theirBoard], opponent, true, size)}
                                <View style={styles.lines}>
                                    {(frame.start ? ["The board as their turn began."] : frame.lines).map((line, i) => (
                                        <Text key={i} style={[styles.line, i === 0 && !frame.start && styles.lineFirst]}>{line}</Text>
                                    ))}
                                </View>
                                {this.renderSide(frame.boards[myBoard], me, false, size)}
                                <View style={styles.controls}>
                                    <AppButton variant="secondary" size="small" title="Back" disabled={index === 0} onPress={() => this.go(index - 1)} style={{ flex: 1 }} />
                                    <AppButton size="small" icon={playing ? "pause" : "play"} title={playing ? "Pause" : index >= last ? "Replay" : "Play"} onPress={this.togglePlay} style={{ flex: 1.2 }} />
                                    <AppButton variant="secondary" size="small" title="Next" disabled={index >= last} onPress={() => this.go(index + 1)} style={{ flex: 1 }} />
                                </View>
                            </>
                        ) : null}
                        <AppButton variant="text" title="Close" onPress={onClose} style={{ marginTop: 6 }} />
                    </View>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    title: { fontSize: 20, fontWeight: "800", color: colors.text },
    step: { fontSize: 13, color: colors.textMuted, marginTop: 2, marginBottom: 8 },
    message: { fontSize: 15, color: colors.text, marginVertical: 20 },
    side: { backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 6 },
    sideTop: {},
    sideRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    row: { flexDirection: "row" },
    zone: { borderWidth: 1, borderColor: colors.border, borderRadius: 4, margin: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
    piles: { marginLeft: 4, gap: 2 },
    badge: { position: "absolute", bottom: 1, right: 1, fontSize: 10, fontWeight: "800", color: colors.white, backgroundColor: colors.accent, borderRadius: 6, paddingHorizontal: 3, overflow: "hidden" },
    info: { flexDirection: "row", alignItems: "baseline", gap: 8, paddingHorizontal: 2, paddingVertical: 2 },
    name: { fontSize: 14, fontWeight: "700", color: colors.text, flexShrink: 1 },
    lp: { fontSize: 14, fontWeight: "800", color: colors.accent },
    count: { fontSize: 11, color: colors.textMuted },
    lines: { minHeight: 58, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4 },
    line: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
    lineFirst: { fontSize: 15, fontWeight: "700", color: colors.text },
    controls: { flexDirection: "row", gap: 8, marginTop: 12 },
})
