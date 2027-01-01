import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import { describeSummonResponse } from "../../server/shared/summon-responses"
import { chainEffects } from "../../server/shared/activation-responses"
import { describeStep } from "../../server/shared/card-actions"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// A Summon waiting for the other player's answer (room.duel.pendingSummon, opened by the server
// when they have a set card that could respond; see server/shared/summon-responses.js).
//   Responder: one of their cards, or No Response.
//   Summoner: waits (a banner); their next move waits until the answer.

const imageOf = (card) => (card.card_images && card.card_images[0] && card.card_images[0].image_url_small) || card.image_url_small || null
const HOW = { normal: "Normal Summoned", special: "Special Summoned", flip: "Flip Summoned" }

export default class SummonResponse extends Component {
    state = { preview: null }
    render() {
        const { pending, role, summonerName, responderName, options = [], onUse, onPass, busy } = this.props
        if (!pending) return null
        const what = pending.summons.map(s => s.name).join(", ")
        const how = HOW[pending.summons[0].how] || "Summoned"
        if (role === "summoner") {
            return (
                <DuelWindow style={styles.banner} pointerEvents="box-none">
                    <Text style={styles.bannerText}>{`Waiting for ${responderName} to respond to your ${what}…`}</Text>
                </DuelWindow>
            )
        }
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>Summon</Text>
                        <Text style={styles.heading}>{`${summonerName} ${how} ${what}.`}</Text>
                        <Text style={styles.listTitle}>Cards you could use</Text>
                        <ScrollView style={styles.list}>
                            {options.map(option => (
                                <TouchableOpacity key={option.key} disabled={busy} onPress={() => onUse(option)} onLongPress={() => this.setState({ preview: option.card })} delayLongPress={350} style={[styles.option, busy && styles.off]} accessibilityLabel={`Use ${option.card.name}`}>
                                    {imageOf(option.card) ? <Image source={{ uri: imageOf(option.card) }} style={styles.thumb} /> : <View style={styles.thumb} />}
                                    <View style={{ flex: 1 }}>
                                        <Text style={styles.optionName}>{option.card.name}</Text>
                                        <Text style={styles.optionWhere}>{option.zone === "m1" ? "On your field" : option.card.fromHand ? "In your hand" : "Set card"}</Text>
                                        <Text style={styles.optionText} numberOfLines={2}>{option.entry ? `Carried out for you: ${describeSummonResponse(option.entry)}.` : option.generic ? `Carried out for you: ${chainEffects(option.card).map(e => e.steps.map(st => describeStep(st)).join(", then ")).join("; or ")}.` : "Flips it face-up; you carry out its effect."}</Text>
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
        heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 8, color: colors.text },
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
