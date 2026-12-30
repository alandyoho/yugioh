import React from "react"
import { View, Text, Image, ScrollView, TouchableOpacity, StyleSheet } from "react-native"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow } from '../ui/terminal';

// A card shown large over a dialog, for a long press on one of its cards: the picture and the
// card's text. Put it last inside the dialog's Modal; tap anywhere to close it. card: the card,
// or null for nothing.
const bigImage = (card) => {
    const img = card.card_images && card.card_images[0]
    return (img && (img.image_url || img.image_url_small)) || card.image_url || card.image_url_small || null
}
const statLine = (card) => {
    if (!/Monster/.test(card.type || "")) return [card.race, card.type].filter(Boolean).join(" ")
    const level = card.level ? `${/XYZ/i.test(card.type) ? "Rank" : "Level"} ${card.level}` : card.linkval ? `Link ${card.linkval}` : null
    const stats = card.atk != null ? `ATK ${card.atk}${card.def != null ? ` / DEF ${card.def}` : ""}` : null
    return [card.attribute, card.race, level, stats].filter(Boolean).join(" · ")
}

export default function CardPreview({ card, onClose }) {
    if (!card) return null
    const uri = bigImage(card)
    return (
        <View style={styles.cover}>
            <TouchableOpacity activeOpacity={1} onPress={onClose} style={styles.fill} accessibilityRole="button" accessibilityLabel="Close the card" />
            <DuelWindow style={styles.box} pointerEvents="box-none">
                <TouchableOpacity activeOpacity={0.9} onPress={onClose} accessibilityRole="button" accessibilityLabel={`${card.name}. Tap to close.`}>
                    {uri ? <Image source={{ uri }} style={styles.image} resizeMode="contain" /> : null}
                </TouchableOpacity>
                <Text style={styles.name}>{card.name}</Text>
                <Text style={styles.stats}>{statLine(card)}</Text>
                <ScrollView style={styles.textBox}>
                    <Text style={styles.text}>{card.desc}</Text>
                </ScrollView>
                <DuelButton variant="text" title="Close" onPress={onClose} style={styles.close} />
            </DuelWindow>
        </View>
    )
}

const styles = StyleSheet.create({
    cover: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center", zIndex: 50, elevation: 50 },
    fill: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
    box: { width: "88%", maxWidth: 380, maxHeight: "90%", padding: 14, alignItems: "center" },
    image: { width: 240, height: 350 },
    name: { fontSize: 18, fontWeight: "800", color: colors.text, marginTop: 8, textAlign: "center" },
    stats: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: 2, textAlign: "center" },
    textBox: { maxHeight: 140, marginTop: 6, alignSelf: "stretch" },
    text: { fontSize: 14, color: colors.text, lineHeight: 19 },
    close: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18, marginTop: 6 },
})
