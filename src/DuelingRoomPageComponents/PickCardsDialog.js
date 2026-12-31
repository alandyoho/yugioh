import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Image, ScrollView } from "react-native"
import { DuelText as Text } from "../components/NameText"
import Modal from "../components/AppModal"
import CardPreview from "./CardPreview"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

const CARD_BACK = require("../../assets/default_card.png")

// Choosing several cards from rows of cards: the Tributes for a Ritual Summon (from the hand and
// the field), or the cards to discard down to the hand size limit.
//   sections: [{ title, items: [{ key, card }] }]   chosen: [key]   onToggle(key)
//   status: a line under the rows, e.g. "Levels chosen: 6 of 8 or more"; ready colours it.
//   confirmTitle / onConfirm (confirmDisabled greys it out), onCancel (cancelTitle), and an optional otherAction { title, onPress }.
export default class PickCardsDialog extends Component {
    state = { preview: null }
    render() {
        const { title, subtitle, sections = [], chosen = [], onToggle, status, ready, confirmTitle, confirmDisabled = false, emptyText = "There are no cards to choose.", onConfirm, onCancel, cancelTitle = "Cancel", otherAction } = this.props
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{title}</Text>
                        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
                        <ScrollView style={{ maxHeight: 420 }}>
                            {sections.filter(s => s.items.length).map(section => (
                                <React.Fragment key={section.title}>
                                    <Text style={styles.prompt}>{section.title}</Text>
                                    <View style={styles.grid}>
                                        {section.items.map(({ key, card, note }) => {
                                            const on = chosen.includes(key)
                                            return (
                                                <TouchableOpacity key={key} onPress={() => onToggle(key)} onLongPress={card.set ? undefined : () => this.setState({ preview: card })} delayLongPress={350} style={styles.item}
                                                    accessibilityLabel={`${on ? "Unchoose" : "Choose"} ${card.set ? "the face-down monster" : card.name}`}>
                                                    <View style={[styles.frame, on && styles.frameOn]}>
                                                        <Image source={card.set ? CARD_BACK : { uri: card.card_images[0].image_url_small }} style={styles.image} resizeMode="contain" />
                                                        {on && <View style={styles.check}><Text style={styles.checkText}>✓</Text></View>}
                                                    </View>
                                                    <Text style={styles.name} numberOfLines={2}>{card.name}</Text>
                                                    {!!note && <Text style={styles.note}>{note}</Text>}
                                                </TouchableOpacity>
                                            )
                                        })}
                                    </View>
                                </React.Fragment>
                            ))}
                            {!sections.some(s => s.items.length) && <Text style={styles.empty}>{emptyText}</Text>}
                        </ScrollView>
                        {!!status && <Text style={[styles.status, ready && styles.statusReady]}>{status}</Text>}
                        <View style={styles.buttons}>
                            <DuelButton variant="text" title={cancelTitle} onPress={onCancel} style={{ flex: 1 }} />
                            <DuelButton title={confirmTitle} disabled={confirmDisabled} onPress={onConfirm} style={{ flex: 1.4 }} />
                        </View>
                        {!!otherAction && <DuelButton variant="text" size="small" title={otherAction.title} onPress={otherAction.onPress} style={{ alignSelf: "center", marginTop: 4 }} />}
                    </DuelWindow>
                    <CardPreview card={this.state.preview} onClose={() => this.setState({ preview: null })} />
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "92%", maxWidth: 420, padding: 16 },
    title: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: "800", color: colors.text },
    subtitle: { fontSize: 15, fontWeight: "700", color: colors.text, marginTop: 2 },
    prompt: { fontSize: 14, color: colors.text, marginTop: 10, marginBottom: 6 },
    grid: { flexDirection: "row", flexWrap: "wrap" },
    item: { width: "25%", alignItems: "center", marginBottom: 8 },
    frame: { borderRadius: 6, borderWidth: 3, borderColor: "transparent", padding: 1 },
    frameOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
    image: { width: 60, height: 87 },
    check: { position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: colors.surface },
    checkText: { color: colors.onAccent, fontSize: 12, fontWeight: "800" },
    name: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4, color: colors.text },
    note: { fontSize: 11, color: colors.textMuted },
    empty: { fontSize: 13, color: colors.textMuted, marginTop: 8 },
    status: { fontSize: 14, fontWeight: "700", color: colors.text, marginTop: 10, textAlign: "center" },
    statusReady: { color: colors.success },
    buttons: { flexDirection: "row", gap: 10, marginTop: 12 },
})
