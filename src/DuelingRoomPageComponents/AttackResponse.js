import React, { Component } from "react"
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import { resolveBattle, atkOf, defOf } from "../utils/battle"
import { describeResponse } from "../../server/shared/attack-responses"
import { colors, radius } from '../ui/theme';

// A declared attack waiting for the defender (room.duel.pendingAttack). There's no time limit:
// the defender answers whenever they next look, so duels can be played at any pace.
//   Defender: a card from "Cards you could use" (findResponses), No Response (it resolves),
//             Respond with another card (pause, use it by hand, then Continue or Stop)
//             · Resolve manually (players sort it out with the board and the LP calculator)
//   Attacker: waits, and can call the attack off until the defender starts responding.

// What will happen, from the defender's side.
function defenderLines(attacker, target, attackerName, context) {
    const r = resolveBattle(attacker, target, context)
    if (r.direct) return [`You take ${r.damageToDefender} damage.`]
    const lines = []
    if (r.flip) lines.push(`Your ${target.name} is flipped face-up.`)
    if (r.targetDestroyed) lines.push(`Your ${target.name} is destroyed.`)
    if (r.attackerDestroyed) lines.push(`Their ${attacker.name} is destroyed.`)
    if (r.damageToDefender) lines.push(`You take ${r.damageToDefender} damage.`)
    if (r.damageToAttacker) lines.push(`${attackerName} takes ${r.damageToAttacker} damage.`)
    if (lines.length === (r.flip ? 1 : 0)) lines.push("Neither monster is destroyed and no damage is dealt.")
    return [...lines, ...(r.notes || [])]
}

const imageOf = (card) => (card.card_images && card.card_images[0] && card.card_images[0].image_url_small) || card.image_url_small || null

export default class AttackResponse extends Component {
    state = { listOpen: false, preview: null }

    renderOptions() {
        const { options = [], onUse, busy } = this.props
        if (!options.length) return <Text style={styles.none}>No cards found that look like they can respond.</Text>
        return (
            <ScrollView style={styles.list}>
                {options.map(option => (
                    <TouchableOpacity key={option.key} disabled={busy} onPress={() => { this.setState({ listOpen: false }); onUse(option) }} onLongPress={() => this.setState({ preview: option.card })} delayLongPress={350} style={[styles.option, busy && styles.off]}
                        accessibilityLabel={`Use ${option.card.name}`}>
                        {imageOf(option.card) ? <Image source={{ uri: imageOf(option.card) }} style={styles.thumb} /> : <View style={styles.thumb} />}
                        <View style={{ flex: 1 }}>
                            <Text style={styles.optionName}>{option.card.name}</Text>
                            <Text style={styles.optionWhere}>{option.note}{option.entry || option.trick ? " · done for you" : ""}</Text>
                            <Text style={styles.optionText} numberOfLines={option.entry || option.trick ? 2 : 3}>{option.trick ? option.trick.text : option.entry ? describeResponse(option.entry) : option.card.desc}</Text>
                        </View>
                    </TouchableOpacity>
                ))}
            </ScrollView>
        )
    }

    renderDefender() {
        const { pending, attacker, target, onAnswer, busy } = this.props
        const responding = pending.status === "responding"
        const by = pending.by
        const heading = target
            ? `${by}'s ${pending.attackerName} (ATK ${atkOf(attacker)}) attacks your ${target.name}${target.set ? " (face-down)" : ""} (${target.defensePosition || target.set ? `DEF ${defOf(target)}` : `ATK ${atkOf(target)}`})`
            : `${by}'s ${pending.attackerName} (ATK ${atkOf(attacker)}) attacks you directly`
        return (
            <ScreenOverlay>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>Attack!</Text>
                        <Text style={styles.heading}>{heading}</Text>
                        <Text style={styles.sub}>If you don't respond:</Text>
                        {defenderLines(attacker, target, by, this.props.context).map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
                        <Text style={styles.listTitle}>Cards you could use</Text>
                        {this.renderOptions()}
                        {responding ? (
                            <TouchableOpacity disabled={busy} onPress={() => this.setState({ listOpen: false })} style={[styles.button, styles.primary, busy && styles.off]}>
                                <Text style={styles.buttonText}>Back</Text>
                            </TouchableOpacity>
                        ) : (
                            <React.Fragment>
                                <TouchableOpacity disabled={busy} onPress={() => onAnswer("noResponse")} style={[styles.button, styles.primary, busy && styles.off]}>
                                    <Text style={styles.buttonText}>No Response</Text>
                                </TouchableOpacity>
                                <TouchableOpacity disabled={busy} onPress={() => onAnswer("respond")} style={[styles.button, styles.secondary, busy && styles.off]}>
                                    <Text style={[styles.buttonText, styles.secondaryText]}>Respond with another card</Text>
                                </TouchableOpacity>
                                <TouchableOpacity disabled={busy} onPress={() => onAnswer("manual")} style={styles.small}>
                                    <Text style={styles.smallText}>Resolve manually</Text>
                                </TouchableOpacity>
                            </React.Fragment>
                        )}
                    </View>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </ScreenOverlay>
        )
    }

    renderBanner(text, buttons) {
        return (
            <View style={styles.banner} pointerEvents="box-none">
                <Text style={styles.bannerText}>{text}</Text>
                {buttons.length > 0 && <View style={styles.bannerButtons}>
                    {buttons.map(({ label, kind, strong }) => (
                        <TouchableOpacity key={kind} disabled={this.props.busy} onPress={() => kind === "list" ? this.setState({ listOpen: true }) : this.props.onAnswer(kind)} style={[styles.bannerButton, strong && styles.bannerButtonStrong, this.props.busy && styles.off]}>
                            <Text style={[styles.bannerButtonText, strong && styles.bannerButtonTextStrong]}>{label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>}
            </View>
        )
    }

    render() {
        const { pending, role, attacker, defenderName } = this.props
        if (!pending || !attacker) return null
        const responding = pending.status === "responding"
        if (pending.status === "damageStep") {
            return role === "defender" ? this.renderBanner(`Damage Step: ${pending.by} can use a card before damage is worked out…`, []) : null
        }
        // They have a monster now that wasn't there when you attacked directly (shared/attack-replay.js).
        if (pending.status === "replay") {
            return role === "defender" ? this.renderBanner(`You have a monster now, so ${pending.by} chooses again what ${pending.attackerName} attacks…`, [])
                : this.renderBanner(`${defenderName} has a monster now, so ${pending.attackerName} can't attack directly. Choose a monster to attack, or call off the attack.`, [
                    { label: "Choose again", kind: "again", strong: true },
                    { label: "Call off the attack", kind: "cancel" },
                ])
        }
        if (role === "defender") {
            if (!responding || this.state.listOpen) return this.renderDefender()
            const effects = pending.modifiers && Object.keys(pending.modifiers).length
            return this.renderBanner(effects ? `Responding to ${pending.attackerName}'s attack. Your card's effect applies when you continue.` : `Responding to ${pending.attackerName}'s attack. Carry out your card, then:`, [
                { label: "Continue", kind: "continue", strong: true },
                { label: "Attack stopped", kind: "stopped" },
                { label: "Use a card", kind: "list" },
            ])
        }
        return this.renderBanner(
            responding ? `${defenderName} is responding to your attack…` : `Waiting for ${defenderName} to respond to ${pending.attackerName}'s attack…`,
            responding ? [] : [{ label: "Call off the attack", kind: "cancel" }]
        )
    }
}

// list and banner depend on the window, so they are worked out each time they are drawn.
const styles = {
    get list() { return { maxHeight: Dimensions.get("window").height * 0.32 } },
    get banner() { return { position: "absolute", top: Dimensions.get("window").height * 0.12, left: 10, right: 10, zIndex: 46, backgroundColor: "rgba(0,0,0,0.88)", borderRadius: 10, padding: 10 } },
    ...StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    title: { fontSize: 24, fontWeight: "800", color: colors.text },
    heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 8 },
    sub: { fontSize: 13, color: colors.textMuted },
    line: { fontSize: 15, marginVertical: 2 },
    button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center" },
    primary: { backgroundColor: colors.accent },
    secondary: { borderWidth: 1.5, borderColor: colors.accent },
    off: { opacity: 0.5 },
    buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
    secondaryText: { color: colors.accent },
    small: { marginTop: 10, alignItems: "center", paddingVertical: 4 },
    listTitle: { fontSize: 14, fontWeight: "800", marginTop: 10, marginBottom: 4 },
    none: { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
    option: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 6, marginBottom: 6 },
    thumb: { width: 40, height: 58, marginRight: 8, backgroundColor: colors.surfaceAlt, borderRadius: 3 },
    optionName: { fontSize: 15, fontWeight: "800" },
    optionWhere: { fontSize: 12, color: colors.accent, fontWeight: "700" },
    optionText: { fontSize: 12, color: colors.textMuted },
    smallText: { fontSize: 15, color: colors.accent, fontWeight: "800" },
    bannerText: { color: colors.white, fontSize: 14, fontWeight: "700", textAlign: "center" },
    bannerButtons: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
    bannerButton: { marginHorizontal: 4, borderRadius: radius.control, borderWidth: 1, borderColor: colors.white, paddingVertical: 7, paddingHorizontal: 12 },
    bannerButtonStrong: { backgroundColor: colors.white },
    bannerButtonText: { color: colors.white, fontSize: 14, fontWeight: "700" },
    bannerButtonTextStrong: { color: colors.text },
    })
}
