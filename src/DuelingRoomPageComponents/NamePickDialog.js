import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, TextInput, FlatList, ActivityIndicator } from "react-native"
import { DuelText as Text } from "../components/NameText"
import Modal from "../components/AppModal"
import { colors, radius } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// Declaring a card name (server/src/special-effects.js declareName): pick it from a list instead of
// typing it.
//   names: [{ name, count }]   the names to choose from, A to Z (Archfiend's Oath: your Deck's)
//   search(text) -> [{ name }] instead of names: every card name, looked up as you type (Mind Crush)
//   onDone(name) / onCancel()
export default class NamePickDialog extends Component {
    state = { text: "", chosen: null, found: [], searching: false }
    timer = null
    serial = 0
    componentWillUnmount() { clearTimeout(this.timer) }
    typed = (text) => {
        this.setState({ text })
        if (!this.props.search) return
        clearTimeout(this.timer)
        if (text.trim().length < 2) return this.setState({ found: [], searching: false })
        this.setState({ searching: true })
        const serial = ++this.serial
        this.timer = setTimeout(async () => {
            let found = []
            try { found = await this.props.search(text.trim()) } catch (e) { found = [] }
            if (serial === this.serial) this.setState({ found, searching: false })
        }, 250)
    }
    rows() {
        const { names, search } = this.props
        if (search) return this.state.found
        const t = this.state.text.trim().toLowerCase()
        return t ? (names || []).filter(n => n.name.toLowerCase().includes(t)) : (names || [])
    }
    render() {
        const { title, question, search, onCancel, onDone } = this.props
        const { chosen, text, searching } = this.state
        const rows = this.rows()
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{title}</Text>
                        <Text style={styles.subtitle}>{question}</Text>
                        <TextInput value={text} onChangeText={this.typed} placeholder={search ? "Type part of a card name" : "Filter the list"}
                            placeholderTextColor={colors.textMuted} keyboardAppearance="dark" autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" style={styles.input}
                            accessibilityLabel={search ? "Search card names" : "Filter card names"} />
                        {searching ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
                        <FlatList style={styles.list} data={rows} keyExtractor={r => r.name} keyboardShouldPersistTaps="handled"
                            ListEmptyComponent={<Text style={styles.empty}>{search ? (text.trim().length < 2 ? "Type at least 2 letters." : searching ? "" : "No card has that name.") : "No names match."}</Text>}
                            renderItem={({ item }) => {
                                const on = chosen === item.name
                                return (
                                    <TouchableOpacity onPress={() => this.setState({ chosen: item.name })} style={[styles.row, on && styles.on]}
                                        accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Declare ${item.name}`}>
                                        <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
                                        {item.count ? <Text style={styles.count}>{`×${item.count}`}</Text> : null}
                                    </TouchableOpacity>
                                )
                            }} />
                        <View style={styles.buttons}>
                            <DuelButton variant="text" title="Cancel" onPress={onCancel} style={styles.small} />
                            <DuelButton variant="primary" title="Declare" onPress={() => chosen && onDone(chosen)} disabled={!chosen} style={styles.go} />
                        </View>
                    </DuelWindow>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "92%", maxWidth: 420, height: "75%", padding: 16 },
    title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
    subtitle: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 8, color: colors.text },
    input: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, paddingHorizontal: 12, minHeight: 44, fontSize: 16, color: colors.text },
    spinner: { marginTop: 8 },
    list: { flex: 1, marginTop: 8 },
    row: { flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 10, borderRadius: 8, borderWidth: 2, borderColor: "transparent" },
    on: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    name: { flex: 1, fontSize: 16, fontWeight: "600", color: colors.text },
    count: { fontSize: 15, fontWeight: "800", color: colors.text, marginLeft: 8 },
    empty: { fontSize: 15, color: colors.text, marginTop: 12, textAlign: "center" },
    buttons: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 12 },
    small: { paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: "center" },
    go: { marginLeft: 8 },
})
