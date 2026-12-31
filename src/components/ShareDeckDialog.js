import React, { Component } from "react"
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native"
import Alert from "./duelAlert"
import Modal from "./AppModal"
import { colors, type } from '../ui/theme';
import { DuelWindow } from '../ui/terminal';
import AppButton from '../ui/AppButton';
import { listPlayers, sendDeck } from '../../backend/client';
import { PlayerName } from "./NameText"
import { shown } from "../utils/playerNames"

// Send a copy of a deck to a friend. They get a push notification and find it at the top of
// Your Decks, to add or turn down. username: you; deck: the deck's name.
export default class ShareDeckDialog extends Component {
    state = { friends: null, error: null, sending: null, sent: [] }
    async componentDidMount() {
        try {
            const players = await listPlayers()
            this.setState({ friends: players.filter(p => p.friend) })
        } catch (error) {
            this.setState({ error: error.message })
        }
    }
    send = async (to) => {
        this.setState({ sending: to })
        try {
            await sendDeck(this.props.username, this.props.deck, to)
            this.setState(s => ({ sending: null, sent: [...s.sent, to] }))
        } catch (error) {
            this.setState({ sending: null })
            Alert.alert(`Couldn't send the deck to ${to}`, error.message)
        }
    }
    render() {
        const { deck, onClose } = this.props
        const { friends, error, sending, sent } = this.state
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>Share Deck</Text>
                        <Text style={styles.subtitle} numberOfLines={2}>Send a copy of {deck} to a friend. Changes you make later stay yours.</Text>
                        {!friends && !error && <ActivityIndicator color={colors.accent} style={{ marginVertical: 30 }} />}
                        {error && <Text style={styles.note}>Couldn't load your friends: {error}</Text>}
                        {friends && !friends.length && <Text style={styles.note}>You have no friends to send it to yet. Add some from Friends on the home screen.</Text>}
                        <ScrollView style={{ maxHeight: 380 }}>
                            {(friends || []).map(f => (
                                <View key={f.username} style={styles.row}>
                                    <Text style={styles.name} numberOfLines={1}><PlayerName username={f.username} /></Text>
                                    {sent.includes(f.username)
                                        ? <Text style={styles.sent}>Sent ✓</Text>
                                        : <AppButton size="small" icon="send" title="Send" loading={sending === f.username} disabled={!!sending}
                                            onPress={() => this.send(f.username)} accessibilityLabel={`Send ${deck} to ${shown(f.username)}`} />}
                                </View>
                            ))}
                        </ScrollView>
                        <AppButton variant="text" title="Done" onPress={onClose} style={{ marginTop: 8 }} />
                    </DuelWindow>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 420, padding: 16 },
    title: { ...StyleSheet.flatten(type.heading), textAlign: "left" },
    subtitle: { fontSize: 14, color: colors.textMuted, marginTop: 2, marginBottom: 10 },
    note: { fontSize: 14, color: colors.textMuted, marginVertical: 16 },
    row: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
    name: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    sent: { fontSize: 14, fontWeight: "700", color: colors.success, paddingHorizontal: 8 },
})
