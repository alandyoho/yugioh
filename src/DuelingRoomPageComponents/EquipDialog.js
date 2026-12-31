import React, { Component } from "react"
import { View, TouchableOpacity, StyleSheet, Image, ScrollView } from "react-native"
import { DuelText as Text } from "../components/NameText"
import Modal from "../components/AppModal"
import CardPreview from "./CardPreview"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow, terminalText } from '../ui/terminal';

const CARD_BACK = require("../../assets/default_card.png")

// Choosing a monster on either side of the field: the one an Equip Spell (or a monster used as
// one) equips to, or the one a card like Rush Recklessly targets. title, question and canPick
// (side, index) => boolean adjust it; by default it's the Equip Spell picker, where any monster
// can be chosen and the card then counts for its ATK and DEF (server/shared/stats.js).
export default class EquipDialog extends Component {
    state = { preview: null }
    monsters(board, side) {
        const row = (board && board.m1) || []
        const ok = this.props.canPick || (() => true)
        return [1, 2, 3, 4, 5].filter(i => row[i] && row[i].exists && ok(side, i)).map(i => ({ index: i, card: row[i], side }))
    }
    renderRow(title, list) {
        if (!list.length) return null
        return (
            <React.Fragment>
                <Text style={styles.prompt}>{title}</Text>
                <ScrollView horizontal contentContainerStyle={styles.targets}>
                    {list.map(({ index, card, side }) => (
                        <TouchableOpacity key={side + index} onPress={() => this.props.onEquip(side, index)} onLongPress={card.set ? undefined : () => this.setState({ preview: card })} delayLongPress={350} style={styles.target}
                            accessibilityLabel={`${this.props.title ? "Choose" : "Equip to"} ${card.set ? "the face-down monster" : card.name}`}>
                            <Image source={card.set ? CARD_BACK : { uri: card.card_images[0].image_url_small }} style={[styles.targetImage, card.defensePosition && styles.sideways]} resizeMode="contain" />
                            <Text style={styles.targetName} numberOfLines={2}>{card.set ? "Face-down monster" : card.name}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </React.Fragment>
        )
    }
    render() {
        const { card, myBoard, theirBoard, opponentName, onCancel, title = "Equip", question } = this.props
        if (!card) return null
        const mine = this.monsters(myBoard, "mine")
        const theirs = this.monsters(theirBoard, "theirs")
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <DuelWindow style={styles.box}>
                        <Text style={styles.title}>{title}</Text>
                        <Text style={styles.subtitle}>{question || `Which monster does ${card.name} equip to?`}</Text>
                        {this.renderRow("Your monsters", mine)}
                        {this.renderRow(`${opponentName}'s monsters`, theirs)}
                        {!mine.length && !theirs.length && <Text style={styles.note}>{this.props.title ? "No monster on the field can be chosen." : "There are no monsters on the field to equip."}</Text>}
                        <DuelButton variant="text" title="Not now" onPress={onCancel} style={styles.small} />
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
    subtitle: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 8, color: colors.text },
    prompt: { fontSize: 14, color: colors.text, marginTop: 6, marginBottom: 6 },
    targets: { paddingVertical: 4 },
    target: { width: 92, marginRight: 8, alignItems: "center" },
    targetImage: { width: 70, height: 100 },
    sideways: { transform: [{ rotate: "90deg" }] },
    targetName: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4, color: colors.text },
    note: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
    small: { alignSelf: "center", paddingHorizontal: 16, paddingVertical: 8, marginTop: 8 },
})
