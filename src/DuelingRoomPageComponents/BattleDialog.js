import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Image } from "react-native"
import { DuelText as Text } from "../components/NameText"
import Modal from "../components/AppModal"
import CardPreview from "./CardPreview"
import SwipeCards from "../components/SwipeCards"
import Icon from "@expo/vector-icons/Feather"
import { resolveBattle, describeBattle, atkOf, defOf } from "../utils/battle"
import { describeChanges } from "../../server/shared/stats"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

const CARD_BACK = require("../../assets/default_card.png")

// Declaring an attack: swipe between their monsters and see what should happen with each. The
// defender then decides whether it resolves (AttackResponse).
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
        // Left to right as you see them: their side of the board is drawn upside down.
        return [5, 4, 3, 2, 1].filter(i => row[i] && row[i].exists).map(i => ({ index: i, card: row[i] }))
    }
    // The monster shown: the one swiped to, or at first the leftmost one that can be attacked.
    shown(targets) {
        return targets.find(t => t.index === this.state.targetIndex) || targets.find(t => !this.cantBeAttacked(t.index)) || targets[0] || null
    }
    cantBeAttacked = (index) => this.problems(index).some(p => /can't be attacked/.test(p))
    choose = (index) => this.setState({ targetIndex: index, direct: false })
    targetIndex = () => {
        const shown = this.state.direct ? null : this.shown(this.targets())
        return shown ? shown.index : null
    }
    problems = (targetIndex) => (this.props.problemsFor ? this.props.problemsFor(targetIndex) : [])
    attack = () => this.props.onAttack(this.targetIndex())

    // Their monsters one at a time, large: swipe to the next one and the result below changes with it.
    renderTargets(targets, shown) {
        const at = targets.indexOf(shown)
        return (
            <React.Fragment>
                <View style={styles.targets}>
                    <SwipeCards cards={targets.map(t => t.card)} index={at} onChange={(i) => this.choose(targets[i].index)}
                        draw={this.drawTarget} nameOf={(card) => card.set ? "Face-down monster" : card.name} hint="Swipe for their next monster"
                        onPress={(card) => { if (!card.set) this.setState({ preview: card }) }} />
                </View>
                {targets.length > 1 && <View style={styles.steps}>
                    {this.renderStep("chevron-left", "Previous monster", targets[at - 1])}
                    <Text style={styles.position}>{`${at + 1} of ${targets.length} · Swipe to choose`}</Text>
                    {this.renderStep("chevron-right", "Next monster", targets[at + 1])}
                </View>}
            </React.Fragment>
        )
    }
    renderStep(icon, label, to) {
        return (
            <TouchableOpacity disabled={!to} onPress={() => this.choose(to.index)} style={[styles.step, !to && styles.stepOff]} accessibilityRole="button" accessibilityLabel={label}
                accessibilityState={{ disabled: !to }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Icon name={icon} size={24} color={colors.accent} />
            </TouchableOpacity>
        )
    }
    // One in Defense Position lies on its side, and a face-down one is only a card back.
    drawTarget = (card) => (
        <View style={styles.targetArea}>
            <Image source={card.set ? CARD_BACK : { uri: card.card_images[0].image_url || card.card_images[0].image_url_small }}
                style={[styles.targetImage, card.defensePosition && styles.sideways]} resizeMode="contain" />
        </View>
    )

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
                {this.problems(target ? this.targetIndex() : null).map(p => <Text key={p} style={styles.warning}>{p}</Text>)}
                <Text style={styles.note}>{opponentName} can respond before it resolves.</Text>
            </React.Fragment>
        )
    }

    render() {
        const { attacker, alreadyAttacked, onCancel } = this.props
        if (!attacker) return null
        const targets = this.targets()
        const { direct } = this.state
        const shown = direct ? null : this.shown(targets)
        const targetIndex = shown ? shown.index : null
        const ready = direct || !!shown
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>Battle</Text>
                        <Text style={styles.attacker}>{attacker.name} · ATK {atkOf(attacker)}</Text>
                        {(attacker.statChanges || []).length > 0 && <Text style={styles.changes}>{`Includes ${describeChanges(attacker.statChanges)}`}</Text>}
                        {alreadyAttacked && <Text style={styles.warning}>{attacker.name} has already attacked this turn.</Text>}
                        {shown && this.renderTargets(targets, shown)}
                        {ready && <View style={shown && styles.result}>{this.renderPreview(shown ? shown.card : null)}</View>}
                        {ready && <DuelButton variant="primary" title={this.problems(targetIndex).length ? "Declare Attack Anyway" : "Declare Attack"} onPress={this.attack} style={styles.button} />}
                        {shown && <TouchableOpacity onPress={() => this.setState({ direct: true, targetIndex: null })} accessibilityRole="button">
                            <Text style={styles.link}>{this.props.attacksDirectly ? `Attack directly (${attacker.name} can)` : "Attack directly anyway (a card lets it)"}</Text>
                        </TouchableOpacity>}
                        <View style={styles.row}>
                            {direct && targets.length > 0 && <DuelButton variant="text" title="Back" onPress={() => this.setState({ targetIndex: null, direct: false })} style={styles.small} />}
                            <DuelButton variant="text" title="Cancel" onPress={onCancel} style={styles.small} />
                        </View>
                    </DuelWindow>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 400, padding: 16 },
    title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
    attacker: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 8, color: colors.text },
    changes: { fontSize: 12, color: colors.success, marginTop: -6, marginBottom: 8 },
    targets: { height: 236 },
    targetArea: { flex: 1, alignItems: "center", justifyContent: "center" },
    targetImage: { width: 158, height: 230 },
    steps: { flexDirection: "row", alignItems: "center", justifyContent: "center", marginTop: 6 },
    step: { paddingHorizontal: 10 },
    stepOff: { opacity: 0.25 },
    position: { fontSize: 13, color: colors.textMuted },
    // Tall enough for most results, so the button stays put from one monster to the next.
    result: { minHeight: 118, marginTop: 8 },
    sideways: { transform: [{ rotate: "90deg" }] },
    link: { marginTop: 12, fontSize: 14, fontWeight: "700", color: colors.accent, textAlign: "center" },
    heading: { fontSize: 16, fontWeight: "800", marginBottom: 6, color: colors.text },
    line: { fontSize: 15, marginVertical: 2, color: colors.text },
    note: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
    warning: { fontSize: 13, color: colors.warning, backgroundColor: colors.warningSoft, borderRadius: 4, padding: 6, marginVertical: 6 },
    button: { marginTop: 10 },
    row: { flexDirection: "row", justifyContent: "center", marginTop: 8 },
    small: { paddingHorizontal: 16, paddingVertical: 6 },
})
