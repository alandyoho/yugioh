import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import { resolveBattle, atkOf, defOf } from "../utils/battle"
import { applyModifiers } from "../../server/shared/attack-responses"
import { describeResponse } from "../../server/shared/attack-responses"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// A declared attack waiting for the defender (room.duel.pendingAttack). There's no time limit:
// the defender answers whenever they next look, so duels can be played at any pace.
//   Defender: a card from "Cards you could use" (findResponses), No Response (it resolves),
//             Respond with another card (pause, use it by hand, then Continue or Stop)
//             · Resolve manually (players sort it out with the board and the LP calculator)
//   Attacker: waits, and can call the attack off until the defender starts responding.

// What will happen, from the defender's side.
function defenderLines(attacker, target, attackerName, context, modifiers) {
    const r = applyModifiers(resolveBattle(attacker, target, context), modifiers || {})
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
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>Attack!</Text>
                        <Text style={styles.heading}>{heading}</Text>
                        <Text style={styles.sub}>If you don't respond:</Text>
                        {defenderLines(attacker, target, by, this.props.context, pending.modifiers).map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
                        <Text style={styles.listTitle}>Cards you could use</Text>
                        {this.renderOptions()}
                        {responding ? (
                            <DuelButton variant="primary" title="Back" disabled={busy} onPress={() => this.setState({ listOpen: false })} style={styles.button} />
                        ) : (
                            <React.Fragment>
                                <DuelButton variant="primary" title="No Response" disabled={busy} onPress={() => onAnswer("noResponse")} style={styles.button} />
                                <DuelButton variant="secondary" title="Respond with another card" disabled={busy} onPress={() => onAnswer("respond")} style={styles.button} />
                                <DuelButton variant="text" title="Resolve manually" disabled={busy} onPress={() => onAnswer("manual")} style={styles.small} />
                                {this.props.onMinimize ? <DuelButton variant="text" title="View the Board" disabled={busy} onPress={this.props.onMinimize} style={styles.small} /> : null}
                            </React.Fragment>
                        )}
                    </DuelWindow>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </ScreenOverlay>
        )
    }

    renderBanner(text, buttons) {
        return (
            <DuelWindow style={styles.banner} pointerEvents="box-none">
                <Text style={styles.bannerText}>{text}</Text>
                {buttons.length > 0 && <View style={styles.bannerButtons}>
                    {buttons.map(({ label, kind, strong }) => (
                        <DuelButton key={kind} size="small" variant={strong ? "primary" : "secondary"} title={label} disabled={this.props.busy} onPress={() => kind === "list" ? this.setState({ listOpen: true }) : this.props.onAnswer(kind)} style={styles.bannerButton} />
                    ))}
                </View>}
            </DuelWindow>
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
            const gone = pending.targetIndex != null // the attacking player's own card removed the target (Meklord Factory)
            return role === "defender" ? this.renderBanner(gone ? `${pending.targetName} is gone, so ${pending.by} chooses again what ${pending.attackerName} attacks…` : `You have a monster now, so ${pending.by} chooses again what ${pending.attackerName} attacks…`, [])
                : this.renderBanner(gone ? `${pending.targetName} is gone. ${pending.attackerName} can attack again, or call off the attack.` : `${defenderName} has a monster now, so ${pending.attackerName} can't attack directly. Choose a monster to attack, or call off the attack.`, [
                    { label: "Choose again", kind: "again", strong: true },
                    { label: "Call off the attack", kind: "cancel" },
                ])
        }
        // Number 39: Utopia Roots, about to negate its own player's attack.
        if (pending.status === "own") return role === "defender" ? this.renderBanner(`${pending.by} is using a card on their own attack…`, []) : null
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
    get banner() { return { position: "absolute", top: Dimensions.get("window").height * 0.12, left: 10, right: 10, zIndex: 46, paddingVertical: 12, paddingHorizontal: 16 } },
    ...StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 400, padding: 16 },
    title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
    heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 8, color: colors.text },
    sub: { fontSize: 13, color: colors.textMuted },
    line: { fontSize: 15, marginVertical: 2, color: colors.text },
    button: { marginTop: 10 },
    off: { opacity: 0.5 },
    small: { marginTop: 10, alignItems: "center", paddingVertical: 4 },
    listTitle: { fontSize: 14, fontWeight: "800", marginTop: 10, marginBottom: 4, color: colors.text },
    none: { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
    option: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 6, marginBottom: 6 },
    thumb: { width: 40, height: 58, marginRight: 8, backgroundColor: colors.surfaceAlt, borderRadius: 3 },
    optionName: { fontSize: 15, fontWeight: "800", color: colors.text },
    optionWhere: { fontSize: 12, color: colors.accent, fontWeight: "700" },
    optionText: { fontSize: 12, color: colors.textMuted },
    bannerText: { color: colors.text, fontSize: 14, fontWeight: "700", textAlign: "center" },
    bannerButtons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
    bannerButton: { flexGrow: 1 },
    })
}
