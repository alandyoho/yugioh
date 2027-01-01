import React, { Component } from "react";
import { StyleSheet, PanResponder, Animated, Image, TouchableOpacity } from "react-native";
import * as Haptics from 'expo-haptics';
import FadeScaleImage from "./FadeScaleImage"
import { zoneUnderFinger } from "../utils/dropZone"

export default class DraggableCardInHand extends Component {
    constructor(props) {
        super(props);
        this.state = {
            pan: new Animated.ValueXY(),
            selectedCard: false,
            overReturnToHand: false  //Step 1
        };
        this.panResponder = PanResponder.create({    //Step 2
            onStartShouldSetPanResponder: (evt, g) => {
                return true
            },
            onPanResponderTerminationRequest: () => false,
            onPanResponderGrant: (evt, gestureState) => {
                this.dragging = false
                this.props.toggleHandZone()
                this.setState({ selectedCard: true })
                // The screen draws the dragged card above everything (see beginCardDrag).
                this.props.beginCardDrag && this.props.beginCardDrag(this.props.item, evt.nativeEvent.pageX, evt.nativeEvent.pageY)
            },
            onMoveShouldSetPanResponder: (evt, gestureState) => {
                // return !(gestureState.dx < 2 && gestureState.dy < 2 && Math.abs(gestureState.vx) < 5)
                return Math.abs(gestureState.dy) > 50
            },
            onPanResponderMove: (evt, gestureState) => {
                if (!this.dragging && (Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8)) {
                    this.dragging = true
                    this.props.onDragStart && this.props.onDragStart(this.props.item, "hand")
                }
                // do whatever you need here
                // be sure to return the Animated.event as it returns a function
                const closestSpot = this.closestSpot(gestureState)
                if (closestSpot) {
                    if (closestSpot.location[0] === "cancel") {
                        if (!this.state.overReturnToHand) {
                            this.setState({ overReturnToHand: true })
                        }
                    } else {
                        if (this.state.overReturnToHand) {
                            this.setState({ overReturnToHand: false })
                        }
                    }
                    this.props.highlightClosestZone(closestSpot.location)
                } else {
                    this.props.clearZoneBackgrounds()
                    if (this.state.overReturnToHand) this.setState({ overReturnToHand: false })
                }
                this.props.moveDraggedCard && this.props.moveDraggedCard(gestureState.moveX, gestureState.moveY)
            }
            ,
            onPanResponderRelease: (evt, gestureState) => {
                this.props.toggleHandZone()
                this.props.clearZoneBackgrounds()
                this.props.endCardDrag && this.props.endCardDrag()
                this.setState({ selectedCard: false })
                if (Math.abs(gestureState.dx) > 1 || Math.abs(gestureState.dy) > 1) {
                    const closestSpot = this.closestSpot(gestureState)
                    if (closestSpot && closestSpot.location[0] !== "cancel") {
                        this.props.presentHandOptions(closestSpot.location, this.props.item)
                    }
                } else {

                }
            },
            // iOS can take the touch away mid-drag (an edge swipe, a scroll starting). That is not
            // a drop: the card stays in the hand.
            onPanResponderTerminate: () => {
                this.props.toggleHandZone()
                this.props.clearZoneBackgrounds()
                this.props.endCardDrag && this.props.endCardDrag()
                this.setState({ selectedCard: false, overReturnToHand: false })
            }
        });
    }
    closestSpot = (gesture) => {
        return zoneUnderFinger(this.props.coords, gesture.moveX, gesture.moveY)
    }
    // A tap opens the card, like holding it; letting go of a dragged card isn't a tap.
    openCard = () => {
        if (this.dragging) { this.dragging = false; return }
        Haptics.selectionAsync()
        this.props.examineCard(this.props.item)
    }
    examineCard = () => {
        Haptics.impactAsync("heavy")
        this.props.examineCard(this.props.item)
    }
    render() {
        return (
            <Animated.View
                {...this.panResponder.panHandlers}
                style={[{ flex: 1, flexDirection: "column", justifyContent: "flex-end", alignItems: "center", opacity: this.state.selectedCard ? 0.25 : 1 }]}>
                <TouchableOpacity onPress={this.openCard} onLongPress={this.examineCard} activeOpacity={1} style={{ flexDirection: "column", justifyContent: "flex-start", alignItems: "center", width: 100, height: 200 }}>
                    <FadeScaleImage
                        source={{ uri: this.props.storedCards[this.props.item.id] ? this.props.storedCards[this.props.item.id] : this.props.item.card_images[0].image_url_small }}
                        resizeMode={"contain"} style={{ width: 100, height: 200, alignSelf: "center" }} />
                </TouchableOpacity>
            </Animated.View>
        );
    }
}