import React, { Component } from "react"
import { StyleSheet, View, Dimensions, FlatList, Text, TouchableOpacity, TouchableHighlight, Image, ActivityIndicator } from 'react-native';
import Alert from '../components/duelAlert';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from '../components/Dialog';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { TextInput } from "react-native-gesture-handler";
import { updateMainDeckInfo, retrieveDeckInfo, deleteDeck } from "../../backend/methods"
import StarterDecksPopup from "./StarterDecksPopup"
import Icon from '@expo/vector-icons/Feather'
import { colors, radius, type } from '../ui/theme';
import AppButton from '../ui/AppButton';
import { deckGifts, acceptDeckGift, declineDeckGift } from '../../backend/client';
import { PlayerName } from "../components/NameText"
import { shown } from "../utils/playerNames"

export default class DeckSelectPage extends Component {
    constructor(props) {
        super(props)
        this.state = {
            visible: false,
            dialogVisible: false,
            deckName: "",
            creatingDeck: false,
            deletingDeck: null,
            decks: [],
            gifts: [],
            giftBusy: null,
            starterDecksVisible: false,

        }

    }
    async componentDidMount() {
        await this.refreshDeckInfo()
    }
    refreshDeckInfo = async () => {
        const { username } = this.props.user
        const [{ decks }, gifts] = await Promise.all([retrieveDeckInfo(username), deckGifts(username).catch(() => this.state.gifts)])
        this.setState({ decks, gifts })
    }
    // Decks friends sent: add one to Your Decks, or turn it down.
    answerGift = async (gift, accept) => {
        const { username } = this.props.user
        this.setState({ giftBusy: gift.id })
        try {
            if (accept) await acceptDeckGift(username, gift.id)
            else await declineDeckGift(username, gift.id)
            await this.refreshDeckInfo()
        } catch (error) {
            Alert.alert(accept ? "Couldn't add the deck" : "Couldn't turn down the deck", error.message)
        }
        this.setState({ giftBusy: null })
    }
    renderGifts = () => (
        <View style={styles.gifts}>
            <Text style={styles.giftsTitle}>From friends</Text>
            {this.state.gifts.map(gift => (
                <View key={gift.id} style={styles.giftRow}>
                    <Text style={styles.giftName} numberOfLines={2}>{gift.name}</Text>
                    <Text style={styles.giftFrom} numberOfLines={1}>from <PlayerName username={gift.from} /> · {gift.main} cards{gift.extra ? ` + ${gift.extra} Extra` : ""}</Text>
                    <View style={styles.giftButtons}>
                    <AppButton size="small" variant="text" title="No thanks" disabled={!!this.state.giftBusy} onPress={() => this.answerGift(gift, false)}
                        accessibilityLabel={`Turn down ${gift.name} from ${shown(gift.from)}`} />
                    <AppButton size="small" icon="plus" title="Add" loading={this.state.giftBusy === gift.id} disabled={!!this.state.giftBusy} onPress={() => this.answerGift(gift, true)}
                        accessibilityLabel={`Add ${gift.name} from ${shown(gift.from)}`} />
                    </View>
                </View>
            ))}
        </View>
    )

    addNewDeck = async () => {
        const deckName = this.state.deckName.trim()
        const { username } = this.props.user
        // Ignore taps while a deck is being created, and empty names.
        if (this.creatingDeck || deckName === "") {
            return
        }
        this.creatingDeck = true // set at once, before the re-render, so a fast second tap is ignored too
        this.setState({ creatingDeck: true })
        try {
            const created = await updateMainDeckInfo({ username, deck: deckName })
            await this.refreshDeckInfo()
            this.setState({ visible: false, deckName: "" })
            if (created === false) {
                this.setState({ dialogVisible: true })
            }
        } catch (err) {
            Alert.alert("Couldn't create the deck", "Check your connection and try again.")
        } finally {
            this.creatingDeck = false
            this.setState({ creatingDeck: false })
        }
    }
    // One deck delete at a time; its Delete button shows a spinner until the list updates.
    deleteDeck = async (deck) => {
        if (this.deletingDeck) return
        const { username } = this.props.user
        this.deletingDeck = deck
        this.setState({ deletingDeck: deck })
        try {
            await deleteDeck({ username, deck })
            this.openRows.delete(deck)
            if (this.openRowName === deck) this.openRowName = null
            await this.refreshDeckInfo()
        } catch (err) {
            Alert.alert("Couldn't delete the deck", "Check your connection and try again.")
        } finally {
            this.deletingDeck = null
            this.setState({ deletingDeck: null })
        }
    }

    onPressItem = async (deck) => {
        const { navigate } = this.props.navigation
        this.props.updateSelectedDeck(deck)
        this.props.dismissDeckSelectPage()
        await this.props.disableAudio()
        navigate('DeckConstructorPage', {
            enableAudio: this.props.enableAudio
        })
    }

    // Open rows by deck name, so opening one closes any other.
    openRows = new Map()
    renderItem = ({ item }) => {
        return (
            <Swipeable
                ref={row => { if (row) this.openRows.set(item, row); else this.openRows.delete(item) }}
                containerStyle={{ height: ROW_HEIGHT }}
                friction={2}
                rightThreshold={40}
                overshootRight={false}
                onSwipeableWillOpen={() => { this.openRowName = item; for (const [name, row] of this.openRows) if (name !== item) row.close() }}
                onSwipeableWillClose={() => { if (this.openRowName === item) this.openRowName = null }}
                renderRightActions={() => (
                    <TouchableOpacity disabled={this.state.deletingDeck !== null} onPress={() => this.deleteDeck(item)} style={[styles.rightSwipeItem, { backgroundColor: colors.danger }]} accessibilityLabel={`Delete ${item}`}>
                        {this.state.deletingDeck === item ? <ActivityIndicator color={colors.onAccent} /> : <Text style={{ color: colors.onAccent, fontWeight: "800" }}>Delete</Text>}
                    </TouchableOpacity>
                )}
            >
                {/* The Delete button sits behind the row, so a tap must not make the row see-through
                    (which fading does): the row turns lighter instead. */}
                <TouchableHighlight underlayColor={colors.surfaceAlt} style={[styles.listItem, { alignItems: "flex-start", backgroundColor: colors.surface }]}
                    onPressIn={e => { this.pressStart = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } }}
                    onPress={e => {
                        // Letting go of a swipe can count as a tap; only open the deck if the finger stayed put.
                        const start = this.pressStart || {}
                        const moved = Math.abs((e.nativeEvent.pageX ?? start.x) - start.x) + Math.abs((e.nativeEvent.pageY ?? start.y) - start.y)
                        if (moved > 10) return
                        // Tapping a row that's swiped open just closes it.
                        const row = this.openRows.get(item)
                        if (this.openRowName === item && row) { row.close(); return }
                        this.onPressItem(item)
                    }}>
                    <View style={styles.rowContent}>
                        <Text style={styles.rowText} numberOfLines={1}>{item}</Text>
                        <Icon name="chevron-right" size={20} color={colors.textFaint} />
                    </View>
                </TouchableHighlight>
            </Swipeable>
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
        const { decks, visible, deckName, dialogVisible } = this.state
        return (
            <View style={styles.container}>
                {/* Header, then the deck list taking the space left, then the two buttons in a
                    bar of fixed height, so they always fit however many decks there are. */}
                <Text style={styles.heading}>Your Decks</Text>
                {decks.length > 0 && <Text style={styles.hint}>Tap a deck to open it · swipe left to delete</Text>}
                {this.state.gifts.length > 0 && this.renderGifts()}
                <View style={styles.listArea}>
                    {decks.length ?
                        <FlatList
                            data={decks}
                            renderItem={(item) => this.renderItem(item)}
                            // Keyed by name, not position: after a delete the next deck took over the
                            // deleted row, which was still swiped open, so its Delete button showed.
                            keyExtractor={(item) => item}
                            ItemSeparatorComponent={this.FlatListItemSeparator}
                        />
                        : <View style={styles.empty}>
                            <Text style={styles.emptyTitle}>No decks yet</Text>
                            <Text style={styles.hint}>Make your own, or start from a Starter Deck.</Text>
                        </View>}
                </View>
                <View style={styles.buttonBar}>
                    <AppButton size="small" icon="plus" title="New Deck" style={{ flex: 1 }} onPress={() => this.setState({ visible: true })} accessibilityLabel="New Deck" />
                    <AppButton size="small" icon="layers" title="Starter Decks" variant="secondary" style={{ flex: 1.4 }} onPress={() => this.setState({ starterDecksVisible: true })} accessibilityLabel="Starter Decks" />
                </View>
                <StarterDecksPopup
                    visible={this.state.starterDecksVisible}
                    onDismiss={() => this.setState({ starterDecksVisible: false })}
                    onAdded={() => { this.setState({ starterDecksVisible: false }); this.refreshDeckInfo() }}
                />
                <Dialog
                    visible={visible}
                    dialogTitle={<DialogTitle title="New Deck" />}
                    onTouchOutside={() => {
                        if (!this.state.creatingDeck) this.setState({ visible: false });
                    }}
                    dialogAnimation={new ScaleAnimation({
                        initialValue: 0, // optional
                        useNativeDriver: true, // optional
                    })}
                    width={Dimensions.get("window").width * 0.80}
                >
                    <DialogContent>
                        <TextInput
                            style={styles.input}
                            onChangeText={(deckName) => this.setState({ deckName })}
                            value={deckName}
                            placeholder={"Deck name"}
                            keyboardAppearance="dark"
                            placeholderTextColor={colors.textFaint}
                            onSubmitEditing={this.addNewDeck}
                            editable={!this.state.creatingDeck}
                            autoFocus={true}
                        />
                        <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                            <AppButton variant="text" title="Cancel" style={{ flex: 1 }} disabled={this.state.creatingDeck} onPress={() => this.setState({ visible: false })} />
                            <AppButton title="Create" style={{ flex: 1 }} loading={this.state.creatingDeck} onPress={this.addNewDeck} />
                        </View>
                    </DialogContent>
                </Dialog>
                <Dialog
                    visible={dialogVisible}
                    dialogTitle={<DialogTitle title="That name is taken" />}
                    onTouchOutside={() => {
                        this.setState({ dialogVisible: false });
                    }}
                    dialogAnimation={new ScaleAnimation({
                        initialValue: 0, // optional
                        useNativeDriver: true, // optional
                    })}
                    children={undefined}
                    width={Dimensions.get("window").width * 0.80}
                    footer={
                        <DialogFooter>
                            <DialogButton
                                text="OK"
                                onPress={() => { this.setState({ dialogVisible: false }) }}
                            />
                        </DialogFooter>
                    }
                >
                </Dialog>
            </View>
        )
    }
}

const ROW_HEIGHT = 56

const styles = StyleSheet.create({
    gifts: { marginHorizontal: 16, marginBottom: 8, padding: 10, borderRadius: radius.control, backgroundColor: colors.accentSoft },
    giftsTitle: { fontSize: 13, fontWeight: "800", color: colors.accent, marginBottom: 4 },
    giftRow: { paddingVertical: 4 },
    giftButtons: { flexDirection: "row", justifyContent: "flex-end", gap: 4, marginTop: 4 },
    giftName: { fontSize: 15, fontWeight: "700", color: colors.text },
    giftFrom: { fontSize: 12, color: colors.textMuted },
    input: {
        height: 48,
        borderRadius: radius.control,
        borderWidth: 1,
        backgroundColor: colors.surfaceAlt,
        borderColor: colors.border,
        paddingHorizontal: 14,
        fontSize: 16,
        color: colors.text,
    },
    heading: type.heading,
    hint: {
        fontSize: 12,
        color: colors.textMuted,
        textAlign: "center",
        marginTop: 2,
    },
    listArea: {
        flex: 1,
        marginTop: 8,
    },
    empty: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: "700",
        color: colors.text,
    },
    rowContent: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        width: "100%",
        paddingHorizontal: 4,
    },
    rowText: {
        flex: 1,
        fontSize: 18,
        color: colors.text,
    },
    buttonBar: {
        flexDirection: "row",
        gap: 10,
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.border,
    },
    container: {
        flex: 1,
    },
    listItem: {
        height: ROW_HEIGHT,
        alignItems: 'center',
        justifyContent: 'center',
        // Fill the popup, not the whole screen, so a swiped-open row uncovers the Delete button.
        width: "100%"
    },
    rightSwipeItem: {
        width: 90,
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