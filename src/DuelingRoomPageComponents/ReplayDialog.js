import React, { Component } from "react"
import { View, StyleSheet, Image, ActivityIndicator, Dimensions } from "react-native"
import { DuelText as Text } from "../components/NameText"
import Modal from "../components/AppModal"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';
import { duelReplay } from '../../backend/client';
import MiniBoard from './MiniBoard';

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
                    <DuelWindow style={[styles.box, { width }]}>
                        <Text style={styles.title}>{replay ? `${replay.player}'s turn ${replay.turn}` : "Replay last turn"}</Text>
                        {loading ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 40 }} /> : null}
                        {error ? <Text style={styles.message}>Couldn't load the replay: {error}</Text> : null}
                        {!loading && !error && !replay ? <Text style={styles.message}>{opponent} hasn't taken a turn yet in this duel.</Text> : null}
                        {frame ? (
                            <>
                                <Text style={styles.step}>
                                    {frame.start ? "Before their turn" : `Move ${index + offset} of ${last + offset}`} · {PHASE[frame.phase] || ""}
                                </Text>
                                <MiniBoard board={frame.boards[theirBoard]} name={opponent} top size={size} />
                                <View style={styles.lines}>
                                    {(frame.start ? ["The board as their turn began."] : frame.lines).map((line, i) => (
                                        <Text key={i} style={[styles.line, i === 0 && !frame.start && styles.lineFirst]}>{line}</Text>
                                    ))}
                                </View>
                                <MiniBoard board={frame.boards[myBoard]} name={me} size={size} />
                                <View style={styles.controls}>
                                    <DuelButton variant="secondary" size="small" title="Back" disabled={index === 0} onPress={() => this.go(index - 1)} style={{ flex: 1 }} />
                                    <DuelButton size="small" icon={playing ? "pause" : "play"} title={playing ? "Pause" : index >= last ? "Replay" : "Play"} onPress={this.togglePlay} style={{ flex: 1.2 }} />
                                    <DuelButton variant="secondary" size="small" title="Next" disabled={index >= last} onPress={() => this.go(index + 1)} style={{ flex: 1 }} />
                                </View>
                            </>
                        ) : null}
                        <DuelButton variant="text" title="Close" onPress={onClose} style={{ marginTop: 6 }} />
                    </DuelWindow>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { padding: 16 },
    title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
    step: { fontSize: 13, color: colors.textMuted, marginTop: 2, marginBottom: 8 },
    message: { fontSize: 15, color: colors.text, marginVertical: 20 },
    lines: { minHeight: 58, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4 },
    line: { fontSize: 13, color: colors.textMuted, textAlign: "center" },
    lineFirst: { fontSize: 15, fontWeight: "700", color: colors.text },
    controls: { flexDirection: "row", gap: 8, marginTop: 12 },
})
