import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import ChainLine from "./ChainLine"
import { describeActivationResponse, chainEffects } from "../../server/shared/activation-responses"
import { describeStep, parseActions } from "../../server/shared/card-actions"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// A card's effect waiting for the other player's answer (room.duel.pendingActivation; see
// server/shared/activation-responses.js). The responder sees the card that was activated (tap it
// to read it), what it targets, and their cards that could respond: ones that negate it, and
// Quick-Play Spells and Traps to chain (carried out as the Chain resolves). The player using it
// sees a banner until the answer comes. While the Chain resolves, both see which link is next.

const imageOf = (card) => (card.card_images && card.card_images[0] && card.card_images[0].image_url_small) || card.image_url_small || null
const KIND = { spell: "a Spell Card", trap: "a Trap Card", monster: "a monster's effect" }

export default class ActivationResponse extends Component {
    state = { preview: null }
    render() {
        const { pending, role, otherName, options = [], onUse, onPass, busy, card, me } = this.props
        if (!pending) return null
        const links = [...(pending.chain || []), pending]
        const resolvingLink = pending.resolving ? links.find(l => l.at === pending.resolving) : null
        if (pending.passed || resolvingLink) {
            return (
                <DuelWindow style={styles.banner} pointerEvents="box-none">
                    <Text style={styles.bannerText}>{resolvingLink ? `Resolving the Chain: ${resolvingLink.by} carries out ${resolvingLink.name}…` : "Resolving the Chain…"}</Text>
                    <ChainLine pending={pending} me={me} />
                </DuelWindow>
            )
        }
        if (role === "activator") {
            return (
                <DuelWindow style={styles.banner} pointerEvents="box-none">
                    <Text style={styles.bannerText}>{`Waiting for ${otherName} to respond to ${pending.name}…`}</Text>
                    <ChainLine pending={pending} me={me} />
                </DuelWindow>
            )
        }
        const picture = card && imageOf(card)
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{pending.response ? `Chain Link ${(pending.chain || []).length + 1}` : "Activation"}</Text>
                        <TouchableOpacity disabled={!card} onPress={() => this.setState({ preview: card })} style={styles.activated} accessibilityLabel={`Read ${pending.name}`}>
                            {picture ? <Image source={{ uri: picture }} style={styles.activatedImage} /> : null}
                            <View style={{ flex: 1 }}>
                                <Text style={styles.heading}>{pending.response ? `${pending.by} responded with ${pending.name}.` : `${pending.by} activated ${pending.name} (${KIND[pending.kind] || "a card"}).`}</Text>
                                {pending.target ? <Text style={styles.target}>{pending.target.charAt(0).toUpperCase() + pending.target.slice(1)}.</Text> : null}
                                {card ? <Text style={styles.readIt}>Tap to read it.</Text> : null}
                            </View>
                        </TouchableOpacity>
                        <ChainLine pending={pending} me={me} note />
                        <Text style={styles.listTitle}>{options.length ? "Cards you could use" : "You have nothing that can respond."}</Text>
                        <ScrollView style={styles.list}>
                            {options.map(option => (
                                <TouchableOpacity key={option.key} disabled={busy} onPress={() => onUse(option)} onLongPress={() => this.setState({ preview: option.card })} delayLongPress={350} style={[styles.option, busy && styles.off]} accessibilityLabel={`Use ${option.card.name}`}>
                                    {imageOf(option.card) ? <Image source={{ uri: imageOf(option.card) }} style={styles.thumb} /> : <View style={styles.thumb} />}
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.optionName}>{option.card.name}</Text>
                                        <Text style={styles.optionWhere}>{option.from === "hand" ? "In your hand" : option.from === "graveyard" ? "In your graveyard" : option.from === "m1" || option.from === "stUp" ? "On your field" : "Set card"}</Text>
                                        <Text style={styles.optionText} numberOfLines={option.generic ? 4 : 2}>{option.quick != null ? `Chain it: ${((parseActions(option.card).effects[option.quick] || {}).steps || []).map(st => describeStep(st)).join(", then ")}. It resolves first.` : option.entry ? `Carried out for you: ${describeActivationResponse(option.entry)}.` : option.generic ? `Chain it: ${chainEffects(option.card).map(e => e.steps.map(st => describeStep(st)).join(", then ")).join("; or ")}. It resolves first.` : "Flips it face-up; you carry out its effect."}</Text>
                                    </View>
                                </TouchableOpacity>
                            ))}
                        </ScrollView>
                        <DuelButton variant="primary" title="No Response" disabled={busy} onPress={onPass} style={styles.button} />
                        {this.props.onMinimize ? <DuelButton variant="text" title="View the Board" disabled={busy} onPress={this.props.onMinimize} style={styles.button} /> : null}
                    </DuelWindow>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </ScreenOverlay>
        )
    }
}

const styles = {
    get list() { return { maxHeight: Dimensions.get("window").height * 0.4 } },
    get banner() { return { position: "absolute", top: Dimensions.get("window").height * 0.12, left: 10, right: 10, zIndex: 46, paddingVertical: 12, paddingHorizontal: 16 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        box: { width: "90%", maxWidth: 400, padding: 16 },
        title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
        heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 4, color: colors.text },
        activated: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
        activatedImage: { width: 64, height: 93, marginRight: 10, borderRadius: 3, backgroundColor: colors.surfaceAlt },
        target: { fontSize: 14, color: colors.text, marginBottom: 2 },
        readIt: { fontSize: 12, color: colors.accent, fontWeight: "700" },
        button: { marginTop: 10 },
        off: { opacity: 0.5 },
        listTitle: { fontSize: 14, fontWeight: "800", marginTop: 4, marginBottom: 4, color: colors.text },
        option: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 6, marginBottom: 6 },
        thumb: { width: 40, height: 58, marginRight: 8, backgroundColor: colors.surfaceAlt, borderRadius: 3 },
        optionName: { fontSize: 15, fontWeight: "800", color: colors.text },
        optionWhere: { fontSize: 12, color: colors.accent, fontWeight: "700" },
        optionText: { fontSize: 12, color: colors.textMuted },
        bannerText: { color: colors.text, fontSize: 14, fontWeight: "700", textAlign: "center" },
    })
}
