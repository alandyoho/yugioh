import React, { Component } from 'react';
import { TouchableOpacity, View, StyleSheet, Text, ActivityIndicator, PanResponder } from "react-native"
import Alert from "./components/duelAlert"
import { FadeScaleImage } from './ComplexComponents';
import { limitOf, statusOf } from '../server/shared/banlist';
import { colors, radius, type } from './ui/theme';


class ExaminePopupContent extends Component {
    constructor() {
        super()
        this.state = { savingQuantity: null }
        this._panResponder = PanResponder.create({
            // Ask to be the responder:
            onStartShouldSetPanResponder: (evt, gestureState) => true,
            onStartShouldSetPanResponderCapture: (evt, gestureState) => true,
            onMoveShouldSetPanResponder: (evt, gestureState) => true,
            onMoveShouldSetPanResponderCapture: (evt, gestureState) => true,

            onPanResponderGrant: (evt, gestureState) => {
                // The gesture has started. Show visual feedback so the user knows
                // what is happening!
                // gestureState.d{x,y} will be set to zero now
            },
            onPanResponderMove: (evt, gestureState) => {
                if (gestureState.dy > 10) this.props.dismissExaminePopup()
                // The most recent move distance is gestureState.move{X,Y}
                // The accumulated gesture distance since becoming responder is
                // gestureState.d{x,y}
            },
            onPanResponderTerminationRequest: (evt, gestureState) => true,
            onPanResponderRelease: (evt, gestureState) => {
                // The user has released all touches while this view is the
                // responder. This typically means a gesture has succeeded
            },
            onPanResponderTerminate: (evt, gestureState) => {
                // Another component has become the responder, so this gesture
                // should be cancelled
            },
            onShouldBlockNativeResponder: (evt, gestureState) => {
                // Returns whether this component should block native components from becoming the JS
                // responder. Returns true by default. Is currently only supported on android.
                return true;
            },
        });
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
        const maxQuant = limitOf(card)
        const status = statusOf(card)
        const saving = this.state.savingQuantity
        return (
            <View style={styles.container}>
                <View {...this._panResponder.panHandlers} style={styles.imageArea}>
                    <View style={styles.grabber} />
                    <FadeScaleImage resizeMode={"contain"} source={{ uri: card.card_images[0].image_url }} style={styles.image} />
                </View>
                <View style={styles.footer}>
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
    image: {
        flex: 1,
        width: "100%",
    },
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