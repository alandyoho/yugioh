import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Image, ScrollView, Dimensions } from "react-native"
import { colors, radius } from '../ui/theme';

// A card your opponent activated that resolved at once, because you had nothing that could
// respond to it (room.duel.reveal, written by the server: server/shared/activation-responses.js).
// It shows the card, what it targeted and its text, until you tap OK. It doesn't wait for you:
// the card has already resolved.
const KIND = { spell: "Spell Card", trap: "Trap Card", monster: "monster effect" }
const imageOf = (card) => {
    const img = card && card.card_images && card.card_images[0]
    return (img && (img.image_url || img.image_url_small)) || (card && (card.image_url || card.image_url_small)) || null
}

export default class CardReveal extends Component {
    render() {
        const { reveal, card, onClose } = this.props
        if (!reveal) return null
        const picture = imageOf(card)
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onClose}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>{`${reveal.by} activated`}</Text>
                        <Text style={styles.name}>{`${reveal.name}${KIND[reveal.kind] ? ` (${KIND[reveal.kind]})` : ""}`}</Text>
                        {reveal.target ? <Text style={styles.target}>{reveal.target.charAt(0).toUpperCase() + reveal.target.slice(1)}.</Text> : null}
                        {picture ? <Image source={{ uri: picture }} style={styles.image} resizeMode="contain" /> : null}
                        {card && card.desc ? <ScrollView style={styles.descBox}><Text style={styles.desc}>{card.desc}</Text></ScrollView> : null}
                        <Text style={styles.note}>You had nothing that could respond, so it resolved.</Text>
                        <TouchableOpacity onPress={onClose} style={styles.button} accessibilityLabel="OK">
                            <Text style={styles.buttonText}>OK</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        )
    }
}

const styles = {
    get image() { return { width: "100%", height: Math.min(Dimensions.get("window").height * 0.34, 300), marginVertical: 8 } },
    get descBox() { return { maxHeight: Dimensions.get("window").height * 0.16 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        box: { width: "90%", maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
        title: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
        name: { fontSize: 20, fontWeight: "800", color: colors.text },
        target: { fontSize: 15, color: colors.text, marginTop: 2 },
        desc: { fontSize: 13, color: colors.text },
        note: { fontSize: 12, color: colors.textMuted, marginTop: 8 },
        button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center", backgroundColor: colors.accent },
        buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
    })
}
