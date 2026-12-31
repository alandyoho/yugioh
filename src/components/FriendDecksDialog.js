import React, { Component } from "react"
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from "react-native"
import Alert from "./duelAlert"
import Modal from "./AppModal"
import { colors, type } from '../ui/theme';
import { DuelWindow } from '../ui/terminal';
import AppButton from '../ui/AppButton';
import { friendDecks, copyFriendDeck } from '../../backend/client';
import { PlayerName } from "./NameText"

// A friend's decks, to copy into your own. username: you; friend: their username.
export default class FriendDecksDialog extends Component {
    state = { decks: null, error: null, copying: null, copied: {} }
    async componentDidMount() {
        try {
            this.setState({ decks: await friendDecks(this.props.username, this.props.friend) })
        } catch (error) {
            this.setState({ error: error.message })
        }
    }
    copy = async (deck) => {
        this.setState({ copying: deck })
        try {
            const name = await copyFriendDeck(this.props.username, this.props.friend, deck)
            this.setState(s => ({ copying: null, copied: { ...s.copied, [deck]: name } }))
            if (this.props.onCopied) this.props.onCopied(name)
        } catch (error) {
            this.setState({ copying: null })
            Alert.alert("Couldn't copy the deck", error.message)
        }
    }
    render() {
        const { friend, onClose } = this.props
        const { decks, error, copying, copied } = this.state
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}><PlayerName username={friend} />'s Decks</Text>
                        <Text style={styles.subtitle}>Copy one into Your Decks. Your copy is yours to change.</Text>
                        {!decks && !error && <ActivityIndicator color={colors.accent} style={{ marginVertical: 30 }} />}
                        {error && <Text style={styles.note}>Couldn't load their decks: {error}</Text>}
                        {decks && !decks.length && <Text style={styles.note}><PlayerName username={friend} /> has no decks yet.</Text>}
                        <ScrollView style={{ maxHeight: 400 }}>
                            {(decks || []).map(d => (
                                <View key={d.name} style={styles.row}>
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.name} numberOfLines={1}>{d.name}</Text>
                                        <Text style={styles.size}>{d.main} cards{d.extra ? ` + ${d.extra} Extra` : ""}</Text>
                                    </View>
                                    {copied[d.name]
                                        ? <Text style={styles.done} numberOfLines={1}>Added ✓</Text>
                                        : <AppButton size="small" variant="secondary" icon="copy" title="Copy" loading={copying === d.name} disabled={!!copying}
                                            onPress={() => this.copy(d.name)} accessibilityLabel={`Copy ${d.name}`} />}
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
    name: { fontSize: 16, fontWeight: "600", color: colors.text },
    size: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
    done: { fontSize: 14, fontWeight: "700", color: colors.success, paddingHorizontal: 8 },
})
