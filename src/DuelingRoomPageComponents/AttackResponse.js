import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Dimensions } from "react-native"
import { resolveBattle, atkOf, defOf } from "../utils/battle"

// A declared attack waiting for the defender (room.duel.pendingAttack). There's no time limit:
// the defender answers whenever they next look, so duels can be played at any pace.
//   Defender: No Response (it resolves) · Respond (pause, use a card, then Continue or Stop)
//             · Resolve manually (players sort it out with the board and the LP calculator)
//   Attacker: waits, and can call the attack off until the defender starts responding.

// What will happen, from the defender's side.
function defenderLines(attacker, target, attackerName) {
    const r = resolveBattle(attacker, target)
    if (r.direct) return [`You take ${r.damageToDefender} damage.`]
    const lines = []
    if (r.flip) lines.push(`Your ${target.name} is flipped face-up.`)
    if (r.targetDestroyed) lines.push(`Your ${target.name} is destroyed.`)
    if (r.attackerDestroyed) lines.push(`Their ${attacker.name} is destroyed.`)
    if (r.damageToDefender) lines.push(`You take ${r.damageToDefender} damage.`)
    if (r.damageToAttacker) lines.push(`${attackerName} takes ${r.damageToAttacker} damage.`)
    if (lines.length === (r.flip ? 1 : 0)) lines.push("Neither monster is destroyed and no damage is dealt.")
    return lines
}

export default class AttackResponse extends Component {
    renderDefender() {
        const { pending, attacker, target, onAnswer, busy } = this.props
        const by = pending.by
        const heading = target
            ? `${by}'s ${pending.attackerName} (ATK ${atkOf(attacker)}) attacks your ${target.name}${target.set ? " (face-down)" : ""} (${target.defensePosition || target.set ? `DEF ${defOf(target)}` : `ATK ${atkOf(target)}`})`
            : `${by}'s ${pending.attackerName} (ATK ${atkOf(attacker)}) attacks you directly`
        return (
            <Modal visible transparent animationType="fade" onRequestClose={() => { }}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>Attack!</Text>
                        <Text style={styles.heading}>{heading}</Text>
                        <Text style={styles.sub}>If you don't respond:</Text>
                        {defenderLines(attacker, target, by).map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
                        <TouchableOpacity disabled={busy} onPress={() => onAnswer("noResponse")} style={[styles.button, styles.primary, busy && styles.off]}>
                            <Text style={styles.buttonText}>No Response</Text>
                        </TouchableOpacity>
                        <TouchableOpacity disabled={busy} onPress={() => onAnswer("respond")} style={[styles.button, styles.secondary, busy && styles.off]}>
                            <Text style={[styles.buttonText, styles.secondaryText]}>Respond with a card</Text>
                        </TouchableOpacity>
                        <TouchableOpacity disabled={busy} onPress={() => onAnswer("manual")} style={styles.small}>
                            <Text style={styles.smallText}>Resolve manually</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        )
    }

    renderBanner(text, buttons) {
        return (
            <View style={styles.banner} pointerEvents="box-none">
                <Text style={styles.bannerText}>{text}</Text>
                {buttons.length > 0 && <View style={styles.bannerButtons}>
                    {buttons.map(({ label, kind, strong }) => (
                        <TouchableOpacity key={kind} disabled={this.props.busy} onPress={() => this.props.onAnswer(kind)} style={[styles.bannerButton, strong && styles.bannerButtonStrong, this.props.busy && styles.off]}>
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
        if (role === "defender") {
            if (!responding) return this.renderDefender()
            return this.renderBanner(`Responding to ${pending.attackerName}'s attack. Use your card, then:`, [
                { label: "Continue the attack", kind: "continue", strong: true },
                { label: "Attack stopped", kind: "stopped" },
            ])
        }
        return this.renderBanner(
            responding ? `${defenderName} is responding to your attack…` : `Waiting for ${defenderName} to respond to ${pending.attackerName}'s attack…`,
            responding ? [] : [{ label: "Call off the attack", kind: "cancel" }]
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 400, backgroundColor: "#FFF", borderRadius: 14, padding: 16 },
    title: { fontSize: 26, fontWeight: "900", color: "#B00020" },
    heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 8 },
    sub: { fontSize: 13, color: "#555" },
    line: { fontSize: 15, marginVertical: 2 },
    button: { marginTop: 10, borderRadius: 8, paddingVertical: 12, alignItems: "center" },
    primary: { backgroundColor: "#000" },
    secondary: { borderWidth: 2, borderColor: "#B00020" },
    off: { opacity: 0.5 },
    buttonText: { color: "#FFF", fontSize: 16, fontWeight: "800" },
    secondaryText: { color: "#B00020" },
    small: { marginTop: 10, alignItems: "center", paddingVertical: 4 },
    smallText: { fontSize: 14, color: "#555", fontWeight: "600" },
    banner: { position: "absolute", top: Dimensions.get("window").height * 0.12, left: 10, right: 10, zIndex: 46, backgroundColor: "rgba(0,0,0,0.88)", borderRadius: 10, padding: 10 },
    bannerText: { color: "#FFF", fontSize: 14, fontWeight: "700", textAlign: "center" },
    bannerButtons: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
    bannerButton: { marginHorizontal: 4, borderRadius: 6, borderWidth: 1, borderColor: "#FFF", paddingVertical: 7, paddingHorizontal: 12 },
    bannerButtonStrong: { backgroundColor: "#FFF" },
    bannerButtonText: { color: "#FFF", fontSize: 14, fontWeight: "700" },
    bannerButtonTextStrong: { color: "#000" },
})
