import React, { Component } from "react"
import { View, StyleSheet, Image, ScrollView, Dimensions } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow } from '../ui/terminal';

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
        // Cards revealed for an effect say so (why); the others were added from the Deck.
        const why = cards.map(c => c.why).filter(Boolean), what = one ? "a card" : `${cards.length} cards`
        const title = why.length === cards.length ? `${by} ${why.every(w => w === why[0]) ? why[0].replace(/^revealed/, `revealed ${what}`) : `revealed ${what}`}`
            : why.length ? `${by} showed you ${what}` : `${by} added ${what} from their Deck to their hand`
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{title}</Text>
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
                        <DuelButton variant="primary" title="OK" onPress={onClose} accessibilityLabel="OK" style={styles.button} />
                    </DuelWindow>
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
        box: { width: "90%", maxWidth: 400, padding: 16 },
        title: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
        name: { fontSize: 20, fontWeight: "800", color: colors.text },
        nameSmall: { fontSize: 16, fontWeight: "800", color: colors.text },
        row: { flexDirection: "row", marginTop: 10 },
        small: { width: 70, height: 102 },
        words: { flex: 1, marginLeft: 10 },
        desc: { fontSize: 13, color: colors.text },
        button: { marginTop: 10 },
    })
}
