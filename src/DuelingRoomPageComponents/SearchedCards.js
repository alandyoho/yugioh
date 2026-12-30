import React, { Component } from "react"
import { View, Text, TouchableOpacity, StyleSheet, Image, ScrollView, Dimensions } from "react-native"
import ScreenOverlay from "./ScreenOverlay"
import { colors, radius } from '../ui/theme';

// Cards your opponent added from their Deck to their hand with an effect that said which cards it
// could be ("1 Level 4 or lower Warrior monster"): they have to show you (room.duel.shown, written
// by server/src/duel.js). Stays until you tap OK, and doesn't hold up the duel.
const imageOf = (card) => {
    const img = card && card.card_images && card.card_images[0]
    return (img && (img.image_url || img.image_url_small)) || (card && (card.image_url || card.image_url_small)) || null
}

export default class SearchedCards extends Component {
    render() {
        const { searched, cardById, onClose } = this.props
        if (!searched || !searched.cards.length) return null
        const { by, cards } = searched
        const one = cards.length === 1
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>{`${by} added ${one ? "a card" : `${cards.length} cards`} from their Deck to their hand`}</Text>
                        <ScrollView style={styles.list}>
                            {cards.map((c, i) => {
                                const card = cardById(c.id)
                                const picture = imageOf(card)
                                return (
                                    <View key={`${c.id}-${c.at}-${i}`} style={one ? null : styles.row}>
                                        {one ? <Text style={styles.name}>{c.name}</Text> : null}
                                        {picture ? <Image source={{ uri: picture }} style={one ? styles.image : styles.small} resizeMode="contain" /> : null}
                                        <View style={one ? null : styles.words}>
                                            {one ? null : <Text style={styles.nameSmall}>{c.name}</Text>}
                                            {card && card.desc ? <Text style={styles.desc} numberOfLines={one ? undefined : 5}>{card.desc}</Text> : null}
                                        </View>
                                    </View>
                                )
                            })}
                        </ScrollView>
                        <TouchableOpacity onPress={onClose} style={styles.button} accessibilityLabel="OK">
                            <Text style={styles.buttonText}>OK</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScreenOverlay>
        )
    }
}

const styles = {
    get image() { return { width: "100%", height: Math.min(Dimensions.get("window").height * 0.34, 300), marginVertical: 8 } },
    get list() { return { maxHeight: Dimensions.get("window").height * 0.6 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        box: { width: "90%", maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
        title: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
        name: { fontSize: 20, fontWeight: "800", color: colors.text },
        nameSmall: { fontSize: 16, fontWeight: "800", color: colors.text },
        row: { flexDirection: "row", marginTop: 10 },
        small: { width: 70, height: 102 },
        words: { flex: 1, marginLeft: 10 },
        desc: { fontSize: 13, color: colors.text },
        button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center", backgroundColor: colors.accent },
        buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
    })
}
