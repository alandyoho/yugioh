import Icon from '@expo/vector-icons/Feather'
import React, { Component } from "react"
import { StyleSheet, View, Dimensions, FlatList, Text, TouchableOpacity, Image, Alert, ActivityIndicator } from 'react-native';
import Button from '../components/PlainButton';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from '../components/Dialog';
import { TextInput } from "react-native-gesture-handler";
import { updateMainDeckInfo, retrieveDeckInfo, retrieveCardsFromDeck, deleteDeck, hostDuel, joinDuel, sendDuelInvite } from "../../backend/methods"
import { deckProblems, LIST_NAME } from "../../server/shared/banlist"
import { colors } from '../ui/theme';

export default class DeckSelectPopup extends Component {
    constructor(props) {
        super(props)
        this.state = {
            visible: false,
            dialogVisible: false,
            deckName: "",
            decks: [],
            // Each deck's problems under the 2014 rules, by name (missing until it has been checked).
            problems: {},
            checking: null,
            // For a room you open: "duel", or "match" (best two out of three).
            format: "duel",
        }
    }
    async componentDidMount() {
        await this.refreshDeckInfo()
    }
    refreshDeckInfo = async () => {
        const { username } = this.props.user
        const { decks } = await retrieveDeckInfo(username)
        this.setState({ decks })
        const problems = {}
        await Promise.all((decks || []).map(async (deck) => {
            try { problems[deck] = deckProblems(await retrieveCardsFromDeck({ username, deck })) } catch (err) { /* checked again when chosen */ }
        }))
        this.setState({ problems })
    }

    onPressItem = async (deck) => {
        // Only a deck that follows the 2014 rules can be used: check it before opening the room.
        // (The server checks again when it deals the Deck.)
        if (this.state.checking) return
        this.setState({ checking: deck })
        let problems
        try {
            problems = deckProblems(await retrieveCardsFromDeck({ username: this.props.user.username, deck }))
        } catch (err) {
            this.setState({ checking: null })
            return Alert.alert("Couldn't open that deck", "Check your connection and try again.")
        }
        this.setState({ checking: null, problems: { ...this.state.problems, [deck]: problems } })
        if (problems.length) {
            return Alert.alert(`"${deck}" can't be used yet`, `Under the ${LIST_NAME}:\n\n${problems.map((p) => `• ${p}`).join("\n")}\n\nFix it in the Deck Builder, or choose another deck.`)
        }
        this.props.resetState()
        // The room and your hosting flag are saved before the duel screen opens: it reads them to
        // know which side of the board is yours.
        if (this.props.type == "Host") {
            await Promise.resolve(hostDuel(this.props.user.username, "", this.state.format)).catch(() => null)
        } else if (this.props.type && this.props.type.invite) {
            // A private room for the invited friend, then the invite itself.
            const friend = this.props.type.invite
            // The room has to be open before the invite lands, or the friend's app finds no room.
            Promise.resolve(hostDuel(this.props.user.username, friend, this.state.format))
                .then(() => sendDuelInvite({ from: this.props.user.username, to: friend })).catch(() =>
                Alert.alert("Couldn't send the invite", `Your room is open, but ${friend} wasn't told. Leave the duel and try again.`))
        } else {
            await Promise.resolve(joinDuel(this.props.type)).catch(() => null)
        }

        await this.props.disableAudio()
        this.props.updateSelectedDeck(deck)
        this.props.dismissDuelingRoomSelectPage()

        this.props.navigation.navigate("DraggableDuelingRoomPage", {
            enableAudio: this.props.enableAudio
        })
    }

    // renderItem = ({ item }) => {
    //     return (
    //         <TouchableOpacity style={{ flex: 1 }} onPress={() => this.onPressItem(item)}>
    //             <Text style={{ fontSize: 20, marginLeft: 20 }}>{item}</Text>
    //         </TouchableOpacity>
    //     )
    // }
    renderItem = ({ item }) => {
        return (
            <TouchableOpacity style={styles.row} onPress={() => this.onPressItem(item)} accessibilityRole="button" accessibilityLabel={`Duel with ${item}`}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.rowText} numberOfLines={1}>{item}</Text>
                    {(this.state.problems[item] || []).length > 0 && <Text style={styles.problem} numberOfLines={1}>
                        {`Can't be used yet (${this.state.problems[item].length === 1 ? "1 problem" : `${this.state.problems[item].length} problems`})`}
                    </Text>}
                </View>
                {this.state.checking === item ? <ActivityIndicator /> : <Icon name="chevron-right" size={20} color={colors.border} />}
            </TouchableOpacity>
        )
    }
    FlatListItemSeparator = () => {
        return (
            <View
                style={{
                    height: StyleSheet.hairlineWidth,
                    width: "100%",
                    backgroundColor: colors.border,
                }}
            />
        );
    }
    render() {
        const { decks, format } = this.state
        const opening = this.props.type === "Host" || !!(this.props.type && this.props.type.invite)
        return (
            <View style={styles.container}>
                <Text style={styles.heading}>Choose Your Deck</Text>
                <Text style={styles.hint}>{decks.length ? "Tap the deck to duel with" : " "}</Text>
                {opening && <View style={styles.formats} accessibilityRole="radiogroup">
                    {[["duel", "Single Duel"], ["match", "Match · Best of 3"]].map(([key, label]) => (
                        <TouchableOpacity key={key} onPress={() => this.setState({ format: key })} style={[styles.format, format === key && styles.formatOn]}
                            accessibilityRole="radio" accessibilityState={{ checked: format === key }} accessibilityLabel={label}>
                            <Text style={[styles.formatText, format === key && styles.formatTextOn]}>{label}</Text>
                        </TouchableOpacity>
                    ))}
                </View>}
                {decks.length ?
                    <FlatList
                        style={{ flex: 1, marginTop: 8 }}
                        data={decks}
                        renderItem={(item) => this.renderItem(item)}
                        keyExtractor={(item, index) => index.toString()}
                        ItemSeparatorComponent={this.FlatListItemSeparator}
                    />
                    : <View style={styles.empty}>
                        <Text style={styles.emptyTitle}>No decks yet</Text>
                        <Text style={[styles.hint, { marginTop: 4 }]}>Make one, or add a Starter Deck, in Deck Constructor.</Text>
                    </View>}
            </View>
        )
    }
}

const styles = StyleSheet.create({
    heading: {
        fontSize: 24,
        fontWeight: "800",
        textAlign: "center",
    },
    hint: {
        fontSize: 12,
        color: colors.textMuted,
        textAlign: "center",
        marginTop: 2,
    },
    formats: {
        flexDirection: "row",
        marginTop: 10,
        padding: 3,
        borderRadius: 10,
        backgroundColor: colors.surfaceAlt,
    },
    format: {
        flex: 1,
        minHeight: 40,
        borderRadius: 8,
        alignItems: "center",
        justifyContent: "center",
    },
    formatOn: {
        backgroundColor: colors.accent,
    },
    formatText: {
        fontSize: 14,
        fontWeight: "700",
        color: colors.textMuted,
    },
    formatTextOn: {
        color: colors.white,
    },
    empty: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: "700",
    },
    row: {
        minHeight: 56,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 4,
    },
    rowText: {
        fontSize: 18,
    },
    problem: {
        fontSize: 13,
        color: colors.danger,
        fontWeight: "700",
    },
    panelStyles: {
        flex: 1,
        backgroundColor: colors.white,
        flexDirection: "column",
        justifyContent: "flex-start",
        alignItems: 'center',
        borderTopLeftRadius: 25,
        borderTopRightRadius: 25,
        padding: 20
    },
    container: {
        flex: 1,
        backgroundColor: 'transparent',
    },
    listItem: {
        height: 75,
        alignItems: 'center',
        justifyContent: 'center',
        width: Dimensions.get("window").width
    },
    leftSwipeItem: {
        flex: 1,
        alignItems: 'flex-end',
        justifyContent: 'center',
        paddingRight: 20
    },
    rightSwipeItem: {
        flex: 1,
        justifyContent: 'center',
        paddingLeft: 20
    },

});




// const mapStateToProps = (state) => {
//     const { user, cards, selectedDeck } = state
//     return { user, cards, selectedDeck }
// };
// const mapDispatchToProps = dispatch => (
//     bindActionCreators({
//         updateSelectedDeck
//     }, dispatch)
// );

// export default connect(mapStateToProps, mapDispatchToProps)(DeckSelectPage);