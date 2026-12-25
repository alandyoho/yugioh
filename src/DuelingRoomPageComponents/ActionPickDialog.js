import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Image, ScrollView } from "react-native"
import CardPreview from "./CardPreview"
import { colors, radius } from '../ui/theme';

const CARD_BACK = require("../../assets/default_card.png")

// Choosing the cards a step of a card's effect applies to (server/shared/card-actions.js):
// "Add 1 Field Spell from your Deck to your hand" lists the Field Spells in your Deck, "Destroy 1
// Spell/Trap on the field" the Spells and Traps on both sides. Cards are grouped by where they are.
//   options: [{ key, card, side, zone }]   n: how many to choose   upTo: fewer is fine
//   onDone(keys) / onCancel()
const ZONES = { deck: "Deck", extraDeck: "Extra Deck", hand: "hand", graveyard: "graveyard", banished: "banished cards", monsters: "monsters", spelltraps: "Spells and Traps", materials: "Xyz Materials" }

export default class ActionPickDialog extends Component {
    state = { chosen: [], preview: null }
    toggle = (key) => {
        const { n } = this.props
        const { chosen } = this.state
        if (chosen.includes(key)) return this.setState({ chosen: chosen.filter(k => k !== key) })
        if (n === 1) return this.setState({ chosen: [key] })
        if (chosen.length < n) this.setState({ chosen: [...chosen, key] })
    }
    groups() {
        const { options, opponentName } = this.props
        const out = []
        for (const o of options) {
            const label = `${o.side === "mine" ? "Your" : `${opponentName}'s`} ${ZONES[o.zone] || o.zone}`
            let g = out.find(x => x.label === label)
            if (!g) out.push(g = { label, items: [] })
            g.items.push(o)
        }
        return out
    }
    render() {
        const { title, question, n, upTo, onCancel, onDone } = this.props
        const { chosen } = this.state
        const ready = upTo ? chosen.length >= 1 : chosen.length === n
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>{title}</Text>
                        <Text style={styles.subtitle}>{question}</Text>
                        <ScrollView style={styles.list}>
                            {this.groups().map(g => (
                                <React.Fragment key={g.label}>
                                    <Text style={styles.prompt}>{g.label}</Text>
                                    <ScrollView horizontal contentContainerStyle={styles.targets}>
                                        {g.items.map(({ key, card, zone }) => {
                                            const hidden = card.set && (zone === "monsters" || zone === "spelltraps") && g.label.indexOf("Your") !== 0
                                            const on = chosen.includes(key)
                                            return (
                                                <TouchableOpacity key={key} onPress={() => this.toggle(key)} onLongPress={hidden ? undefined : () => this.setState({ preview: card })} delayLongPress={350} style={[styles.target, on && styles.on]}
                                                    accessibilityRole="button" accessibilityState={{ selected: on }}
                                                    accessibilityLabel={`Choose ${hidden ? "the face-down card" : card.name}`}>
                                                    <Image source={hidden ? CARD_BACK : { uri: card.card_images[0].image_url_small }} style={styles.targetImage} resizeMode="contain" />
                                                    <Text style={styles.targetName} numberOfLines={2}>{hidden ? "Face-down card" : card.name}</Text>
                                                </TouchableOpacity>
                                            )
                                        })}
                                    </ScrollView>
                                </React.Fragment>
                            ))}
                        </ScrollView>
                        <View style={styles.buttons}>
                            <TouchableOpacity onPress={onCancel} style={styles.small} accessibilityRole="button">
                                <Text style={styles.smallText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity onPress={() => ready && onDone(chosen)} disabled={!ready} style={[styles.go, !ready && styles.off]} accessibilityRole="button">
                                <Text style={styles.goText}>{n === 1 || upTo ? "Choose" : `Choose ${chosen.length} of ${n}`}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "92%", maxWidth: 420, maxHeight: "85%", backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    title: { fontSize: 22, fontWeight: "800", color: colors.text },
    subtitle: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 4 },
    list: { flexGrow: 0 },
    prompt: { fontSize: 14, color: colors.text, marginTop: 8, marginBottom: 4 },
    targets: { paddingVertical: 4 },
    target: { width: 92, marginRight: 8, alignItems: "center", borderRadius: 8, padding: 3, borderWidth: 3, borderColor: "transparent" },
    on: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    targetImage: { width: 70, height: 100 },
    targetName: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4 },
    buttons: { flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 12 },
    small: { paddingHorizontal: 16, paddingVertical: 10, minHeight: 44, justifyContent: "center" },
    smallText: { fontSize: 15, fontWeight: "800", color: colors.accent },
    go: { backgroundColor: colors.accent, borderRadius: radius.control, paddingHorizontal: 18, minHeight: 44, justifyContent: "center", marginLeft: 8 },
    off: { opacity: 0.4 },
    goText: { color: colors.white, fontSize: 15, fontWeight: "800" },
})
