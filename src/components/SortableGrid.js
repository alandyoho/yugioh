import React, { Component } from "react"
import { View, Animated, PanResponder } from "react-native"

// A grid whose items can be dragged into a new order while `enabled` is on.
//
// Hold an item for a moment, then move it: the others slide aside to make room, and letting
// go settles it in its new place and calls onReorder with the items in their new order. The
// short hold leaves quick swipes to the list around it, so the screen still scrolls, and
// onDragStart and onDragEnd let that list stop scrolling while an item is being dragged.
// Buttons inside an item, like a card's delete button, still get their taps: the grid only
// answers touches that nothing inside the item took.
const HOLD_MS = 220

export default class SortableGrid extends Component {
    static defaultProps = { columns: 6, enabled: false, keyOf: (item) => String(item.id) }

    constructor(props) {
        super(props)
        this.positions = new Map()  // key -> Animated.ValueXY
        this.scales = new Map()     // key -> Animated.Value
        this.responders = new Map() // key -> PanResponder
        this.order = []             // keys, in the order shown
        this.state = { active: null }
        this.sync(props.items)
    }

    componentDidUpdate(prevProps) {
        const keys = this.props.items.map(this.props.keyOf).join("|")
        const before = prevProps.items.map(this.props.keyOf).join("|")
        if (keys !== before || prevProps.cellWidth !== this.props.cellWidth) {
            if (!this.dragging) this.sync(this.props.items)
        }
        if (prevProps.enabled && !this.props.enabled) this.cancel()
    }

    componentWillUnmount() {
        clearTimeout(this.holdTimer)
    }

    slot(index) {
        const { columns, cellWidth, cellHeight } = this.props
        return { x: (index % columns) * cellWidth, y: Math.floor(index / columns) * cellHeight }
    }

    // Puts every item where the list says it goes, keeping the animated values of items it had.
    sync(items) {
        this.order = items.map(this.props.keyOf)
        this.order.forEach((key, i) => {
            const at = this.slot(i)
            if (!this.positions.has(key)) {
                this.positions.set(key, new Animated.ValueXY(at))
                this.scales.set(key, new Animated.Value(1))
            } else {
                this.positions.get(key).setValue(at)
            }
        })
    }

    responderFor(key) {
        if (this.responders.has(key)) return this.responders.get(key)
        const responder = PanResponder.create({
            onStartShouldSetPanResponder: () => this.props.enabled,
            onMoveShouldSetPanResponder: () => false,
            // Once a drag has started the list must not take the touch back to scroll.
            onPanResponderTerminationRequest: () => !this.dragging,
            onPanResponderGrant: () => {
                clearTimeout(this.holdTimer)
                this.holdTimer = setTimeout(() => this.begin(key), HOLD_MS)
            },
            onPanResponderMove: (e, g) => {
                if (!this.dragging) {
                    // Moving before the hold is up is a swipe, not a drag.
                    if (Math.abs(g.dx) + Math.abs(g.dy) > 8) clearTimeout(this.holdTimer)
                    return
                }
                this.move(key, g)
            },
            onPanResponderRelease: () => this.end(key),
            onPanResponderTerminate: () => this.end(key),
        })
        this.responders.set(key, responder)
        return responder
    }

    begin(key) {
        if (!this.props.enabled) return
        this.dragging = true
        this.startIndex = this.order.indexOf(key)
        this.origin = this.slot(this.startIndex)
        this.setState({ active: key })
        Animated.spring(this.scales.get(key), { toValue: 1.15, useNativeDriver: false, friction: 6 }).start()
        this.props.onDragStart && this.props.onDragStart()
    }

    move(key, g) {
        const { columns, cellWidth, cellHeight } = this.props
        const x = this.origin.x + g.dx
        const y = this.origin.y + g.dy
        this.positions.get(key).setValue({ x, y })
        const count = this.order.length
        const rows = Math.ceil(count / columns)
        const col = Math.max(0, Math.min(columns - 1, Math.round(x / cellWidth)))
        const row = Math.max(0, Math.min(rows - 1, Math.round(y / cellHeight)))
        const target = Math.min(count - 1, row * columns + col)
        const from = this.order.indexOf(key)
        if (target === from) return
        this.order.splice(from, 1)
        this.order.splice(target, 0, key)
        // Slide the others into their new places; the dragged one stays under the finger.
        this.order.forEach((k, i) => {
            if (k !== key) Animated.spring(this.positions.get(k), { toValue: this.slot(i), useNativeDriver: false, friction: 7 }).start()
        })
    }

    end(key) {
        clearTimeout(this.holdTimer)
        if (!this.dragging) return
        this.dragging = false
        const index = this.order.indexOf(key)
        Animated.parallel([
            Animated.spring(this.positions.get(key), { toValue: this.slot(index), useNativeDriver: false, friction: 7 }),
            Animated.spring(this.scales.get(key), { toValue: 1, useNativeDriver: false, friction: 6 }),
        ]).start(() => this.setState({ active: null }))
        this.props.onDragEnd && this.props.onDragEnd()
        if (index !== this.startIndex && this.props.onReorder) {
            const byKey = new Map(this.props.items.map(item => [this.props.keyOf(item), item]))
            this.props.onReorder(this.order.map(k => byKey.get(k)).filter(Boolean))
        }
    }

    // Edit mode was switched off mid-drag: put everything back where the list has it.
    cancel() {
        clearTimeout(this.holdTimer)
        if (this.dragging) {
            this.dragging = false
            this.props.onDragEnd && this.props.onDragEnd()
        }
        this.sync(this.props.items)
        this.scales.forEach(v => v.setValue(1))
        if (this.state.active) this.setState({ active: null })
    }

    render() {
        const { items, columns, cellWidth, cellHeight, renderItem, keyOf, enabled } = this.props
        const rows = Math.ceil(items.length / columns)
        return (
            <View style={{ width: columns * cellWidth, height: rows * cellHeight }}>
                {items.map((item, index) => {
                    const key = keyOf(item)
                    if (!this.positions.has(key)) {
                        this.positions.set(key, new Animated.ValueXY(this.slot(index)))
                        this.scales.set(key, new Animated.Value(1))
                    }
                    const position = this.positions.get(key)
                    return (
                        <Animated.View
                            key={key}
                            {...(enabled ? this.responderFor(key).panHandlers : {})}
                            style={{
                                position: "absolute", left: 0, top: 0, width: cellWidth, height: cellHeight,
                                zIndex: this.state.active === key ? 10 : 1,
                                transform: [{ translateX: position.x }, { translateY: position.y }, { scale: this.scales.get(key) }],
                            }}
                        >
                            {renderItem(item)}
                        </Animated.View>
                    )
                })}
            </View>
        )
    }
}
