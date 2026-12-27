import React, { Component } from "react"
import { View, StyleSheet } from "react-native"
import { portal } from "../components/Portal"

// A pop-up drawn above the whole app (through the app's portal, components/Portal.js), instead of
// in its own iOS window (<Modal>). On iOS, closing a window also closes any window opened on top
// of it, without React being told: a question opened over the card reveal vanished for good when
// the reveal was closed. The questions that open by themselves (the opponent's attack, activation
// or Summon, the Damage Step, the card reveal) are drawn this way, so nothing can close them but
// the app.
export default class ScreenOverlay extends Component {
    layer() {
        return (
            <View style={styles.layer} accessibilityViewIsModal testID="screen-overlay">
                {this.props.children}
            </View>
        )
    }
    componentDidMount() {
        this.key = portal.add(this.layer())
    }
    componentDidUpdate() {
        portal.update(this.key, this.layer())
    }
    componentWillUnmount() {
        portal.remove(this.key)
    }
    render() {
        return null
    }
}

const styles = StyleSheet.create({
    layer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1000, elevation: 1000 },
})
