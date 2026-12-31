import React, { useEffect, useMemo, useState } from "react"
import { View, Text, FlatList, Image, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet, Dimensions } from "react-native"
import Modal from "./AppModal"
import { colors, type } from '../ui/theme';
import { DuelWindow } from '../ui/terminal';
import AppButton from '../ui/AppButton';
import { listTokens } from '../../backend/client';

const DEFAULT_PICTURE = require('../../assets/token_card.jpg')
const COLUMNS = 4

// Picks the Token picture a deck uses in duels: Tokens its cards make (Scapegoat's Sheep Tokens)
// and the Token card in its Extra Deck popup show it, for both players. The choices are the
// official Token cards the server has saved (YGOPRODeck's artworks and Yugipedia's character
// Tokens); the first is the app's own picture.
//   current  the deck's token key, or null
//   onPick   (key or null) => Promise, saves the choice
export default function TokenPickerDialog({ current, deckName, onPick, onClose }) {
    const [tokens, setTokens] = useState(null)
    const [error, setError] = useState(null)
    const [query, setQuery] = useState("")
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        let live = true
        listTokens().then(t => live && setTokens(t)).catch(e => live && setError(e.message || "Couldn't load the Tokens"))
        return () => { live = false }
    }, [])

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase()
        const all = [{ key: null, name: "Default Token" }, ...(tokens || [])]
        return q ? all.filter(t => t.name.toLowerCase().includes(q) || (t.set || "").toLowerCase().includes(q)) : all
    }, [tokens, query])

    const pick = async (key) => {
        if (saving) return
        setSaving(true)
        try {
            await onPick(key)
            onClose()
        } catch (e) {
            setError(e.message || "Couldn't save the Token")
            setSaving(false)
        }
    }

    const width = Math.min(Dimensions.get("window").width * 0.92, 440) - 32
    const tile = (width - (COLUMNS - 1) * 6) / COLUMNS

    const renderItem = ({ item }) => {
        const selected = (item.key || null) === (current || null)
        return (
            <TouchableOpacity onPress={() => pick(item.key)} style={[styles.tile, { width: tile }, selected && styles.selected]}
                accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{ selected }}>
                <Image source={item.key ? { uri: item.smallImage } : DEFAULT_PICTURE} style={{ width: tile - 8, height: (tile - 8) * 1.46 }} resizeMode="contain" />
                <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
            </TouchableOpacity>
        )
    }

    return (
        <Modal visible transparent animationType="fade" onRequestClose={onClose}>
            <View style={styles.dim}>
                <DuelWindow style={styles.box}>
                    <Text style={styles.title}>Deck Token</Text>
                    <Text style={styles.subtitle} numberOfLines={2}>The picture your Tokens show in duels with {deckName ? `"${deckName}"` : "this deck"}.</Text>
                    <TextInput value={query} onChangeText={setQuery} placeholder="Search Tokens (Sheep, Kaiba, Ojama…)" placeholderTextColor={colors.textFaint} keyboardAppearance="dark"
                        style={styles.search} autoCorrect={false} clearButtonMode="while-editing" />
                    {error ? <Text style={styles.error}>{error}</Text> : null}
                    {!tokens && !error ? <ActivityIndicator style={{ marginVertical: 30 }} color={colors.accent} /> : (
                        <FlatList data={shown} keyExtractor={t => t.key || "default"} renderItem={renderItem} numColumns={COLUMNS}
                            columnWrapperStyle={{ gap: 6 }} contentContainerStyle={{ gap: 6, paddingBottom: 8 }} style={{ maxHeight: Dimensions.get("window").height * 0.55 }}
                            ListEmptyComponent={<Text style={styles.note}>No Token matches "{query}".</Text>}
                            ListFooterComponent={tokens ? <Text style={styles.note}>{tokens.length} official Token{tokens.length === 1 ? "" : "s"}. Pictures from YGOPRODeck and Yugipedia.</Text> : null} />
                    )}
                    <AppButton title={saving ? "Saving…" : "Done"} onPress={onClose} style={{ marginTop: 10 }} />
                </DuelWindow>
            </View>
        </Modal>
    )
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "92%", maxWidth: 440, padding: 16 },
    title: { ...StyleSheet.flatten(type.heading), textAlign: "left" },
    subtitle: { fontSize: 14, color: colors.textMuted, marginBottom: 10 },
    search: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, borderRadius: 4, backgroundColor: colors.surfaceAlt, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15, color: colors.text, marginBottom: 10 },
    tile: { alignItems: "center", padding: 4, borderRadius: 4, borderWidth: 2, borderColor: "transparent", backgroundColor: colors.surfaceAlt },
    selected: { borderColor: colors.accent },
    name: { fontSize: 10, color: colors.text, textAlign: "center", marginTop: 3 },
    note: { fontSize: 12, color: colors.textMuted, marginTop: 8, textAlign: "center" },
    error: { fontSize: 13, color: colors.danger, marginBottom: 8 },
})
