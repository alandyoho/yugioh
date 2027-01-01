import React, { Component } from 'react';
import { TouchableOpacity, View, Image, Dimensions, StyleSheet, Text, Animated, TextInput, TouchableWithoutFeedback, Keyboard, LayoutAnimation, DeviceEventEmitter, ActivityIndicator, SectionList, Button } from "react-native"
import Alert from "./components/duelAlert"
import CoverFlow from './components/CardCarousel';
import searchCards from "./api/searchCards"
import { searchResultCardSize } from "./utils/cardSize"
import { FlatList } from 'react-native-gesture-handler';
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { retrieveCardsFromDeck, addCardsToDeck, deleteCard, removeCardsFromDeck, moveCardCopy, reorderDeckCards, setDeckToken } from "../backend/methods"
import SortableGrid from "./components/SortableGrid"
import { FadeScaleImage, ShakingImage } from './ComplexComponents';
import { SafeAreaView } from 'react-native-safe-area-context';
import CARDS from "./cards.js"
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation, SlideAnimation } from './components/Dialog';
import KeyboardSpacer from './components/KeyboardSpacer';
// import Icon from '@expo/vector-icons/Feather';
import Icon from '@expo/vector-icons/Feather'

import ExaminePopupContent from "./ExaminePopupContents"
import SearchFilters, { EMPTY_FILTERS, activeFilterCount } from "./components/SearchFilters"
import SearchResultsGrid from "./components/SearchResultsGrid"
import CardPreview from "./components/CardPreview"
import { cardSearchFilters } from "../backend/client"
import { DeckRulesNote, copiesElsewhere, explainAddResult, explainSideFull, StatusBadge } from "./DeckRulesNote"
import { SIDE_MAX } from "../server/shared/side-deck"
import { colors, radius, type } from './ui/theme';
import { deckLoaded, onDeckLoaded } from './utils/sharedDeck';
import DeckTitle from './components/DeckTitle';
import { updateSelectedDeck } from './actions';
import DeckStatsDialog from './components/DeckStatsDialog';
import ShareDeckDialog from './components/ShareDeckDialog';
import TokenPickerDialog from './components/TokenPickerDialog';
// How search results can be sorted; ATK, DEF and Level only make sense for monsters.
const SORTS = [
    { key: "relevance", label: "Best match" },
    { key: "name", label: "Name" },
    { key: "atk", label: "ATK" },
    { key: "def", label: "DEF" },
    { key: "level", label: "Level" },
]
class MainDeckDeckConstructor extends Component {
    constructor(props) {
        super(props);
        this.state = {
            search: "",
            cards: {},
            total: 0,
            loadingMore: false,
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
            loading: false,
            overviewPopupVisible: false,
            quantities: { monstersQuant: 0, spellsQuant: 0, trapsQuant: 0 },
            shaking: false,
            searchPopupVisible: false,
            // Search: filters, their choices for the section being searched, grid or carousel.
            filters: EMPTY_FILTERS,
            filtersOpen: false,
            filterOptions: null,
            resultsView: "grid",
            searched: false,
            sort: "relevance",
            previewCard: null,
        }
    }


    componentDidMount = () => {
        this.refreshCards()
        this.stopSharing = onDeckLoaded(this.showDeck)
        this.stopFocus = this.props.navigation.addListener("focus", () => this.refreshCards()) // cards move between the deck pages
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
        this.showDeck(deck)
        deckLoaded(deck, this.showDeck)
    }
    showDeck = (deck) => {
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
        this.setState({ monsters, spells, traps, refreshing: false, quantities: { monstersQuant, spellsQuant, trapsQuant }, deck })
    }

    loadFilterOptions = async (type) => {
        try {
            const filterOptions = await cardSearchFilters(type)
            if (type === this.searchedType) this.setState({ filterOptions })
        } catch (err) {
            // No card library on the server: the Filters button stays hidden.
        }
    }
    // Only the newest search's results are shown: an older, slower one finishing later is ignored.
    search = async (cardName, filters = this.state.filters, sort = this.state.sort) => {
        const id = (this.searchId = (this.searchId || 0) + 1)
        this.setState({ loading: true })
        try {
            const { data: cards, total } = await searchCards({ name: cardName, type: this.props.navigation.state.params.type, filters, sort })
            if (id === this.searchId && cards) this.setState({ cards, total: total || Object.keys(cards).length, searched: true })
        } catch (err) {
            console.error(err)
        }
        if (id === this.searchId) this.setState({ loading: false })
    }
    // The next 50 results of the current search, when it has more. Called near the end of the
    // grid or the carousel.
    loadMore = async () => {
        const { cards, total, loading, loadingMore, search, filters, sort } = this.state
        const have = Object.keys(cards).length
        if (loading || loadingMore || !have || have >= total) return
        const id = this.searchId
        this.setState({ loadingMore: true })
        try {
            const { data: more } = await searchCards({ name: search, type: this.props.navigation.state.params.type, filters, sort, offset: have })
            if (id === this.searchId && more) this.setState(s => ({ cards: { ...s.cards, ...more } }))
        } catch (err) {
            console.warn(err)
        }
        if (id === this.searchId) this.setState({ loadingMore: false })
    }
    componentWillUnmount() {
        clearTimeout(this.searchTimer)
        if (this.stopFocus) this.stopFocus()
        if (this.stopSharing) this.stopSharing()
    }
    // Searches a moment after typing stops, so each letter doesn't start a search.
    onSearchChange = (search) => {
        this.setState({ search })
        this.searchSoon(search, this.state.filters)
    }
    onFiltersChange = (filters) => {
        this.setState({ filters })
        this.searchSoon(this.state.search, filters)
    }
    // Best match, then name, then (monsters only) the highest ATK, DEF or Level first.
    sortChoices = () => (this.state.cardType === "monsters" ? SORTS : SORTS.slice(0, 2))
    nextSort = () => {
        const choices = this.sortChoices()
        const sort = choices[(choices.findIndex((c) => c.key === this.state.sort) + 1) % choices.length].key
        this.setState({ sort })
        clearTimeout(this.searchTimer)
        if (this.state.searched) this.search(this.state.search, this.state.filters, sort)
    }
    // With filters set, an empty search box browses every card that passes them.
    searchSoon = (search, filters) => {
        clearTimeout(this.searchTimer)
        const words = search.trim().length >= 2
        const filtered = activeFilterCount({ ...filters, hideForbidden: false }) > 0
        if (!words && !filtered) {
            this.searchId = (this.searchId || 0) + 1 // drops a search still on its way
            this.setState({ cards: {}, total: 0, searched: false, loading: false })
            return
        }
        this.searchTimer = setTimeout(() => this.search(search, filters), 300)
    }
    // Copies of each card already in the deck, Main, Extra and Side, by name.
    copiesInDeck = () => {
        const counts = {}
        const deck = this.state.deck || {}
        for (const card of [...(deck.mainDeck || []), ...(deck.extraDeck || []), ...(deck.sideDeck || [])]) counts[card.name] = (counts[card.name] || 0) + (Number(card.quantity) || 1)
        return counts
    }
    renderResults = () => {
        if (this.state.previewCard) {
            const card = this.state.previewCard
            return <CardPreview card={card} copies={this.copiesInDeck()[card.name] || 0} onClose={() => this.setState({ previewCard: null })}
                onAdd={async (c) => { this.setState({ previewCard: null }); await this.addCard(c) }} />
        }
        if (this.state.filtersOpen) {
            return <SearchFilters type={this.state.cardType} options={this.state.filterOptions} filters={this.state.filters} onChange={this.onFiltersChange} />
        }
        if (this.state.loading && !Object.keys(this.state.cards).length) return <ActivityIndicator color={colors.accent} size={"large"} style={{ flex: 1 }} />
        if (this.state.resultsView === "grid") {
            return <SearchResultsGrid cards={Object.values(this.state.cards)} total={this.state.total} loadingMore={this.state.loadingMore} onEndReached={this.loadMore}
                inDeck={this.copiesInDeck()} onPress={this.addCard} onLongPress={(previewCard) => { Keyboard.dismiss(); this.setState({ previewCard }) }}
                emptyText={this.state.searched ? "No cards match." : "Type a name or card text, or open Filters to browse. Tap a card to add it, hold it to read it."} />
        }
        return this.state.loading ? <ActivityIndicator color={colors.accent} size={"large"} style={{ flex: 1 }} /> : (
            <CoverFlow
                style={{ flex: 1 }}
                onChange={(index) => { if (index >= Object.keys(this.state.cards).length - 5) this.loadMore() }}
                // The carousel takes every touch for swiping, so taps on a card arrive here.
                onPress={this.addCardAtIndex}
                onLongPress={this.previewCardAtIndex}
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
            </CoverFlow>
        )
    }
    // Where a tapped card goes: the Main or Extra Deck (by its kind), or the Side Deck.
    renderAddTo = () => {
        if (this.state.filtersOpen) return null
        const side = (this.state.deck && this.state.deck.sideDeck) || []
        return (
            <View style={styles.addTo}>
                <Text style={styles.addToLabel}>Add to</Text>
                {[["Deck", false], [`Side Deck (${side.reduce((n, c) => n + (Number(c.quantity) || 1), 0)}/${SIDE_MAX})`, true]].map(([title, intoSide]) => {
                    const on = !!this.state.intoSide === intoSide
                    return (
                        <TouchableOpacity key={String(intoSide)} onPress={() => this.setState({ intoSide })} style={[styles.toolbarButton, { marginLeft: 8 }, on && { backgroundColor: colors.accent }]}
                            accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Add cards to the ${intoSide ? "Side Deck" : "deck"}`}>
                            <Text style={[styles.toolbarText, { marginLeft: 0 }, on && { color: colors.onAccent }]}>{title}</Text>
                        </TouchableOpacity>
                    )
                })}
            </View>
        )
    }
    moveToSide = async (card) => {
        this.setState({ popUpVisible: false })
        try {
            if (!await moveCardCopy({ username: this.props.user.username, deck: this.props.selectedDeck, card, from: "mainDeck", to: "sideDeck" })) explainSideFull()
        } catch (err) {
            Alert.alert("Couldn't move the card", "Check your connection and try again.")
        }
        await this.refreshCards()
    }
    renderSearchToolbar = () => {
        const count = activeFilterCount(this.state.filters)
        const results = Math.max(this.state.total, Object.keys(this.state.cards).length)
        return (
            <View style={styles.searchToolbar}>
                {this.state.filterOptions && (
                    <TouchableOpacity onPress={() => { Keyboard.dismiss(); this.setState({ filtersOpen: !this.state.filtersOpen, previewCard: null }) }} style={[styles.toolbarButton, (this.state.filtersOpen || count > 0) && styles.toolbarButtonOn]}
                        accessibilityRole="button" accessibilityLabel={this.state.filtersOpen ? "Show results" : `Filters${count ? `, ${count} set` : ""}`}>
                        <Icon name={this.state.filtersOpen ? "check" : "sliders"} size={15} color={(this.state.filtersOpen || count > 0) ? colors.onAccent : colors.accent} />
                        <Text style={[styles.toolbarText, (this.state.filtersOpen || count > 0) && { color: colors.onAccent }]}>{this.state.filtersOpen ? `Show ${results} result${results === 1 ? "" : "s"}` : `Filters${count ? ` (${count})` : ""}`}</Text>
                    </TouchableOpacity>
                )}
                <View style={{ flex: 1 }} />
                {!this.state.filtersOpen && !this.state.previewCard && (
                    <TouchableOpacity onPress={this.nextSort} style={[styles.toolbarButton, { marginRight: 8 }]}
                        accessibilityRole="button" accessibilityLabel={`Sort: ${(SORTS.find((c) => c.key === this.state.sort) || SORTS[0]).label}`} accessibilityHint="Tap for the next way to sort">
                        <Icon name="bar-chart-2" size={15} color={colors.accent} />
                        <Text style={styles.toolbarText}>{(SORTS.find((c) => c.key === this.state.sort) || SORTS[0]).label}</Text>
                    </TouchableOpacity>
                )}
                {!this.state.filtersOpen && !this.state.previewCard && (
                    <TouchableOpacity onPress={() => this.setState({ resultsView: this.state.resultsView === "grid" ? "carousel" : "grid" })} style={styles.toolbarButton}
                        accessibilityRole="button" accessibilityLabel={this.state.resultsView === "grid" ? "Show as carousel" : "Show as grid"}>
                        <Icon name={this.state.resultsView === "grid" ? "layers" : "grid"} size={15} color={colors.accent} />
                    </TouchableOpacity>
                )}
            </View>
        )
    }
    expandCard = async (cardInfo) => {
        this.setState({ selectedCard: cardInfo, popUpVisible: true })
    }
    addCard = async (card) => {
        this.animateIcon()
        explainAddResult(await addCardsToDeck({ username: this.props.user.username, deck: this.props.selectedDeck, card, ...(this.state.intoSide ? { list: "sideDeck" } : {}) }), card)
        await this.refreshCards()
    }

    onSubmit = async () => {
        clearTimeout(this.searchTimer)
        if (this.state.search.trim() !== "" || activeFilterCount({ ...this.state.filters, hideForbidden: false }) > 0) {
            await this.search(this.state.search)
        }
    }
    deleteCard = async (card) => {
        await deleteCard({ username: this.props.user.username, deck: this.props.selectedDeck, card })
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
    // Editing drags cards sideways, so swiping to the next page waits until it's done.
    allowSwipes = (shaking) => this.props.navigation.setOptions({ swipeEnabled: !shaking })
    presentImage = () => {

    }
    // One card in the deck grid. In edit mode its button is off, so holding it starts a drag
    // (see SortableGrid), and its red X still removes it.
    renderDeckCard = (item) => {
        const size = Dimensions.get('window').width / 6
        const card = item["card_images"] && <ShakingImage presentImage={this.presentImage} storedCards={this.props.storedCards} deleteCard={this.deleteCard} item={item} shaking={this.state.shaking} source={item["card_images"][0]["image_url_small"]} style={{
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
        const key = { Monsters: "monsters", Spells: "spells", Traps: "traps" }[title]
        this.setState({ [key]: cards })
        try {
            await reorderDeckCards({ username: this.props.user.username, deck: this.props.selectedDeck, list: "mainDeck", ids: cards.map(c => c.id) })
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
    // Open the search when the + menu sends a new request. Reacting to the flag alone
    // reopened the popup right after closing it, before the cleared flag arrived.
    openSearchIfRequested(prevParams) {
        const params = this.props.navigation.state.params || {}
        if (params.requestingSearch && params.searchRequestId !== (prevParams || {}).searchRequestId) {
            // A different section (monsters, spells, traps) starts a fresh search: its filters differ.
            const fresh = params.type !== this.searchedType
            this.searchedType = params.type
            this.setState({ searchPopupVisible: true, intoSide: !!params.intoSide, cardType: params.type, shaking: false, previewCard: null, ...(fresh ? { filters: EMPTY_FILTERS, filtersOpen: false, filterOptions: null, cards: {}, searched: false, search: "", sort: "relevance" } : {}) })
            if (fresh) this.loadFilterOptions(params.type)
        }
    }
    componentDidUpdate(prevProps, prevState) {
        if (prevState.shaking !== this.state.shaking) this.allowSwipes(this.state.shaking)
        this.openSearchIfRequested(prevProps.navigation.state.params)
    }

    addCardAtIndex = (index) => {
        const keys = Object.keys(this.state.cards)
        if (keys.length && keys[index] !== undefined) this.addCard(this.state.cards[keys[index]])
    }
    // Holding the centered card in the carousel: read it up close, as in the grid.
    previewCardAtIndex = (index) => {
        const keys = Object.keys(this.state.cards)
        if (keys.length && keys[index] !== undefined) { Keyboard.dismiss(); this.setState({ previewCard: this.state.cards[keys[index]] }) }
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
            <SafeAreaView style={styles.container} edges={["top"]}>

                <View style={{ flexDirection: "row", alignItems: "center", paddingRight: 16 }}>
                    <DeckTitle username={this.props.user.username} deck={this.props.selectedDeck} onRenamed={this.props.updateSelectedDeck} />
                    <TouchableOpacity onPress={() => this.setState({ tokenVisible: true })} style={[styles.headerIcon, { marginRight: 8 }]}
                        accessibilityRole="button" accessibilityLabel="Deck Token picture" hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                        <Icon name="hexagon" size={18} color={colors.accent} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => this.setState({ statsVisible: true })} style={[styles.headerIcon, { marginRight: 8 }]}
                        accessibilityRole="button" accessibilityLabel="Deck stats" hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                        <Icon name="bar-chart-2" size={18} color={colors.accent} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => this.setState({ shareVisible: true })} style={styles.headerIcon}
                        accessibilityRole="button" accessibilityLabel="Share deck" hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                        <Icon name="send" size={18} color={colors.accent} />
                    </TouchableOpacity>
                </View>
                <DeckStatsDialog visible={!!this.state.statsVisible} deck={this.state.deck} name={this.props.selectedDeck} onClose={() => this.setState({ statsVisible: false })} />
                {this.state.tokenVisible && <TokenPickerDialog deckName={this.props.selectedDeck} current={(this.state.deck && this.state.deck.token) || null}
                    onPick={async token => {
                        await setDeckToken({ username: this.props.user.username, deck: this.props.selectedDeck, token })
                        this.setState(s => ({ deck: { ...(s.deck || {}), token } }))
                    }}
                    onClose={() => this.setState({ tokenVisible: false })} />}
                {this.state.shareVisible && <ShareDeckDialog username={this.props.user.username} deck={this.props.selectedDeck} onClose={() => this.setState({ shareVisible: false })} />}
                {this.state.shaking &&
                    <View style={styles.editBar}>
                        <Icon name="move" size={16} color={colors.onAccent} />
                        <Text style={styles.editBarText}>Drag to move · tap the red X to remove</Text>
                        <TouchableOpacity onPress={this.toggleDeleteMode} accessibilityRole="button" accessibilityLabel="Done"
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} style={styles.editBarButton}>
                            <Text style={styles.editBarButtonText}>Done</Text>
                        </TouchableOpacity>
                    </View>}
                <Text style={styles.section}>Main Deck: {this.state.quantities.monstersQuant + this.state.quantities.spellsQuant + this.state.quantities.trapsQuant} cards</Text>
                <DeckRulesNote deck={this.state.deck} />

                <SectionList
                    refreshing={this.state.refreshing}
                    onRefresh={this.handleRefresh}
                    renderItem={({ item, section }) => this.renderItem(item, section.title)}
                    scrollEnabled={!this.state.dragging}
                    stickySectionHeadersEnabled={false}
                    renderSectionHeader={({ section: { title } }) => (
                        <Text style={styles.section}>{title}: {this.state.quantities[`${title.toLowerCase()}Quant`]} cards</Text>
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
                                <Icon name="check-circle" color={colors.accent} size={150} />
                            </Animated.View>
                        </View>

                        {this.renderResults()}
                        {this.renderSearchToolbar()}
                        {this.renderAddTo()}


                        {/* <View style={{ flex: 1 / 10 }}> */}
                        <View style={{ ...styles.deckSearchContainer, marginBottom: 5 }}>
                            <Icon name="search" size={16} color={colors.textMuted} />
                            <TextInput keyboardAppearance="dark" accessibilityLabel="Search cards" placeholderTextColor={colors.textFaint} placeholder={"Search names or card text..."} style={styles.deckSearchTextInput} value={this.state.search} onChangeText={this.onSearchChange} onSubmitEditing={this.onSubmit} onFocus={() => this.setState({ filtersOpen: false, previewCard: null })} returnKeyType={"search"} autoCorrect={false} autoCapitalize={"none"} />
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
                    <DialogContent style={{ flex: 1, paddingTop: 14, paddingBottom: 0 }}>
                        <ExaminePopupContent elsewhere={copiesElsewhere(this.state.deck, this.state.selectedCard, "mainDeck")} moves={[{ title: "Move 1 to Side Deck", onPress: () => this.moveToSide(this.state.selectedCard) }]} updateCardQuantity={this.updateCardQuantity} dismissExaminePopup={() => this.setState({ popUpVisible: false })} selectedCard={this.state.selectedCard} selectedCard={this.state.selectedCard} user={this.props.user} selectedDeck={this.props.selectedDeck} />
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

export default connect(mapStateToProps, mapDispatchToProps)(MainDeckDeckConstructor);

const styles = StyleSheet.create({
    addTo: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, marginBottom: 8 },
    addToLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "600" },
    section: { ...StyleSheet.flatten(type.section), paddingVertical: 10, paddingHorizontal: 20 },
    headerIcon: { width: 38, height: 38, borderRadius: 19, borderWidth: 1.5, borderColor: colors.accent, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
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
    deckSearchTextInput: {
        flex: 1,
        height: "100%",
        fontSize: 15,
        color: colors.text,
    },
    deckSearchContainer: {
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        width: "95%",
        height: 44,
        paddingHorizontal: 12,
        alignSelf: "center",
        borderRadius: radius.control,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surfaceAlt,
    },

    container: {
        flex: 1,
        // The background is DeckPager's, behind all three pages.
    },
    searchToolbar: {
        flexDirection: "row",
        alignItems: "center",
        width: "95%",
        alignSelf: "center",
        marginVertical: 6,
    },
    toolbarButton: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 6,
        paddingHorizontal: 12,
        minHeight: 36,
        borderRadius: radius.control,
        borderWidth: 1.5,
        borderColor: colors.accent,
        backgroundColor: colors.surface,
    },
    toolbarButtonOn: {
        backgroundColor: colors.accent,
    },
    toolbarText: {
        marginLeft: 6,
        fontWeight: "700",
        color: colors.accent,
    },
});
