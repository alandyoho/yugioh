import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import CardPreview from "./CardPreview"
import { describeActivationResponse } from "../../server/shared/activation-responses"
import { colors, radius } from '../ui/theme';

// A card's effect waiting for the other player's answer (room.duel.pendingActivation; see
// server/shared/activation-responses.js). The responder sees their set cards that could
// negate it; the player using it sees a banner until the answer comes.

const imageOf = (card) => (card.card_images && card.card_images[0] && card.card_images[0].image_url_small) || card.image_url_small || null
const KIND = { spell: "a Spell Card", trap: "a Trap Card", monster: "a monster's effect" }

export default class ActivationResponse extends Component {
    state = { preview: null }
    render() {
        const { pending, role, otherName, options = [], onUse, onPass, busy } = this.props
        if (!pending) return null
        if (role === "activator") {
            return (
                <View style={styles.banner} pointerEvents="box-none">
                    <Text style={styles.bannerText}>{`Waiting for ${otherName} to respond to ${pending.name}…`}</Text>
                </View>
            )
        }
        return (
            <Modal visible transparent animationType="fade" onRequestClose={() => { }}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>{pending.response ? `Chain Link ${(pending.chain || []).length + 1}` : "Activation"}</Text>
                        <Text style={styles.heading}>{pending.response ? `${pending.by} responded with ${pending.name}.` : `${pending.by} activated ${pending.name} (${KIND[pending.kind] || "a card"}).`}</Text>
                        {(pending.chain || []).length > 0 && <Text style={styles.chain}>{`Chain: ${[...pending.chain.map(l => l.name), pending.name].join(" → ")}`}</Text>}
                        <Text style={styles.listTitle}>Cards you could use</Text>
                        <ScrollView style={styles.list}>
                            {options.map(option => (
                                <TouchableOpacity key={option.key} disabled={busy} onPress={() => onUse(option)} onLongPress={() => this.setState({ preview: option.card })} delayLongPress={350} style={[styles.option, busy && styles.off]} accessibilityLabel={`Use ${option.card.name}`}>
                                    {imageOf(option.card) ? <Image source={{ uri: imageOf(option.card) }} style={styles.thumb} /> : <View style={styles.thumb} />}
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.optionName}>{option.card.name}</Text>
                                        <Text style={styles.optionWhere}>{option.from === "hand" ? "In your hand" : option.from === "m1" ? "On your field" : "Set card"}</Text>
                                        <Text style={styles.optionText} numberOfLines={2}>{option.entry ? `Carried out for you: ${describeActivationResponse(option.entry)}.` : "Flips it face-up; you carry out its effect."}</Text>
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <TouchableOpacity disabled={busy} onPress={onPass} style={[styles.button, styles.primary, busy && styles.off]}>
                            <Text style={styles.buttonText}>No Response</Text>
                        </TouchableOpacity>
                    </View>
                </View>
                <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
            </Modal>
        )
    }
}

const styles = {
    get list() { return { maxHeight: Dimensions.get("window").height * 0.4 } },
    get banner() { return { position: "absolute", top: Dimensions.get("window").height * 0.12, left: 10, right: 10, zIndex: 46, backgroundColor: "rgba(0,0,0,0.88)", borderRadius: 10, padding: 10 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        box: { width: "90%", maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
        title: { fontSize: 24, fontWeight: "800", color: colors.text },
        chain: { fontSize: 13, color: colors.textMuted, marginBottom: 6 },
        heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 8 },
        button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center" },
        primary: { backgroundColor: colors.accent },
        off: { opacity: 0.5 },
        buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
        listTitle: { fontSize: 14, fontWeight: "800", marginTop: 4, marginBottom: 4 },
        option: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 6, marginBottom: 6 },
        thumb: { width: 40, height: 58, marginRight: 8, backgroundColor: colors.surfaceAlt, borderRadius: 3 },
        optionName: { fontSize: 15, fontWeight: "800" },
        optionWhere: { fontSize: 12, color: colors.accent, fontWeight: "700" },
        optionText: { fontSize: 12, color: colors.textMuted },
        bannerText: { color: colors.white, fontSize: 14, fontWeight: "700", textAlign: "center" },
    })
}
