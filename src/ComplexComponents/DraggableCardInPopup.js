import React, { Component } from "react";
import { StyleSheet, PanResponder, Animated, Image, TouchableOpacity, Dimensions } from "react-native";
import * as Haptics from 'expo-haptics';
import FadeScaleImage from "./FadeScaleImage"
import { zoneUnderFinger, nearestZone, liftFor } from "../utils/dropZone"

export default class DraggableCardInPopup extends Component {
    constructor(props) {
        super(props);
        this.state = {
            pan: new Animated.ValueXY(),
            selectedCard: false,
            opacity: new Animated.Value(1),
            popupZoneHeight: Dimensions.get("window").height,
            overReturnToHand: false
            //Step 1
        }


        this.panResponder = PanResponder.create({    //Step 2
            onStartShouldSetPanResponder: () => true,
            onPanResponderTerminationRequest: () => false,
            onPanResponderGrant: (evt, gestureState) => {
                this.moved = false
                this.props.toggleHandZone()
                this.setState({ selectedCard: true })
                // Over the board the card shrinks to the bottom of its slot (see render); draw it
                // just above the fingertip, so the zone under the finger stays in view.
                this.liftY = 0
                const startY = gestureState.y0
                if (this.cardView && this.cardView.measure) {
                    this.cardView.measure((x, y, width, height, pageX, pageY) => {
                        this.liftY = liftFor(startY, pageY + height + 10)
                        console.log("popup drag: picked up", this.props.location, "lift", this.liftY)
                    })
                }
            },
            onMoveShouldSetPanResponder: (evt, gestureState) => {
                return Math.abs(gestureState.dy) > 50
            },
            onPanResponderMove: (evt, gestureState) => {
                if (Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8) this.moved = true
                if (this.overPopup(gestureState)) {
                    this.props.dispelInfiniteTsukuyomi()
                } else {
                    this.props.createInfiniteTsukuyomi()
                }
                const closestSpot = this.closestSpot(gestureState)
                if (closestSpot) {
                    this.props.highlightClosestZone(closestSpot.location)
                } else {
                    this.props.clearZoneBackgrounds()
                }
                const overReturnToHand = !!closestSpot && closestSpot.location[0] === "cancel"
                if (overReturnToHand !== this.state.overReturnToHand) {
                    this.setState({ overReturnToHand })
                }
                // Over the popup the card stays under the finger: its bands are aimed at with the card.
                // Over the board it is drawn just above the fingertip.
                const x = Number.isFinite(gestureState.dx) ? gestureState.dx : 0
                const y = (Number.isFinite(gestureState.dy) ? gestureState.dy : 0) + (this.overPopup(gestureState) ? 0 : (this.liftY || 0))
                this.state.pan.setValue({ x, y })
            },
            onPanResponderRelease: (evt, gestureState) => {
                // Picking the card up turned drag mode on, so always turn it off again, even
                // when the card is let go without landing anywhere.
                this.props.toggleHandZone()
                this.setState({ selectedCard: false, overReturnToHand: false })
                const closestSpot = (Math.abs(gestureState.dx) > 1 || Math.abs(gestureState.dy) > 1) ? this.closestSpot(gestureState) : null
                console.log("popup drag: let go", this.props.location, "->", closestSpot ? closestSpot.location : "nowhere")
                if (closestSpot && !this.staysPut(closestSpot.location[0])) {
                    Animated.timing(this.state.opacity, {
                        toValue: 0,
                        duration: 500,
                    }).start();
                    this.props.manageCardInPopup([this.props.location, 0], closestSpot.location, this.props.item)
                    this.props.clearPopupZoneBackgrounds()
                    this.props.clearZoneBackgrounds()
                } else {
                    this.putBack()
                }
                Animated.spring(this.state.pan, { toValue: { x: 0, y: 0 } }).start();
            },
            // iOS can take the touch away mid-drag (an edge swipe, a scroll starting). That is not
            // a drop: the card goes back into the popup.
            onPanResponderTerminate: () => {
                console.log("popup drag: interrupted", this.props.location)
                this.props.toggleHandZone()
                this.setState({ selectedCard: false, overReturnToHand: false })
                this.putBack()
                Animated.spring(this.state.pan, { toValue: { x: 0, y: 0 } }).start();
            }
        })
    }
    // The top of the screen is the popup's own targets; below that, the board.
    overPopup = (gesture) => gesture.moveY < this.state.popupZoneHeight * 0.40
    closestSpot = (gesture) => {
        if (this.overPopup(gesture)) {
            return zoneUnderFinger(this.props.popupZoneCoords, gesture.moveX, gesture.moveY) || nearestZone(this.props.popupZoneCoords, gesture.moveX, gesture.moveY)
        }
        return zoneUnderFinger(this.props.coords, gesture.moveX, gesture.moveY)
    }
    // Dropped where it already is (its own popup's row, its own zone on the board, or the Extra
    // Deck onto the Main Deck, which is refused): nothing moves, so the card must not fade out.
    staysPut = (target) => {
        const from = this.props.location
        const zoneOf = { SendToBanishedZone: "banishedZone", SendToGraveyard: "graveyard", MainDeckView: "mainDeck", ExtraDeckView: "extraDeck" }
        return target === from || zoneOf[from] === target || (from === "ExtraDeckView" && target === "MainDeckView")
    }
    // The row reuses each slot for whichever card is now in that place, so a slot that faded
    // out a card that moved away must show the next card.
    componentDidUpdate(prevProps) {
        if (prevProps.item !== this.props.item) this.state.opacity.setValue(1)
    }
    // Let go over nothing: show the popup again, with the card back in its row.
    putBack = () => {
        this.props.clearPopupZoneBackgrounds()
        this.props.clearZoneBackgrounds()
        this.props.dispelInfiniteTsukuyomi()
    }
    examineCard = () => {
        if (this.moved) return
        Haptics.impactAsync("heavy")
        this.props.examineCard(this.props.item, null, this.props.location)
    }
    // A tap opens the card too. In a row long enough to scroll (the Deck), a finger held still
    // on an iPhone can start the row scrolling, which cancels the hold, so holding alone isn't
    // reliable there.
    openCard = () => {
        // Letting go of a dragged card isn't a tap (the web app reports both).
        if (this.moved) return
        Haptics.selectionAsync()
        this.props.examineCard(this.props.item, null, this.props.location)
    }
    componentDidMount() {
        this.props.dispelInfiniteTsukuyomi()
        console.log("in draggable card in popup, this.props.storedCard", this.props.storedCards)
    }
    // The card's size: the grid's (props.size), or the old row's 97.5 by 195.
    size = () => this.props.size || { width: 150 * 0.65, height: 300 * 0.65 }
    render() {
        return (
            <Animated.View
                {...this.panResponder.panHandlers}
                ref={view => { this.cardView = view }}
                collapsable={false}
                style={[this.state.pan.getLayout(), { height: this.props.size ? this.props.size.height : Dimensions.get("window").height * 0.20, flexDirection: "column", justifyContent: "flex-end", alignItems: "center", opacity: (this.props.dragBegin) ? (this.state.selectedCard ? this.state.opacity : 0) : (this.props.inDreamState ? 0 : this.state.opacity) }]}>
                <TouchableOpacity onPress={this.openCard} onLongPress={this.examineCard} activeOpacity={0.8} style={{ flexDirection: "column", justifyContent: "flex-end", alignItems: "center", width: this.size().width, height: this.size().height }}>
                    <FadeScaleImage
                        source={{ uri: this.props.storedCards[this.props.item.id] ? this.props.storedCards[this.props.item.id] : this.props.item.card_images[0].image_url_small }}
                        resizeMode={"contain"} style={((this.props.dragBegin && this.state.selectedCard && this.props.inDreamState && !this.state.overReturnToHand) ? { width: this.size().width / 2, height: this.size().height / 2, alignSelf: "center", bottom: -10, zIndex: 500 } : { width: this.size().width, height: this.size().height, alignSelf: "center", bottom: this.props.size ? 0 : -20 })} />
                </TouchableOpacity>
            </Animated.View>
        );
    }
}