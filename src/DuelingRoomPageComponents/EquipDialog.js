import React, { Component } from "react"
import { View, Text, Modal, TouchableOpacity, StyleSheet, Image, ScrollView } from "react-native"

const CARD_BACK = require("../../assets/default_card.png")

// Choosing the monster an Equip Spell (or a monster used as one) equips to: any monster on
// either side of the field. The card then counts for that monster's ATK and DEF
// (server/shared/stats.js), and goes to the graveyard when that monster leaves the field.
export default class EquipDialog extends Component {
    monsters(board, side) {
        const row = (board && board.m1) || []
        return [1, 2, 3, 4, 5].filter(i => row[i] && row[i].exists).map(i => ({ index: i, card: row[i], side }))
    }
    renderRow(title, list) {
        if (!list.length) return null
        return (
            <React.Fragment>
                <Text style={styles.prompt}>{title}</Text>
                <ScrollView horizontal contentContainerStyle={styles.targets}>
                    {list.map(({ index, card, side }) => (
                        <TouchableOpacity key={side + index} onPress={() => this.props.onEquip(side, index)} style={styles.target}
                            accessibilityLabel={`Equip to ${card.set ? "the face-down monster" : card.name}`}>
                            <Image source={card.set ? CARD_BACK : { uri: card.card_images[0].image_url_small }} style={[styles.targetImage, card.defensePosition && styles.sideways]} resizeMode="contain" />
                            <Text style={styles.targetName} numberOfLines={2}>{card.set ? "Face-down monster" : card.name}</Text>
                        </TouchableOpacity>
                    ))}
                </ScrollView>
            </React.Fragment>
        )
    }
    render() {
        const { card, myBoard, theirBoard, opponentName, onCancel } = this.props
        if (!card) return null
        const mine = this.monsters(myBoard, "mine")
        const theirs = this.monsters(theirBoard, "theirs")
        return (
            <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
                <View style={styles.dim}>
                    <View style={styles.box}>
                        <Text style={styles.title}>Equip</Text>
                        <Text style={styles.subtitle}>{`Which monster does ${card.name} equip to?`}</Text>
                        {this.renderRow("Your monsters", mine)}
                        {this.renderRow(`${opponentName}'s monsters`, theirs)}
                        {!mine.length && !theirs.length && <Text style={styles.note}>There are no monsters on the field to equip.</Text>}
                        <TouchableOpacity onPress={onCancel} style={styles.small}>
                            <Text style={styles.smallText}>Not now</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        )
    }
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center" },
    box: { width: "90%", maxWidth: 400, backgroundColor: "#FFF", borderRadius: 14, padding: 16 },
    title: { fontSize: 22, fontWeight: "900", color: "#1B5E20" },
    subtitle: { fontSize: 15, fontWeight: "700", marginTop: 2, marginBottom: 8 },
    prompt: { fontSize: 14, color: "#333", marginTop: 6, marginBottom: 6 },
    targets: { paddingVertical: 4 },
    target: { width: 92, marginRight: 8, alignItems: "center" },
    targetImage: { width: 70, height: 100 },
    sideways: { transform: [{ rotate: "90deg" }] },
    targetName: { fontSize: 11, fontWeight: "700", textAlign: "center", marginTop: 4 },
    note: { fontSize: 13, color: "#555", marginTop: 6 },
    small: { alignSelf: "center", paddingHorizontal: 16, paddingVertical: 8, marginTop: 8 },
    smallText: { fontSize: 15, fontWeight: "600", color: "#555" },
})
