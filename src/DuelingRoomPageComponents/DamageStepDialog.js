import React, { useState } from "react"
import { View, TouchableOpacity, StyleSheet, Dimensions, ScrollView, Image } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import CardPreview from "./CardPreview"
import { resolveBattle, atkOf, defOf } from "../utils/battle"
import { applyModifiers } from "../../server/shared/attack-responses"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

// The attacking player's turn in the Damage Step (room.duel.pendingAttack.status "damageStep"):
// the defender has answered, and before damage is worked out the attacker can use a card like
// Honest, Battle Fusion or Rush Recklessness (server/shared/battle-tricks.js). Only shown when
// they have one. "Go to damage" works the battle out.

const imageOf = (card) => (card.card_images && card.card_images[0] && card.card_images[0].image_url_small) || card.image_url_small || null

function resultLines(attacker, target, defenderName, context, modifiers) {
    const r = applyModifiers(resolveBattle(attacker, target, context), modifiers || {})
    const lines = []
    if (r.targetDestroyed) lines.push(`Their ${target.name} is destroyed.`)
    if (r.attackerDestroyed) lines.push(`Your ${attacker.name} is destroyed.`)
    if (r.damageToDefender) lines.push(`${defenderName} takes ${r.damageToDefender} damage.`)
    if (r.damageToAttacker) lines.push(`You take ${r.damageToAttacker} damage.`)
    if (!lines.length) lines.push("Neither monster is destroyed and no damage is dealt.")
    return lines
}

const changeText = (card) => (card && card.battleChanges && card.battleChanges.length
    ? card.battleChanges.map(c => `${c.atk > 0 ? "+" : "−"}${Math.abs(c.atk)} ATK (${c.name})`).join(", ") : "")

export default function DamageStepDialog({ attacker, target, defenderName, context, modifiers, options = [], busy, onUse, onDamage, onMinimize }) {
    const [preview, setPreview] = useState(null)
    if (!attacker || !target) return null
    const extra = [changeText(attacker), changeText(target)].filter(Boolean).join(" · ")
    return (
        <ScreenOverlay>
            <View style={styles.dim}>
                <DuelWindow style={styles.box}>
                    <Text style={styles.title}>Damage Step</Text>
                    <Text style={styles.heading}>
                        Your {attacker.name} (ATK {atkOf(attacker)}) vs. {target.name} ({target.defensePosition ? `DEF ${defOf(target)}` : `ATK ${atkOf(target)}`})
                    </Text>
                    {!!extra && <Text style={styles.sub}>Counted for this battle: {extra}</Text>}
                    <Text style={styles.sub}>{defenderName} didn't stop the attack. If you go to damage now:</Text>
                    {resultLines(attacker, target, defenderName, context, modifiers).map((line, i) => <Text key={i} style={styles.line}>{line}</Text>)}
                    <Text style={styles.listTitle}>Cards you could use</Text>
                    <ScrollView style={styles.list}>
                        {options.map(option => (
                            <TouchableOpacity key={option.key} disabled={busy} onPress={() => onUse(option)} onLongPress={() => setPreview(option.card)} delayLongPress={350} style={[styles.option, busy && styles.off]}
                                accessibilityLabel={`Use ${option.card.name}`}>
                                {imageOf(option.card) ? <Image source={{ uri: imageOf(option.card) }} style={styles.thumb} /> : <View style={styles.thumb} />}
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.optionName}>{option.card.name}</Text>
                                    <Text style={styles.optionWhere}>{option.note} · done for you</Text>
                                    <Text style={styles.optionText} numberOfLines={2}>{option.trick.text}</Text>
                                </View>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                    <DuelButton title="Go to damage" icon="zap" loading={busy} disabled={busy} onPress={onDamage} style={{ marginTop: 10 }} />
                    {onMinimize ? <DuelButton variant="text" title="View the Board" disabled={busy} onPress={onMinimize} style={{ marginTop: 10 }} /> : null}
                </DuelWindow>
                <CardPreview card={preview} onClose={() => setPreview(null)} />
            </View>
        </ScreenOverlay>
    )
}

const styles = {
    get list() { return { maxHeight: Dimensions.get("window").height * 0.32 } },
    ...StyleSheet.create({
        dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
        box: { width: "90%", maxWidth: 400, padding: 16 },
        title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
        heading: { fontSize: 16, fontWeight: "800", marginTop: 4, marginBottom: 6, color: colors.text },
        sub: { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
        line: { fontSize: 15, marginVertical: 2, color: colors.text },
        listTitle: { fontSize: 14, fontWeight: "800", marginTop: 10, marginBottom: 4, color: colors.text },
        option: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 6, marginBottom: 6 },
        off: { opacity: 0.5 },
        thumb: { width: 40, height: 58, marginRight: 8, backgroundColor: colors.surfaceAlt, borderRadius: 3 },
        optionName: { fontSize: 15, fontWeight: "800", color: colors.text },
        optionWhere: { fontSize: 12, color: colors.accent, fontWeight: "700" },
        optionText: { fontSize: 12, color: colors.textMuted },
    }),
}
