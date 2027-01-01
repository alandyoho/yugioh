import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Image, ScrollView, Dimensions } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// Your opponent's Graveyard, to look through. Both Graveyards are open to both players, so this
// never asks. Taking a card out of it does (onAsk): some effects let you, and your opponent says yes.
// Drawn with ScreenOverlay, so a question about their attack or card opens on top of it.
//   owner: their name   cards: their Graveyard, oldest first   storedCards: pictures kept on the phone
export default class GraveyardDialog extends Component {
    state = { preview: null }
    render() {
        const { owner, cards = [], storedCards = {}, onAsk, onClose } = this.props
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <TouchableOpacity activeOpacity={1} onPress={onClose} style={styles.fill} accessibilityRole="button" accessibilityLabel="Close the Graveyard" />
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{`${owner}'s Graveyard`}</Text>
                        <Text style={styles.count}>{cards.length ? `${cards.length} ${cards.length === 1 ? "card" : "cards"}, newest first. Tap one to read it.` : "There are no cards in it."}</Text>
                        <ScrollView style={styles.list}>
                            <View style={styles.grid}>
                                {[...cards].reverse().map((card, i) => (
                                    <TouchableOpacity key={card.uid || `${card.id}-${i}`} onPress={() => this.setState({ preview: card })} style={styles.item} accessibilityRole="button" accessibilityLabel={`Read ${card.name}`}>
                                        <Image source={{ uri: storedCards[card.id] || card.card_images[0].image_url_small }} style={styles.image} resizeMode="contain" />
                                        <Text style={styles.name} numberOfLines={2}>{card.name}</Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </ScrollView>
                        <View style={styles.buttons}>
                            {cards.length > 0 && <DuelButton variant="text" title="Ask to Take a Card" onPress={onAsk} style={{ flex: 1.4 }} />}
                            <DuelButton title="Close" onPress={onClose} style={{ flex: 1 }} />
                        </View>
                    </DuelWindow>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </ScreenOverlay>
        )
    }
}

const styles = {
    get list() { return { maxHeight: Dimensions.get("window").height * 0.55, marginTop: 10 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        fill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
        box: { width: "92%", maxWidth: 420, padding: 16 },
        title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
        count: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
        grid: { flexDirection: "row", flexWrap: "wrap" },
        item: { width: "25%", alignItems: "center", marginBottom: 8, paddingHorizontal: 3 },
        image: { width: 66, height: 96 },
        name: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4, color: colors.text },
        buttons: { flexDirection: "row", gap: 10, marginTop: 12 },
    }),
}
