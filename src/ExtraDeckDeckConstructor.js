import React, { Component } from 'react';
import { TouchableOpacity, Alert, View, Image, Dimensions, StyleSheet, Text, Animated, TextInput, TouchableWithoutFeedback, Keyboard, LayoutAnimation, DeviceEventEmitter, ActivityIndicator, SectionList } from "react-native"
import searchCards from "./api/searchCards"
import { FlatList } from 'react-native-gesture-handler';
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { retrieveCardsFromDeck, addCardsToDeck, deleteCard, removeCardsFromDeck, reorderDeckCards } from "../backend/methods"
import SortableGrid from "./components/SortableGrid"
import { FadeScaleImage, ShakingImage } from './ComplexComponents';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather'
import CARDS from "./cards.js"
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation, SlideAnimation } from './components/Dialog';
import ExaminePopupContent from "./ExaminePopupContents"
import { DeckRulesNote, explainAddResult } from "./DeckRulesNote"
import { colors } from './ui/theme';

class ExtraDeckDeckConstructor extends Component {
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
            selectedDeck: "",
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
        console.log("beansssss", this.props.storedCards)

        await this.refreshCards()
        await setTimeout(() => {
            this.setState({ deckRetrieved: true })
        }, 3000)
    }



    refreshCards = async () => {

        const deck = await retrieveCardsFromDeck({ username: this.props.user.username, deck: this.props.selectedDeck })
        const extraDeck = (deck && deck.extraDeck) || []
        let monsters = extraDeck

        let monstersQuant = 0

        for (let card of extraDeck) {
            monstersQuant += Number(card.quantity) || 1
        }
        this.setState({ selectedDeck: this.props.selectedDeck, monsters, refreshing: false, quantities: { monstersQuant }, deck })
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
        await deleteCard({ username: this.props.user.username, deck: this.state.selectedDeck, card })
        await this.refreshCards()
    }
    updateCardQuantity = async (obj) => {
        if (obj.value > obj.card.quantity) {
            await addCardsToDeck({ ...obj, val: obj.value })
        } else if (obj.value < obj.card.quantity) {
            await removeCardsFromDeck({ ...obj, val: obj.value })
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
            await reorderDeckCards({ username: this.props.user.username, deck: this.state.selectedDeck, list: "extraDeck", ids: cards.map(c => c.id) })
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
                <FadeScaleImage resizeMode={"contain"} source={require("../assets/yugiohGif.gif")} style={{ width: Dimensions.get("window").width * 1.1, zIndex: 0, position: "absolute", left: 0, right: 0, bottom: 0 }} />
                <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 16 }}>
                    <View style={{ flex: 1 }}>
                    <Text style={{
                        fontWeight: "800",
                        fontSize: 25,
                        paddingHorizontal: 20,
                        paddingVertical: 20,
                        backgroundColor: "transparent"
                    }} numberOfLines={1}>{this.props.selectedDeck}</Text>
                    </View>
                </View>
                {this.state.shaking &&
                    <View style={styles.editBar}>
                        <Icon name="move" size={16} color={colors.white} />
                        <Text style={styles.editBarText}>Drag to move · tap the red X to remove</Text>
                        <TouchableOpacity onPress={this.toggleDeleteMode} accessibilityRole="button" accessibilityLabel="Done"
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.editBarButton}>
                            <Text style={styles.editBarButtonText}>Done</Text>
                        </TouchableOpacity>
                    </View>}
                <DeckRulesNote deck={this.state.deck} />
                <SectionList
                    refreshing={this.state.refreshing}
                    onRefresh={this.handleRefresh}
                    renderItem={({ item, section }) => this.renderItem(item, section.title)}
                    scrollEnabled={!this.state.dragging}
                    stickySectionHeadersEnabled={false}
                    renderSectionHeader={({ section: { title } }) => (
                        <Text style={{
                            paddingVertical: 10,
                            paddingHorizontal: 20,
                            
                            fontWeight: "800",
                            fontSize: 20,
                            backgroundColor: colors.white
                        }}>{title}: {this.state.quantities.monstersQuant} cards</Text>
                    )}
                    sections={[
                        { title: 'Extra Deck', data: [this.state.monsters] },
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
                    dialogStyle={{ position: 'absolute', bottom: 0, borderTopLeftRadius: 25, borderTopRightRadius: 25 }}
                    onTouchOutside={() => {
                        this.setState({ popUpVisible: false })
                    }}
                >
                    <DialogContent style={{ flex: 1, paddingBottom: 0 }}>
                        <ExaminePopupContent updateCardQuantity={this.updateCardQuantity} dismissExaminePopup={() => this.setState({ popUpVisible: false })} selectedCard={this.state.selectedCard} selectedCard={this.state.selectedCard} user={this.props.user} selectedDeck={this.props.selectedDeck} />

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
    }, dispatch)
);

// Each card's cell in the deck grid: 30 above the card, 100 for the card.
const CELL_HEIGHT = 130

export default connect(mapStateToProps, mapDispatchToProps)(ExtraDeckDeckConstructor);

const styles = StyleSheet.create({
    editBar: {
        flexDirection: "row",
        alignItems: "center",
        marginHorizontal: 16,
        marginBottom: 8,
        paddingVertical: 8,
        paddingLeft: 14,
        paddingRight: 8,
        borderRadius: 12,
        backgroundColor: colors.accent,
    },
    editBarText: {
        flex: 1,
        color: colors.white,
        fontSize: 13,
        fontWeight: "600",
        marginLeft: 8,
    },
    editBarButton: {
        backgroundColor: colors.white,
        borderRadius: 10,
        paddingVertical: 7,
        paddingHorizontal: 18,
    },
    editBarButtonText: {
        color: colors.accent,
        fontWeight: "800",
        fontSize: 15,
    },
    deckSearchTextInput: {
        alignItems: "center",
        left: 6,
        color: colors.textMuted
    },
    deckSearchContainer: {
        shadowColor: colors.text,
        backgroundColor: colors.white,
        shadowOffset: { height: 5, width: 5 },
        shadowOpacity: 0.4,
        shadowRadius: 5,
        borderRadius: 5,
        width: "83%",
        height: 41,
        alignSelf: "center",
        // top: 94,
        justifyContent: "center",
        // zIndex: 10,
    },

    item: {
        width: 64 * 2.5,
        height: 90 * 2.5,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: colors.white,
        borderRadius: 10,
    },
    
    container: {
        flex: 1,
        backgroundColor: colors.white,
        marginBottom: 50
    },
    listItem: {
        height: 75,
        flexDirection: "row",
        justifyContent: 'flex-start',
        alignItems: "center",
        flex: 1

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
    searchIcon: {
        position: "absolute",
        height: 13,
        width: 13,
        right: 10,
    }
});
