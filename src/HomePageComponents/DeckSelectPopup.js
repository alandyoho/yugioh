import React, { Component } from "react"
import { StyleSheet, View, Dimensions, FlatList, Text, TouchableOpacity, Image, Alert, ActivityIndicator } from 'react-native';
import Button from '../components/PlainButton';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from '../components/Dialog';
import { TextInput } from "react-native-gesture-handler";
import { updateMainDeckInfo, retrieveDeckInfo, retrieveCardsFromDeck, deleteDeck, hostDuel, joinDuel } from "../../backend/methods"
import { deckProblems, LIST_NAME } from "../../server/shared/banlist"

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
        if (this.props.type == "Host") {

            hostDuel(this.props.user.username)
        } else {

            joinDuel(this.props.type)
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
            <View
                style={{ height: 75 }}
            >
                <TouchableOpacity style={[styles.listItem, { alignSelf: "flex-start", backgroundColor: 'white' }]} onPress={() => this.onPressItem(item)}>
                    <Text style={{ fontSize: 20, alignSelf: "flex-start" }}>{item}</Text>
                    {this.state.checking === item && <ActivityIndicator style={{ position: "absolute", right: 10, top: 10 }} />}
                    {(this.state.problems[item] || []).length > 0 && <Text style={{ fontSize: 13, color: "#B00020", fontWeight: "700", alignSelf: "flex-start" }} numberOfLines={1}>
                        {`Can't be used yet (${this.state.problems[item].length === 1 ? "1 problem" : `${this.state.problems[item].length} problems`})`}
                    </Text>}
                </TouchableOpacity>
            </View>
        )
    }
    FlatListItemSeparator = () => {
        return (
            <View
                style={{
                    height: 1,
                    width: "100%",
                    backgroundColor: "#607D8B",
                }}
            />
        );
    }
    render() {
        const { decks } = this.state
        return (
            <View style={styles.container}>
                {this.state.decks.length ?
                    <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 30, alignSelf: "center" }}>Select Deck</Text>
                        <FlatList
                            data={decks}
                            renderItem={(item) => this.renderItem(item)}
                            keyExtractor={(item, index) => index.toString()}
                            ItemSeparatorComponent={this.FlatListItemSeparator}
                        />
                    </View>
                    : <Text style={{ fontSize: 30, alignSelf: "center" }}>No Saved Decks!</Text>}
            </View>
        )
    }
}

const styles = StyleSheet.create({
    panelStyles: {
        flex: 1,
        backgroundColor: 'white',
        flexDirection: "column",
        justifyContent: "flex-start",
        alignItems: 'center',
        borderTopLeftRadius: 25,
        borderTopRightRadius: 25,
        padding: 20
    },
    container: {
        flex: 1,
        borderRadius: 5,
        backgroundColor: '#FFF',
        paddingLeft: 20,
        paddingRight: 20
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