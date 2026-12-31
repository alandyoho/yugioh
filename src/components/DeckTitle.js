import React, { Component } from "react"
import { View, Text, TextInput, StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform } from "react-native"
import Modal from "./AppModal"
import Icon from '@expo/vector-icons/Feather'
import { colors, radius, type } from '../ui/theme';
import { DuelWindow } from '../ui/terminal';
import AppButton from '../ui/AppButton';
import { renameDeck } from '../../backend/client';

// The deck's name at the top of the deck pages. Tapping it (or the pencil) renames the deck.
// username: you; deck: its name; onRenamed(name): the name it has now.
export default class DeckTitle extends Component {
    state = { open: false, name: "", saving: false, error: null }
    open = () => this.setState({ open: true, name: this.props.deck, error: null })
    close = () => { if (!this.saving) this.setState({ open: false }) }
    save = async () => {
        const name = this.state.name.trim()
        if (this.saving || !name) return
        if (name === this.props.deck) return this.close()
        this.saving = true // set at once, so a fast second tap is ignored
        this.setState({ saving: true, error: null })
        try {
            const saved = await renameDeck(this.props.username, this.props.deck, name)
            this.setState({ open: false })
            this.props.onRenamed(saved)
        } catch (error) {
            this.setState({ error: error.message || "Check your connection and try again." })
        } finally {
            this.saving = false
            this.setState({ saving: false })
        }
    }
    render() {
        const { open, name, saving, error } = this.state
        return (
            <View style={{ flex: 1 }}>
                <TouchableOpacity onPress={this.open} style={styles.title} accessibilityRole="button" accessibilityLabel={`Rename ${this.props.deck}`}>
                    <Text style={styles.name} numberOfLines={1}>{this.props.deck}</Text>
                    <Icon name="edit-2" size={16} color={colors.accent} style={{ marginLeft: 8 }} />
                </TouchableOpacity>
                {open && <Modal visible transparent animationType="fade" onRequestClose={this.close}>
                    <KeyboardAvoidingView style={styles.dim} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                        <DuelWindow style={styles.box}>
                            <Text style={styles.heading}>Rename Deck</Text>
                            <TextInput style={styles.input} value={name} onChangeText={name => this.setState({ name, error: null })} onSubmitEditing={this.save}
                                keyboardAppearance="dark" placeholder="Deck name" placeholderTextColor={colors.textFaint} accessibilityLabel="Deck name" maxLength={60} returnKeyType="done"
                                editable={!saving} autoFocus selectTextOnFocus />
                            {!!error && <Text style={styles.error}>{error}</Text>}
                            <View style={styles.buttons}>
                                <AppButton variant="text" title="Cancel" style={{ flex: 1 }} disabled={saving} onPress={this.close} />
                                <AppButton title="Save" style={{ flex: 1 }} loading={saving} disabled={!name.trim()} onPress={this.save} />
                            </View>
                        </DuelWindow>
                    </KeyboardAvoidingView>
                </Modal>}
            </View>
        )
    }
}

const styles = StyleSheet.create({
    title: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 20 },
    name: { flexShrink: 1, fontWeight: "800", fontSize: 25, color: colors.text, fontFamily: type.heading.fontFamily },
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "86%", maxWidth: 420, padding: 16 },
    heading: { ...StyleSheet.flatten(type.heading), textAlign: "left", marginBottom: 12 },
    input: { height: 48, borderRadius: radius.control, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, paddingHorizontal: 14, fontSize: 16, color: colors.text },
    error: { fontSize: 14, color: colors.danger, marginTop: 8 },
    buttons: { flexDirection: "row", gap: 10, marginTop: 14 },
})
