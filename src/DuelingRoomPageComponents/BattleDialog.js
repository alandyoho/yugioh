import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Image, ScrollView } from "react-native"
import CardPreview from "./CardPreview"
import { resolveBattle, describeBattle, atkOf, defOf } from "../utils/battle"
import { describeChanges } from "../../server/shared/stats"
import { colors, radius } from '../ui/theme';

const CARD_BACK = require("../../assets/default_card.png")

// Declaring an attack: choose what to attack and see what should happen. The defender then
// decides whether it resolves (AttackResponse).
// Light checking, like the rest of the app: a warning, not a block, where a card effect could
// make it legal (attacking twice, or directly while the opponent has monsters).
//   problemsFor(targetIndex | null)  why this attack breaks a restriction (shared/restrictions.js)
//   attacksDirectly                  the attacker's text lets it attack directly anyway
//   context                          { attackerBoard, defenderBoard, turn }, for resolveBattle
export default class BattleDialog extends Component {
    state = { targetIndex: null, direct: false, preview: null }
    componentDidUpdate(prev) {
        if (this.props.attacker && !prev.attacker) {
            // No monsters to attack: go straight to a direct attack.
            this.setState({ targetIndex: null, direct: this.targets().length === 0 })
            this.openField = this.targets().length === 0
        } else if (this.props.attacker && this.openField && this.targets().length > 0) {
            // They got a monster while this was open: choose what to attack.
            this.openField = false
            this.setState({ targetIndex: null, direct: false })
        }
    }
    targets() {
        const row = (this.props.opponentBoard && this.props.opponentBoard.m1) || []
        return [1, 2, 3, 4, 5].filter(i => row[i] && row[i].exists).map(i => ({ index: i, card: row[i] }))
    }
    choose = (index) => this.setState({ targetIndex: index, direct: false })
    problems = (targetIndex) => (this.props.problemsFor ? this.props.problemsFor(targetIndex) : [])
    attack = () => this.props.onAttack(this.state.direct ? null : this.state.targetIndex)

    renderTargets(targets) {
        return (
            <React.Fragment>
                <Text style={styles.prompt}>Choose a monster to attack</Text>
                <ScrollView horizontal contentContainerStyle={styles.targets}>
                    {targets.map(({ index, card }) => (
                        <TouchableOpacity key={index} onPress={() => this.choose(index)} onLongPress={card.set ? undefined : () => this.setState({ preview: card })} delayLongPress={350} style={styles.target}>
                            <Image source={card.set ? CARD_BACK : { uri: card.card_images[0].image_url_small }} style={[styles.targetImage, card.defensePosition && styles.sideways]} resizeMode="contain" />
                            <Text style={styles.targetName} numberOfLines={2}>{card.set ? "Face-down monster" : card.name}</Text>
                            {!card.set && <Text style={styles.targetStats}>{card.defensePosition ? `DEF ${defOf(card)}` : `ATK ${atkOf(card)}`}</Text>}
                            {this.problems(index).some(p => /can't be attacked/.test(p)) && <Text style={styles.targetWarning}>Can't be attacked</Text>}
                        </TouchableOpacity>
                    ))}
                </ScrollView>
                <TouchableOpacity onPress={() => this.setState({ direct: true, targetIndex: null })}>
                    <Text style={styles.link}>{this.props.attacksDirectly ? `Attack directly (${this.props.attacker.name} can)` : "Attack directly anyway (a card lets it)"}</Text>
                </TouchableOpacity>
            </React.Fragment>
        )
    }

    renderPreview(target) {
        const { attacker, opponentName } = this.props
        const result = resolveBattle(attacker, target, this.props.context)
        const lines = target && target.set
            ? ["The face-down monster is flipped face-up, then the battle is worked out from its DEF."]
            : describeBattle(attacker, target, result, opponentName)
        const heading = !target ? `${attacker.name} attacks ${opponentName} directly`
            : target.set ? `${attacker.name} attacks a face-down monster`
                : `${attacker.name} attacks ${target.name} (${target.defensePosition ? `DEF ${defOf(target)}` : `ATK ${atkOf(target)}`})`
        return (
            <React.Fragment>
                <Text style={styles.heading}>{heading}</Text>
                {target && !target.set && (target.statChanges || []).length > 0 && <Text style={styles.changes}>{`${target.name} includes ${describeChanges(target.statChanges)}`}</Text>}
                {lines.map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
                {!target && this.targets().length > 0 && !this.props.attacksDirectly && <Text style={styles.warning}>{opponentName} controls monsters, so this needs a card effect.</Text>}
                {this.problems(target ? this.state.targetIndex : null).map(p => <Text key={p} style={styles.warning}>{p}</Text>)}
                <Text style={styles.note}>{opponentName} can respond before it resolves.</Text>
            </React.Fragment>
        )
    }

    render() {
        const { attacker, alreadyAttacked, onCancel } = this.props
        if (!attacker) return null
        const targets = this.targets()
        const { targetIndex, direct } = this.state
        const target = targetIndex != null ? this.props.opponentBoard.m1[targetIndex] : null
        const ready = direct || !!target
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>Battle</Text>
                        <Text style={styles.attacker}>{attacker.name} · ATK {atkOf(attacker)}</Text>
                        {(attacker.statChanges || []).length > 0 && <Text style={styles.changes}>{`Includes ${describeChanges(attacker.statChanges)}`}</Text>}
                        {alreadyAttacked && <Text style={styles.warning}>{attacker.name} has already attacked this turn.</Text>}
                        {ready ? this.renderPreview(target) : this.renderTargets(targets)}
                        {ready && <TouchableOpacity onPress={this.attack} style={[styles.button, styles.attack]}><Text style={styles.buttonText}>{this.problems(direct ? null : targetIndex).length ? "Declare Attack Anyway" : "Declare Attack"}</Text></TouchableOpacity>}
                        <View style={styles.row}>
                            {ready && targets.length > 0 && <TouchableOpacity onPress={() => this.setState({ targetIndex: null, direct: false })} style={styles.small}><Text style={styles.smallText}>Back</Text></TouchableOpacity>}
                            <TouchableOpacity onPress={onCancel} style={styles.small}><Text style={styles.smallText}>Cancel</Text></TouchableOpacity>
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
    box: { width: "90%", maxWidth: 400, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    title: { fontSize: 22, fontWeight: "800", color: colors.text },
    attacker: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 8 },
    changes: { fontSize: 12, color: colors.success, marginTop: -6, marginBottom: 8 },
    prompt: { fontSize: 14, color: colors.text, marginBottom: 6 },
    targets: { paddingVertical: 4 },
    target: { width: 92, marginRight: 8, alignItems: "center" },
    targetImage: { width: 70, height: 100 },
    sideways: { transform: [{ rotate: "90deg" }] },
    targetName: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4 },
    targetStats: { fontSize: 11, color: colors.textMuted },
    targetWarning: { fontSize: 10, color: colors.danger, fontWeight: "800", textAlign: "center" },
    link: { marginTop: 8, fontSize: 14, fontWeight: "700", color: colors.accent, textAlign: "center" },
    heading: { fontSize: 16, fontWeight: "800", marginBottom: 6 },
    line: { fontSize: 15, marginVertical: 2 },
    note: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
    warning: { fontSize: 13, color: "#8A5A00", backgroundColor: "#FFF4D6", borderRadius: 6, padding: 6, marginVertical: 6 },
    button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, justifyContent: "center", alignItems: "center" },
    attack: { backgroundColor: colors.accent },
    plain: { borderWidth: 1.5, borderColor: colors.accent },
    buttonText: { color: colors.white, fontSize: 16, fontWeight: "800" },
    plainText: { color: colors.accent, fontSize: 16, fontWeight: "800" },
    row: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
    small: { paddingHorizontal: 16, paddingVertical: 6 },
    smallText: { fontSize: 15, fontWeight: "800", color: colors.accent },
})
