import React, { Component } from "react"
import { Animated, PanResponder, StyleSheet, TouchableOpacity, View } from "react-native"
import { FadeScaleImage } from "../ComplexComponents"

// One card's large picture, with the rest of its list to either side: swipe left or right for the
// next or previous card, or pull down to close.
//   cards, index: the list, and the card shown; onChange(index): another card was swiped to
//   locked: stay on this card for now (its quantity is being saved)
//   draw(card): another picture than the card's large one (a face-down monster, one in defense)
//   nameOf(card): what it's called aloud, when that isn't its name; hint: what swiping does, aloud
//   onClose: left out, pulling down does nothing   onPress(card): tapping the card, if anything
const PULL_TO_CLOSE = 10

// Where a swipe ends up: the next or previous card after a fifth of the width or a quick flick.
export function swipeTarget({ index, count, dx, vx, width }) {
    const step = Math.abs(dx) > width / 5 || (Math.abs(vx) > 0.3 && Math.abs(dx) > 12) ? -Math.sign(dx) : 0
    return Math.max(0, Math.min(count - 1, index + step))
}

export default class SwipeCards extends Component {
    state = { width: 0 }
    // Every card has its own place in one long row; x is how far the row is moved.
    x = new Animated.Value(0)
    componentDidUpdate(prev) {
        // Opened on another card, or the list changed: go there at once. A swipe is already on its way.
        if (this.props.index !== prev.index && this.props.index !== this.going) this.place()
    }
    componentWillUnmount() { this.x.stopAnimation() }
    place = (width = this.state.width) => {
        this.going = null
        this.x.stopAnimation()
        this.x.setValue(-this.props.index * width)
    }
    onLayout = (e) => {
        const width = e.nativeEvent.layout.width
        if (width === this.state.width) return
        this.place(width)
        this.setState({ width })
    }
    goTo = (target) => {
        this.going = target
        if (target !== this.props.index) this.props.onChange(target)
        Animated.timing(this.x, { toValue: -target * this.state.width, duration: 200, useNativeDriver: false }).start()
    }
    pan = PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => {
            // Which way it's going is known here: the distances start from zero again once it's granted.
            this.sideways = Math.abs(g.dx) >= Math.abs(g.dy)
            return Math.abs(g.dx) > 6 || (!!this.props.onClose && g.dy > 6)
        },
        onPanResponderGrant: () => {
            this.closed = false
            this.x.stopAnimation()
        },
        onPanResponderMove: (_, g) => {
            if (!this.sideways) {
                if (g.dy > PULL_TO_CLOSE && !this.closed && this.props.onClose) { this.closed = true; this.props.onClose() }
                return
            }
            if (this.props.locked) return
            const { index, cards } = this.props
            // Past either end it only gives a little.
            const end = (index === 0 && g.dx > 0) || (index === cards.length - 1 && g.dx < 0)
            this.x.setValue(-index * this.state.width + (end ? g.dx / 4 : g.dx))
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_, g) => {
            if (!this.sideways) return
            this.goTo(this.props.locked ? this.props.index : swipeTarget({ index: this.props.index, count: this.props.cards.length, dx: g.dx, vx: g.vx, width: this.state.width }))
        },
        onPanResponderTerminate: () => this.goTo(this.props.index),
    })
    picture = (card, draw) => draw ? draw(card)
        : <FadeScaleImage resizeMode={"contain"} source={{ uri: card.card_images[0].image_url }} style={styles.image} />
    render() {
        const { cards, index, draw, onPress, hint = "Swipe for the next card in the Deck", nameOf = (card) => card.name } = this.props
        const { width } = this.state
        // The neighbours are there too, so the next picture is loaded before you swipe to it.
        const shown = width ? [index - 1, index, index + 1].filter(i => i >= 0 && i < cards.length) : []
        return (
            <View {...this.pan.panHandlers} onLayout={this.onLayout} style={styles.window}
                accessible accessibilityRole="adjustable" accessibilityLabel={cards[index] ? nameOf(cards[index]) : undefined}
                accessibilityHint={hint}
                accessibilityActions={[{ name: "increment" }, { name: "decrement" }, ...(onPress ? [{ name: "activate" }] : [])]}
                onAccessibilityAction={(e) => e.nativeEvent.actionName === "activate" ? onPress && onPress(cards[index]) : this.goTo(Math.max(0, Math.min(cards.length - 1, index + (e.nativeEvent.actionName === "increment" ? 1 : -1))))}>
                <Animated.View style={[styles.row, { transform: [{ translateX: this.x }] }]}>
                    {shown.map(i => (
                        <View key={`${cards[i].id}-${i}`} pointerEvents={onPress ? "auto" : "none"} style={[styles.card, { left: i * width, width }]}>
                            {onPress
                                ? <TouchableOpacity activeOpacity={0.9} onPress={() => onPress(cards[i])} style={styles.touch}>{this.picture(cards[i], draw)}</TouchableOpacity>
                                : this.picture(cards[i], draw)}
                        </View>
                    ))}
                </Animated.View>
            </View>
        )
    }
}

const styles = StyleSheet.create({
    window: { flex: 1, alignSelf: "stretch", overflow: "hidden" },
    row: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
    card: { position: "absolute", top: 0, bottom: 0 },
    image: { flex: 1, width: "100%" },
    touch: { flex: 1 },
})
