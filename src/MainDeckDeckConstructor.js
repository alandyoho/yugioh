import React, { Component } from 'react';
import { TouchableOpacity, Alert, View, Image, Dimensions, StyleSheet, Text, Animated, TextInput, TouchableWithoutFeedback, Keyboard, LayoutAnimation, DeviceEventEmitter, ActivityIndicator, SectionList, Button } from "react-native"
import CoverFlow from './components/CardCarousel';
import searchCards from "./api/searchCards"
import { searchResultCardSize } from "./utils/cardSize"
import { FlatList } from 'react-native-gesture-handler';
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { retrieveCardsFromDeck, addCardsToDeck, deleteCard, removeCardsFromDeck } from "../backend/methods"
import { FadeScaleImage, ShakingImage } from './ComplexComponents';
import CARDS from "./cards.js"
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation, SlideAnimation } from './components/Dialog';
import KeyboardSpacer from './components/KeyboardSpacer';
// import Icon from '@expo/vector-icons/Feather';
import Icon from '@expo/vector-icons/Feather'

import ExaminePopupContent from "./ExaminePopupContents"
import { DeckRulesNote, explainAddResult, StatusBadge } from "./DeckRulesNote"
class MainDeckDeckConstructor extends Component {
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
            loading: false,
            overviewPopupVisible: false,
            quantities: { monstersQuant: 0, spellsQuant: 0, trapsQuant: 0 },
            shaking: false,
            searchPopupVisible: false,

        }
    }


    componentDidMount = () => {
        this.refreshCards()
        this.openSearchIfRequested(null) // a request that arrived as this tab was first shown
    }
    // The big checkmark shown when a card is added: bounces in, then out.
    checkmark = new Animated.Value(0)
    animateIcon = () => {
        this.checkmark.stopAnimation()
        this.checkmark.setValue(0)
        Animated.sequence([
            Animated.delay(200),
            Animated.spring(this.checkmark, { toValue: 1, friction: 4, tension: 80, useNativeDriver: true }),
            Animated.timing(this.checkmark, { toValue: 2, duration: 350, useNativeDriver: true }),
        ]).start()
    }




    refreshCards = async () => {
        const deck = await retrieveCardsFromDeck({ username: this.props.user.username, deck: this.props.selectedDeck })
        const mainDeck = (deck && deck.mainDeck) || []
        let monsters = []
        let spells = []
        let traps = []
        let monstersQuant = 0
        let spellsQuant = 0
        let trapsQuant = 0
        for (let card of mainDeck) {
            if (card.type.includes("Monster")) {
                monsters.push(card)
                monstersQuant += Number(card.quantity) || 1
            }
            else if (card.type.includes("Spell")) {
                spells.push(card)
                spellsQuant += Number(card.quantity) || 1
            }
            else if (card.type.includes("Trap")) {
                traps.push(card)
                trapsQuant += Number(card.quantity) || 1
            }
        }
        this.setState({ selectedDeck: this.props.selectedDeck, monsters, spells, traps, refreshing: false, quantities: { monstersQuant, spellsQuant, trapsQuant }, deck })
    }

    // Only the newest search's results are shown: an older, slower one finishing later is ignored.
    search = async (cardName) => {
        const id = (this.searchId = (this.searchId || 0) + 1)
        this.setState({ loading: true })
        try {
            const { data: cards } = await searchCards({ name: cardName, type: this.props.navigation.state.params.type })
            if (id === this.searchId && cards) this.setState({ cards })
        } catch (err) {
            console.error(err)
        }
        if (id === this.searchId) this.setState({ loading: false })
    }
    componentWillUnmount() {
        clearTimeout(this.searchTimer)
    }
    // Searches a moment after typing stops, so each letter doesn't start a search.
    onSearchChange = (search) => {
        this.setState({ search })
        clearTimeout(this.searchTimer)
        if (search.trim().length < 2) return
        this.searchTimer = setTimeout(() => this.search(search), 300)
    }
    expandCard = async (cardInfo) => {
        this.setState({ selectedCard: cardInfo, popUpVisible: true })
    }
    addCard = async (card) => {
        this.animateIcon()
        explainAddResult(await addCardsToDeck({ username: this.props.user.username, deck: this.props.selectedDeck, card }), card)
        await this.refreshCards()
    }

    onSubmit = async () => {
        clearTimeout(this.searchTimer)
        if (this.state.search.trim() !== "") {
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
    presentImage = () => {

    }
    renderSubItem = ({ item }) => {
        const size = Dimensions.get('window').width / 6
        return (
            <View style={{
                width: size,
                height: 100,
                marginTop: 30,
                flex: 1,
                justifyContent: "center",
                alignItems: "center",
            }}>
                <Animated.View style={{ width: size * 0.90, height: 100, backgroundColor: "transparent", borderRadius: 10 }}>
                    <TouchableOpacity style={{ width: size * 0.90, height: 100, flexDirection: "row", justifyContent: "center", alignItems: "flex-end", zIndex: 4, opacity: 1 }} onLongPress={this.toggleDeleteMode} onPress={() => this.expandCard(item)}>
                        {item["card_images"] && <ShakingImage presentImage={this.presentImage} storedCards={this.props.storedCards} deleteCard={this.deleteCard} item={item} shaking={this.state.shaking} source={item["card_images"][0]["image_url_small"]} style={{
                            width: size * 0.90, height: 100
                        }} />}
                    </TouchableOpacity>
                </Animated.View>

            </View>
        )


    }
    renderItem = (item) => {
        return (
            <FlatList
                data={item}
                numColumns={6}
                keyExtractor={(item) => `${item.id}`}
                renderItem={this.renderSubItem}
                contentContainerStyle={{
                    justifyContent: "flex-start"
                }}
            />
        )
    };
    handleRefresh = () => {
        this.setState({
            refreshing: true,
        }, () => {
            this.refreshCards()
        })
    }
    // Open the search when the + menu sends a new request. Reacting to the flag alone
    // reopened the popup right after closing it, before the cleared flag arrived.
    openSearchIfRequested(prevParams) {
        const params = this.props.navigation.state.params || {}
        if (params.requestingSearch && params.searchRequestId !== (prevParams || {}).searchRequestId) {
            this.setState({ searchPopupVisible: true, cardType: params.type, shaking: false })
        }
    }
    componentDidUpdate(prevProps) {
        this.openSearchIfRequested(prevProps.navigation.state.params)
    }

    addCardAtIndex = (index) => {
        const keys = Object.keys(this.state.cards)
        if (keys.length && keys[index] !== undefined) this.addCard(this.state.cards[keys[index]])
    }
    getCards() {
        const res = [];
        const exists = Object.keys(this.state.cards).length
        const keys = exists ? Object.keys(this.state.cards) : Object.keys(CARDS)
        for (let i = 0; i < keys.length; i++) {
            const card = keys[i];
            res.push(
                <TouchableWithoutFeedback disabled={!exists} onPress={() => exists && this.addCard(this.state.cards[card])} key={card}>
                    <View style={searchResultCardSize()}>
                        <FadeScaleImage
                            key={card}
                            source={exists ? { uri: this.state.cards[card]["card_images"][0]["image_url"] } : CARDS[card]}
                            resizeMode="contain"
                            style={searchResultCardSize()}
                        />
                        {exists > 0 && <StatusBadge card={this.state.cards[card]} />}
                    </View>
                </TouchableWithoutFeedback>
            )
        }
        return res;
    }
    render() {
        return (
            <View style={styles.container}>
                <FadeScaleImage resizeMode={"contain"} source={require("../assets/yugiohGif.gif")} style={{ width: Dimensions.get("window").width * 1.1, zIndex: 0, position: "absolute", left: 0, right: 0, bottom: 0 }} />

                <Text style={{
                    fontWeight: "800",
                    fontSize: 25,
                    backgroundColor: "transparent",
                    paddingHorizontal: 20,
                    paddingVertical: 20,
                }}>{this.props.selectedDeck}</Text>
                <Text style={{
                    paddingVertical: 10,
                    paddingHorizontal: 20,
                    
                    fontWeight: "800",
                    fontSize: 20,
                    backgroundColor: "#FFF"
                }}>Main Deck: {this.state.quantities.monstersQuant + this.state.quantities.spellsQuant + this.state.quantities.trapsQuant} cards</Text>
                <DeckRulesNote deck={this.state.deck} />

                <SectionList
                    refreshing={this.state.refreshing}
                    onRefresh={this.handleRefresh}
                    renderItem={({ item }) => this.renderItem(item)}
                    stickySectionHeadersEnabled={false}
                    renderSectionHeader={({ section: { title } }) => (
                        <Text style={{
                            paddingVertical: 10,
                            fontWeight: "800",
                            fontSize: 20,
                            paddingHorizontal: 20,
                            backgroundColor: "transparent"
                        }}>{title}: {this.state.quantities[`${title.toLowerCase()}Quant`]} cards</Text>
                    )}
                    sections={[
                        { title: 'Monsters', data: [this.state.monsters] },
                        { title: 'Spells', data: [this.state.spells] },
                        { title: 'Traps', data: [this.state.traps] },
                    ]}
                    keyExtractor={(item, index) => item + index}
                    contentContainerStyle={{
                        justifyContent: "flex-start"
                    }}
                />

                <Dialog
                    visible={this.state.searchPopupVisible}
                    width={1.0}
                    height={0.80}

                    dialogAnimation={new SlideAnimation({
                        slideFrom: 'bottom',
                        useNativeDriver: true
                    })}
                    dialogStyle={{ position: 'absolute', bottom: 0 }}

                    onTouchOutside={() => {
                        this.setState({ searchPopupVisible: false })
                        this.props.navigation.setParams({ requestingSearch: false, type: "" }); // keeps searchRequestId, so it won't reopen
                    }}
                >
                    <DialogContent style={{ flex: 1 }}>
                        {/* The "card added" checkmark sits over the carousel even while invisible,
                            so it must let taps through to the card underneath. */}
                        <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, zIndex: 5 }}>
                            {/* Animate a View around the icon, not the icon itself: on phones the animation
                                updates its target directly, which icon components no longer support. */}
                            <Animated.View
                                pointerEvents="none"
                                style={{
                                    position: "absolute", left: Dimensions.get("window").width / 2 - 75, top: Dimensions.get("window").height * 0.60 / 2 - 75,
                                    opacity: this.checkmark.interpolate({ inputRange: [0, 0.5, 1, 1.6, 2], outputRange: [0, 1, 1, 1, 0] }),
                                    transform: [{ scale: this.checkmark.interpolate({ inputRange: [0, 1, 1.4, 2], outputRange: [0.3, 1, 1.1, 0.3] }) }],
                                }}
                            >
                                <Icon name="check-circle" color={"#FFF"} size={150} />
                            </Animated.View>
                        </View>

                        {!this.state.loading ? <CoverFlow
                            style={{ flex: 1 }}
                            onChange={() => true}
                            // The carousel takes every touch for swiping, so taps on a card arrive here.
                            onPress={this.addCardAtIndex}
                            spacing={100}
                            wingSpan={80}
                            rotation={50}
                            midRotation={50}
                            scaleDown={0.8}
                            scaleFurther={0.75}
                            perspective={800}
                            initialSelection={0}
                        >
                            {this.getCards()}
                        </CoverFlow> : <ActivityIndicator color={"rgb(130, 69, 91)"} size={"large"} style={{ flex: 1 }} />}


                        {/* <View style={{ flex: 1 / 10 }}> */}
                        <View style={{ ...styles.deckSearchContainer, marginBottom: 5 }}>
                            <TextInput placeholderTextColor={"black"} placeholder={"Search names or card text..."} style={styles.deckSearchTextInput} onChangeText={this.onSearchChange} onSubmitEditing={this.onSubmit} onFocus={this.resetViewsToDefault} returnKeyType={"search"} autoCorrect={false} autoCapitalize={"none"} />
                            <FadeScaleImage source={require("../assets/searchIcon.png")} style={styles.searchIcon} />
                        </View>
                        <KeyboardSpacer />
                        {/* </View> */}
                    </DialogContent>
                </Dialog>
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
                    <DialogContent style={{ flex: 1 }}>
                        <ExaminePopupContent updateCardQuantity={this.updateCardQuantity} dismissExaminePopup={() => this.setState({ popUpVisible: false })} selectedCard={this.state.selectedCard} selectedCard={this.state.selectedCard} user={this.props.user} selectedDeck={this.props.selectedDeck} />
                    </DialogContent>
                </Dialog>
            </View >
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

export default connect(mapStateToProps, mapDispatchToProps)(MainDeckDeckConstructor);

const styles = StyleSheet.create({
    deckSearchTextInput: {
        alignItems: "center",
        left: 6,
        color: "#6F8FA9"
    },
    deckSearchContainer: {
        shadowColor: 'black',
        backgroundColor: "#FFF",
        shadowOffset: { height: 5, width: 5 },
        shadowOpacity: 0.4,
        shadowRadius: 5,
        borderRadius: 5,
        width: "95%",
        height: 41,
        // top: 94,
        justifyContent: "center",
        // zIndex: 10,
        alignSelf: "center"
    },

    item: {
        width: 64 * 2.5,
        height: 90 * 2.5,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: '#fff',
        borderRadius: 10,
    },
    
    container: {
        flex: 1,
        backgroundColor: '#FFF',
        marginBottom: 49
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
        backgroundColor: 'white',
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
