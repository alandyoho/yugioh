import React, { Component } from "react"
import { StyleSheet, TouchableOpacity, View } from "react-native"
import { SafeAreaView } from "react-native-safe-area-context"
import Icon from "@expo/vector-icons/Feather"
import { connect } from "react-redux"
import { updateSelectedDeck } from "../actions"
import { setDeckToken } from "../../backend/methods"
import { colors } from "../ui/theme"
import { onDeckLoaded } from "../utils/sharedDeck"
import DeckStatsDialog from "./DeckStatsDialog"
import DeckTitle from "./DeckTitle"
import ShareDeckDialog from "./ShareDeckDialog"
import TokenPickerDialog from "./TokenPickerDialog"

// The top of the deck constructor: the deck's name, its Token picture, its stats and sharing it. It
// stays where it is while the Main, Extra and Side Deck pages are swiped below it (DeckPager).
class DeckHeader extends Component {
    state = { deck: null, open: null }
    componentDidMount() { this.stopSharing = onDeckLoaded((deck) => this.setState({ deck })) }
    componentWillUnmount() { this.stopSharing() }
    close = () => this.setState({ open: null })
    pickToken = async (token) => {
        await setDeckToken({ username: this.props.user.username, deck: this.props.selectedDeck, token })
        this.setState(s => ({ deck: { ...(s.deck || {}), token } }))
    }
    button = (open, icon, label) => (
        <TouchableOpacity onPress={() => this.setState({ open })} style={styles.icon} accessibilityRole="button" accessibilityLabel={label} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
            <Icon name={icon} size={18} color={colors.accent} />
        </TouchableOpacity>
    )
    render() {
        const { user, selectedDeck } = this.props
        const { deck, open } = this.state
        return (
            <SafeAreaView edges={["top"]}>
                <View style={styles.row}>
                    <DeckTitle username={user.username} deck={selectedDeck} onRenamed={this.props.updateSelectedDeck} />
                    {this.button("token", "hexagon", "Deck Token picture")}
                    {this.button("stats", "bar-chart-2", "Deck stats")}
                    {this.button("share", "send", "Share deck")}
                </View>
                <DeckStatsDialog visible={open === "stats"} deck={deck} name={selectedDeck} onClose={this.close} />
                {open === "token" && <TokenPickerDialog deckName={selectedDeck} current={(deck && deck.token) || null} onPick={this.pickToken} onClose={this.close} />}
                {open === "share" && <ShareDeckDialog username={user.username} deck={selectedDeck} onClose={this.close} />}
            </SafeAreaView>
        )
    }
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", paddingRight: 16, gap: 8 },
    icon: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
})

export default connect(({ user, selectedDeck }) => ({ user, selectedDeck }), { updateSelectedDeck })(DeckHeader)
