import React, { Component } from "react"
import { View, StyleSheet, ActivityIndicator, Dimensions } from "react-native"
import { DuelText as Text } from "../components/NameText"
import { setDuelPlayers } from "../utils/playerNames"
import Modal from "../components/AppModal"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';
import { firestore } from '../../backend/client';
import { snapshotBoard } from '../../server/shared/board-snapshot';
import MiniBoard from './MiniBoard';

const PHASE = { draw: "Draw Phase", standby: "Standby Phase", main1: "Main Phase 1", battle: "Battle Phase", main2: "Main Phase 2", end: "End Phase" }
const LOG_LINES = 4

// Watching a friend's duel live, on a small copy of the board. The server sends the room to
// someone who isn't playing with the players' hands and face-down cards hidden
// (server/src/spectate.js), so this only shows what's on the table.
//   room: the room's id; host, opponent: the players' usernames; onClose()
export default class WatchDialog extends Component {
    state = { loading: true, room: null, gone: false }

    componentDidMount() {
        setDuelPlayers(this, [this.props.host, this.props.opponent])
        this.unsubscribe = firestore.collection("rooms").doc(this.props.room).onSnapshot(doc => {
            if (!doc.exists) return this.setState({ loading: false, gone: true })
            this.setState({ loading: false, room: doc.data(), gone: false })
        })
    }
    componentWillUnmount() {
        setDuelPlayers(this, null)
        if (this.unsubscribe) this.unsubscribe()
    }

    status(room) {
        const duel = room.duel
        if (!duel) return "Waiting for the duel to start."
        if (duel.result) return duel.result.winner ? `${duel.result.winner} won the duel.` : "The duel is over."
        return `Turn ${duel.turn || 1} · ${duel.turnPlayer || "?"}'s turn · ${PHASE[duel.phase] || ""}`
    }

    render() {
        const { onClose, host } = this.props
        const { loading, room, gone } = this.state
        const width = Math.min(Dimensions.get("window").width * 0.92, 420)
        const size = { w: Math.floor((width - 32 - 70) / 5.3), h: Math.floor(((width - 32 - 70) / 5.3) * 1.45) }
        const opponent = (room && room.opponent) || this.props.opponent
        const lines = room && room.duel && Array.isArray(room.duel.log) ? room.duel.log.slice(-LOG_LINES).map(l => l && l.text).filter(Boolean) : []
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <DuelWindow style={[styles.box, { width }]}>
                        <Text style={styles.title} numberOfLines={1}>{host} vs. {opponent}</Text>
                        {loading ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 40 }} /> : null}
                        {gone || (room && !room.opponent) ? <Text style={styles.message}>This duel has ended.</Text> : null}
                        {room && room.opponent ? (
                            <>
                                <Text style={styles.step}>{this.status(room)}</Text>
                                <MiniBoard board={snapshotBoard(room.guestBoard)} name={opponent} top size={size} />
                                <View style={styles.lines}>
                                    {lines.length ? lines.map((line, i) => (
                                        <Text key={i} style={[styles.line, i === lines.length - 1 && styles.lineLast]} numberOfLines={2}>{line}</Text>
                                    )) : <Text style={styles.line}>Nothing has happened yet.</Text>}
                                </View>
                                <MiniBoard board={snapshotBoard(room.hostBoard)} name={host} size={size} />
                                <Text style={styles.note}>You see what's on the table: hands and face-down cards stay hidden.</Text>
                            </>
                        ) : null}
                        <DuelButton variant="text" title="Stop Watching" onPress={onClose} style={{ marginTop: 6 }} />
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
    lines: { minHeight: 70, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4 },
    line: { fontSize: 12, color: colors.textMuted, textAlign: "center" },
    lineLast: { fontSize: 14, fontWeight: "700", color: colors.text },
    note: { fontSize: 11, color: colors.textMuted, textAlign: "center", marginTop: 8 },
})
