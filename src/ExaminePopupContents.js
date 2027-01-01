import React, { Component } from 'react';
import { TouchableOpacity, View, StyleSheet, Text, ActivityIndicator } from "react-native"
import Alert from "./components/duelAlert"
import SwipeCards from './components/SwipeCards';
import { limitOf, statusOf } from '../server/shared/banlist';
import { colors, radius, type } from './ui/theme';


class ExaminePopupContent extends Component {
    constructor() {
        super()
        this.state = { savingQuantity: null }
    }
    // One quantity change at a time: the tapped number shows a spinner until the deck is saved.
    setQuantity = async (value) => {
        const selectedCard = this.props.selectedCard
        if (this.savingQuantity || value == selectedCard.quantity) return
        this.savingQuantity = true
        this.setState({ savingQuantity: value })
        try {
            await this.props.updateCardQuantity({ value, card: selectedCard, username: this.props.user.username, deck: this.props.selectedDeck })
            selectedCard.quantity = value
        } catch (err) {
            Alert.alert("Couldn't change the quantity", "Check your connection and try again.")
        } finally {
            this.savingQuantity = false
            this.setState({ savingQuantity: null })
        }
    }
    render() {
        const card = this.props.selectedCard
        if (!card) return null
        // elsewhere: copies in the deck's other parts. moves: [{ title, onPress }], to another part.
        const { elsewhere = 0, moves = [], where = "in this deck" } = this.props
        // cards: the deck's cards in the order they're shown, to swipe through.
        const at = (this.props.cards || []).findIndex((c) => c.id === card.id)
        const list = at < 0 ? [card] : this.props.cards
        const index = Math.max(0, at)
        const maxQuant = limitOf(card)
        const status = statusOf(card)
        const saving = this.state.savingQuantity
        return (
            <View style={styles.container}>
                <View style={styles.imageArea}>
                    <View style={styles.grabber} />
                    <SwipeCards cards={list} index={index} locked={saving !== null} onChange={(i) => this.props.onSelect(list[i])} onClose={this.props.dismissExaminePopup} />
                </View>
                <View style={styles.footer}>
                    {list.length > 1 ? <Text style={styles.position}>{`${index + 1} of ${list.length}`}</Text> : null}
                    <Text style={styles.heading} numberOfLines={1} adjustsFontSizeToFit>{card.name}</Text>
                    {status ?
                        <View style={[styles.badge, { backgroundColor: maxQuant === 0 ? colors.danger : colors.warning }]}>
                            <Text style={styles.badgeText}>{maxQuant === 0 ? "Forbidden: remove it to use this deck" : `${status}: at most ${maxQuant}`}</Text>
                        </View> :
                        <Text style={styles.hint}>{`Copies ${where}`}</Text>}
                    <View style={styles.segments}>
                        {[1, 2, 3].map((item, index) => {
                            const allowed = item <= maxQuant - elsewhere
                            const selected = item == card.quantity
                            return (
                                <TouchableOpacity
                                    key={item}
                                    disabled={!allowed || saving !== null}
                                    onPress={() => this.setQuantity(item)}
                                    style={[styles.segment, index > 0 && styles.segmentDivider, selected && styles.segmentSelected, saving !== null && saving !== item && { opacity: 0.5 }]}>
                                    {saving === item ?
                                        <ActivityIndicator color={selected ? colors.onAccent : ACCENT} /> :
                                        <Text style={[styles.segmentText, selected && { color: colors.onAccent }, !allowed && { color: colors.textFaint, opacity: 0.5 }]}>{item}</Text>}
                                </TouchableOpacity>
                            )
                        })}
                    </View>
                    {moves.map(({ title, onPress }) => (
                        <TouchableOpacity key={title} disabled={saving !== null} onPress={onPress} style={styles.move} accessibilityRole="button">
                            <Text style={styles.moveText}>{title}</Text>
                        </TouchableOpacity>
                    ))}
                </View>
            </View>
        )
    }
}

const ACCENT = colors.accent

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    imageArea: {
        flex: 1,
        alignItems: "center",
        paddingTop: 8,
    },
    grabber: {
        width: 40,
        height: 5,
        borderRadius: 3,
        backgroundColor: colors.border,
        marginBottom: 10,
    },
    position: { fontSize: 12, color: colors.textFaint, marginBottom: 4 },
    footer: {
        alignItems: "center",
        paddingTop: 14,
        paddingBottom: 24,
    },
    heading: {
        ...StyleSheet.flatten(type.heading),
        paddingHorizontal: 12,
    },
    hint: {
        fontSize: 12,
        color: colors.textMuted,
        marginTop: 4,
    },
    badge: {
        marginTop: 6,
        paddingVertical: 4,
        paddingHorizontal: 10,
        borderRadius: 12,
    },
    badgeText: {
        color: colors.onAccent,
        fontSize: 12,
        fontWeight: "700",
    },
    segments: {
        flexDirection: "row",
        width: "80%",
        height: 48,
        marginTop: 14,
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: "hidden",
    },
    segment: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    move: { width: "80%", height: 44, marginTop: 12, borderRadius: radius.control, borderWidth: 1, borderColor: ACCENT, alignItems: "center", justifyContent: "center" },
    moveText: { fontSize: 15, fontWeight: "700", color: ACCENT },
    segmentDivider: {
        borderLeftWidth: StyleSheet.hairlineWidth,
        borderLeftColor: colors.border,
    },
    segmentSelected: {
        backgroundColor: ACCENT,
    },
    segmentText: {
        fontSize: 20,
        fontWeight: "700",
        color: colors.text,
    },
})

export default ExaminePopupContent