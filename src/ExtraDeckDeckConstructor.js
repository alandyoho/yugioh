import React, { Component } from 'react';
import { TouchableOpacity, View, Image, Dimensions, StyleSheet, Text, Animated, TextInput, TouchableWithoutFeedback, Keyboard, LayoutAnimation, DeviceEventEmitter, ActivityIndicator, SectionList } from "react-native"
import Alert from "./components/duelAlert"
import searchCards from "./api/searchCards"
import { FlatList } from 'react-native-gesture-handler';
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { retrieveCardsFromDeck, addCardsToDeck, deleteCard, removeCardsFromDeck, moveCardCopy, reorderDeckCards } from "../backend/methods"
import SortableGrid from "./components/SortableGrid"
import { ShakingImage } from './ComplexComponents';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather'
import CARDS from "./cards.js"
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation, SlideAnimation } from './components/Dialog';
import ExaminePopupContent from "./ExaminePopupContents"
import { DeckRulesNote, copiesElsewhere, explainAddResult, explainSideFull } from "./DeckRulesNote"
import { colors, radius, type } from './ui/theme';
import { deckLoaded, onDeckLoaded } from './utils/sharedDeck';
import { isExtraDeckCard } from './utils/extraDeck';
import DeckTitle from './components/DeckTitle';
import { updateSelectedDeck } from './actions';

// The Extra Deck's page, and with pile="sideDeck" the Side Deck's.
class ExtraDeckDeckConstructor extends Component {
    pile = this.props.pile || "extraDeck"
    constructor(props) {
        super(props);
        this.state = {
            search: "",
            cards: {},
            mainDeck: [],
            monsters: [],
            spells: [],
            traps: [],
            extraDeck: [],
            refreshing: false,
            extraDeckCardsVisible: false,
            visible: false,
            cardType: "Open",
            popUpVisible: false,
            selectedCard: "",
            expanded: false,
            cardWidth: Dimensions.get("window").width * 0.40,
            loading: false,
            deckRetrieved: false,
            overviewPopupVisible: false,
            quantities: { monstersQuant: 0 },
            shaking: false
        }
    }


    componentDidMount = async () => {
        // Cards are added and moved on the other deck pages too.
        this.stopSharing = onDeckLoaded(this.showDeck)
        this.stopFocus = this.props.navigation.addListener("focus", () => this.refreshCards())
        await this.refreshCards()
        await setTimeout(() => {
            this.setState({ deckRetrieved: true })
        }, 3000)
    }



    componentWillUnmount() {
        if (this.stopFocus) this.stopFocus()
        if (this.stopSharing) this.stopSharing()
    }
    // One copy to the Side Deck, or from it to the Deck the card belongs in.
    moveCard = async (card, to) => {
        this.setState({ popUpVisible: false })
        try {
            const moved = await moveCardCopy({ username: this.props.user.username, deck: this.props.selectedDeck, card, from: this.pile, to })
            if (!moved && to === "sideDeck") explainSideFull()
        } catch (err) {
            Alert.alert("Couldn't move the card", "Check your connection and try again.")
        }
        await this.refreshCards()
    }
    refreshCards = async () => {

        const deck = await retrieveCardsFromDeck({ username: this.props.user.username, deck: this.props.selectedDeck })
        this.showDeck(deck)
        deckLoaded(deck, this.showDeck)
    }
    showDeck = (deck) => {
        const extraDeck = (deck && deck[this.pile]) || []
        let monsters = extraDeck

        let monstersQuant = 0

        for (let card of extraDeck) {
            monstersQuant += Number(card.quantity) || 1
        }
        this.setState({ monsters, refreshing: false, quantities: { monstersQuant }, deck })
    }

    search = async (cardName) => {
        this.setState({ loading: true })
        try {
            const { data } = await searchCards({ name: cardName, type: this.state.cardType })
            data && this.setState({ cards: data })
        } catch (err) {
            console.error(err)
        }
        this.setState({ loading: false })
    }
    expandCard = async (cardInfo) => {
        this.setState({ selectedCard: cardInfo, popUpVisible: true })
    }
    addCard = async (cardInfo) => {
        this.setState({ popUpVisible: false })
        explainAddResult(await addCardsToDeck({ username: this.props.user.username, deck: this.props.selectedDeck, card: cardInfo }), cardInfo)
        await this.refreshCards()
    }

    onSubmit = async () => {
        if (this.state.search !== "") {
            await this.search(this.state.search)
        }
    }
    deleteCard = async (card) => {
        await deleteCard({ username: this.props.user.username, deck: this.props.selectedDeck, card, list: this.pile })
        await this.refreshCards()
    }
    updateCardQuantity = async (obj) => {
        if (obj.value > obj.card.quantity) {
            await addCardsToDeck({ ...obj, list: this.pile, val: obj.value })
        } else if (obj.value < obj.card.quantity) {
            await removeCardsFromDeck({ ...obj, list: this.pile, val: obj.value })
        }
        await this.refreshCards()
    }
    switchDisplayedDeck = () => {
        this.setState({ extraDeckCardsVisible: !this.state.extraDeckCardsVisible })
    }

    goHome = async () => {
        try {
            const enableAudio = this.props.navigation.getParam('enableAudio', 'NO-ID');
            if (this.props.preferences.musicEnabled) {
                await enableAudio()
            }

            // Your sound is playing!
        } catch (error) {

            // An error occurred!
        }
        this.props.navigation.navigate("HomePage")
    }
    toggleDeleteMode = () => {
        this.setState({ shaking: !this.state.shaking })
    }
    // Editing drags cards sideways, so swiping to the next page waits until it's done.
    allowSwipes = (shaking) => this.props.navigation.setOptions({ swipeEnabled: !shaking })
    componentDidUpdate(prevProps, prevState) {
        if (prevState.shaking !== this.state.shaking) this.allowSwipes(this.state.shaking)
    }
    // One card in the deck grid. In edit mode its button is off, so holding it starts a drag
    // (see SortableGrid), and its red X still removes it.
    renderDeckCard = (item) => {
        const size = Dimensions.get('window').width / 6
        const card = item["card_images"] && <ShakingImage storedCards={this.props.storedCards} deleteCard={this.deleteCard} item={item} shaking={this.state.shaking} source={item["card_images"][0]["image_url_small"]} resizeMode={"contain"} style={{
                                width: size * 0.90, height: 100
                            }} />
        const cardBox = { width: size * 0.90, height: 100, flexDirection: "row", justifyContent: "center", alignItems: "flex-end", zIndex: 4 }
        return (
            <View style={{ width: size, height: CELL_HEIGHT, paddingTop: 30, alignItems: "center" }}>
                {/* Switched off rather than swapped for a plain View, which would reload the picture. */}
                <TouchableOpacity style={cardBox} disabled={this.state.shaking} activeOpacity={0.6} onLongPress={this.toggleDeleteMode} onPress={() => this.expandCard(item)}>{card}</TouchableOpacity>
            </View>
        )
    }
    renderItem = (item, title) => {
        return (
            <SortableGrid
                items={item}
                columns={6}
                cellWidth={Dimensions.get('window').width / 6}
                cellHeight={CELL_HEIGHT}
                enabled={this.state.shaking}
                renderItem={this.renderDeckCard}
                onDragStart={() => this.setState({ dragging: true })}
                onDragEnd={() => this.setState({ dragging: false })}
                onReorder={(cards) => this.reorderCards(title, cards)}
            />
        )
    };
    // Shows the new order straight away, then saves it. If saving fails, the saved order comes back.
    reorderCards = async (title, cards) => {
        const key = "monsters"
        this.setState({ [key]: cards })
        try {
            await reorderDeckCards({ username: this.props.user.username, deck: this.props.selectedDeck, list: this.pile, ids: cards.map(c => c.id) })
        } catch (err) {
            Alert.alert("Couldn't save the new order", "Check your connection and try again.")
            this.refreshCards()
        }
    }
    handleRefresh = () => {
        this.setState({
            refreshing: true,
        }, () => {
            this.refreshCards()
        })
    }
    render() {
        return (
            <SafeAreaView style={styles.container} edges={["top"]}>
                <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 16 }}>
                    <DeckTitle username={this.props.user.username} deck={this.props.selectedDeck} onRenamed={this.props.updateSelectedDeck} />
                </View>
                {this.state.shaking &&
                    <View style={styles.editBar}>
                        <Icon name="move" size={16} color={colors.onAccent} />
                        <Text style={styles.editBarText}>Drag to move · tap the red X to remove</Text>
                        <TouchableOpacity onPress={this.toggleDeleteMode} accessibilityRole="button" accessibilityLabel="Done"
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.editBarButton}>
                            <Text style={styles.editBarButtonText}>Done</Text>
                        </TouchableOpacity>
                    </View>}
                <DeckRulesNote deck={this.state.deck} />
                {this.pile === "sideDeck" && this.state.deck && !this.state.monsters.length ? <Text style={styles.about}>Up to 15 cards to swap in between the duels of a Match. Add them with +, or tap a card in your Main or Extra Deck to move it here.</Text> : null}
                <SectionList
                    refreshing={this.state.refreshing}
                    onRefresh={this.handleRefresh}
                    renderItem={({ item, section }) => this.renderItem(item, section.title)}
                    scrollEnabled={!this.state.dragging}
                    stickySectionHeadersEnabled={false}
                    renderSectionHeader={({ section: { title } }) => (
                        <Text style={styles.section}>{title}: {this.state.quantities.monstersQuant} cards</Text>
                    )}
                    sections={[
                        { title: this.pile === "sideDeck" ? 'Side Deck' : 'Extra Deck', data: [this.state.monsters] },
                    ]}
                    keyExtractor={(item, index) => item + index}
                    contentContainerStyle={{
                        justifyContent: "flex-start"
                    }}
                />
                <Dialog
                    visible={this.state.popUpVisible}
                    width={1.0}
                    height={0.80}

                    dialogAnimation={new SlideAnimation({
                        slideFrom: 'bottom',
                        useNativeDriver: true
                    })}
                    dialogStyle={{ position: 'absolute', bottom: 0 }}
                    onTouchOutside={() => {
                        this.setState({ popUpVisible: false })
                    }}
                >
                    <DialogContent style={{ flex: 1, paddingTop: 14, paddingBottom: 0 }}>
                        <ExaminePopupContent elsewhere={copiesElsewhere(this.state.deck, this.state.selectedCard, this.pile)} where={this.pile === "sideDeck" ? "in your Side Deck" : undefined}
                            moves={this.pile !== "sideDeck" ? [{ title: "Move 1 to Side Deck", onPress: () => this.moveCard(this.state.selectedCard, "sideDeck") }]
                                : isExtraDeckCard(this.state.selectedCard) ? [{ title: "Move 1 to Extra Deck", onPress: () => this.moveCard(this.state.selectedCard, "extraDeck") }]
                                : [{ title: "Move 1 to Main Deck", onPress: () => this.moveCard(this.state.selectedCard, "mainDeck") }]}
                            updateCardQuantity={this.updateCardQuantity} dismissExaminePopup={() => this.setState({ popUpVisible: false })} selectedCard={this.state.selectedCard} selectedCard={this.state.selectedCard} user={this.props.user} selectedDeck={this.props.selectedDeck} />

                    </DialogContent>
                </Dialog>
            </SafeAreaView>
        );
    }
}



const mapStateToProps = (state) => {
    const { user, cards, selectedDeck, preferences, storedCards } = state
    return { user, cards, selectedDeck, preferences, storedCards }
};
const mapDispatchToProps = dispatch => (
    bindActionCreators({
        updateSelectedDeck
    }, dispatch)
);

// Each card's cell in the deck grid: 30 above the card, 100 for the card.
const CELL_HEIGHT = 130

const ConnectedPage = connect(mapStateToProps, mapDispatchToProps)(ExtraDeckDeckConstructor);
export default ConnectedPage;
export const SideDeckDeckConstructor = (props) => <ConnectedPage {...props} pile="sideDeck" />;

const styles = StyleSheet.create({
    about: { color: colors.textMuted, fontSize: 14, lineHeight: 20, paddingHorizontal: 20, paddingVertical: 8 },
    section: { ...StyleSheet.flatten(type.section), paddingVertical: 10, paddingHorizontal: 20 },
    editBar: {
        flexDirection: "row",
        alignItems: "center",
        marginHorizontal: 16,
        marginBottom: 8,
        paddingVertical: 8,
        paddingLeft: 14,
        paddingRight: 8,
        borderRadius: radius.control,
        backgroundColor: colors.accent,
    },
    editBarText: {
        flex: 1,
        color: colors.onAccent,
        fontSize: 13,
        fontWeight: "600",
        marginLeft: 8,
    },
    editBarButton: {
        backgroundColor: colors.surface,
        borderRadius: radius.control,
        paddingVertical: 7,
        paddingHorizontal: 18,
    },
    editBarButtonText: {
        color: colors.accent,
        fontWeight: "800",
        fontSize: 15,
    },

    container: {
        flex: 1,
        // The background is DeckPager's, behind all three pages.
    },
});
