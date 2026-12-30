import React, { Component } from "react";
import { StyleSheet, PanResponder, Animated, Image, TouchableOpacity, View, Text } from "react-native";
import * as Haptics from 'expo-haptics';
import FadeScaleImage from "./FadeScaleImage"
import CardFlip from '../react-native-card-flip';
import { zoneUnderFinger, liftFor } from "../utils/dropZone"
import { fieldCardScale, zoneStyle } from '../utils/screenSize';
import { palette } from '../ui/terminal';

// The card's picture box, taller than a zone: the card is moved up by half the difference to sit
// in the zone's middle.
const CARD_HEIGHT = 100

export default class DraggableCardOnField extends Component {
    constructor(props) {
        super(props);
        this.state = {
            pan: new Animated.ValueXY(),
            overReturnToHand: false
        };
        this.shouldStartDrag = (gestureState) => {
            const moved = Math.abs(gestureState.dy) > 20 || Math.abs(gestureState.dx) > 20
            return this.props.user ? (this.props.user === this.props.item.user && moved) : moved
        }
        this.panResponder = PanResponder.create({    //Step 2
            // onStartShouldSetPanResponder: () => this.props.user ? (this.props.user === this.props.item.user) : true,
            onStartShouldSetPanResponder: () => true,
            onPanResponderTerminationRequest: () => false,
            onPanResponderGrant: (evt, gestureState) => {
                this.dragging = false
                this.props.raiseSelectedZone(this.props.zoneLocation)
                this.props.toggleHandZone()
                // Draw the card just above the fingertip, so the zone under the finger stays in view.
                this.liftY = 0
                const startY = gestureState.y0
                if (this.cardView && this.cardView.measure) {
                    this.cardView.measure((x, y, width, height, pageX, pageY) => {
                        this.liftY = liftFor(startY, pageY + height)
                    })
                }
            },
            onMoveShouldSetPanResponder: (evt, gestureState) => this.shouldStartDrag(gestureState),
            // The card's tap handler takes the gesture first; claim it here, before the tap
            // handler is asked, once the finger has moved far enough to be a drag.
            onMoveShouldSetPanResponderCapture: (evt, gestureState) => this.shouldStartDrag(gestureState),
            onPanResponderMove: (evt, gestureState) => {
                if (!this.dragging && (Math.abs(gestureState.dx) > 8 || Math.abs(gestureState.dy) > 8)) {
                    this.dragging = true
                    this.props.onDragStart && this.props.onDragStart(this.props.item, "field", this.props.zoneLocation)
                }
                // do whatever you need here
                // be sure to return the Animated.event as it returns a function
                const closestSpot = this.closestSpot(gestureState)
                if (closestSpot) {
                    this.props.highlightClosestZone(closestSpot.location)
                    if (closestSpot.location[0] === "cancel") {
                        if (!this.state.overReturnToHand) {
                            this.setState({ overReturnToHand: true })
                        }
                    } else {
                        if (this.state.overReturnToHand) {
                            this.setState({ overReturnToHand: false })
                        }
                    }
                } else {
                    this.props.clearZoneBackgrounds()
                    if (this.state.overReturnToHand) this.setState({ overReturnToHand: false })
                }
                // Over the opponent's side in your Battle Phase: dropping here declares an attack.
                const attacking = !closestSpot && this.attackPossible(gestureState)
                if (attacking !== !!this.overOpponent) {
                    this.overOpponent = attacking
                    if (this.props.onAttackHover) this.props.onAttackHover(attacking)
                }
                this.state.pan.setValue({ x: Number.isFinite(gestureState.dx) ? gestureState.dx : 0, y: (Number.isFinite(gestureState.dy) ? gestureState.dy : 0) + (this.liftY || 0) })
            },
            onPanResponderRelease: (evt, gestureState) => {
                this.props.toggleHandZone()
                this.props.clearZoneBackgrounds()
                this.props.lowerSelectedZone(this.props.zoneLocation)
                if (this.state.overReturnToHand) this.setState({ overReturnToHand: false })

                const closestSpot = this.closestSpot(gestureState)
                const attacking = !closestSpot && this.attackPossible(gestureState)
                this.endAttackHover()
                if (closestSpot) {
                    this.props.manageCardOnField(this.props.zoneLocation, closestSpot.location, this.props.item)
                    // this.props.presentCardOptions(closestSpot.location, this.props.item)
                } else if (attacking) {
                    this.props.declareAttack(this.props.zoneLocation)
                }

                Animated.spring(            //Step 1
                    this.state.pan,         //Step 2
                    { toValue: { x: 0, y: 0 } }     //Step 3
                ).start();
            },
            // iOS can take the touch away mid-drag: the card goes back to its zone.
            onPanResponderTerminate: () => {
                this.endAttackHover()
                this.props.toggleHandZone()
                this.props.clearZoneBackgrounds()
                this.props.lowerSelectedZone(this.props.zoneLocation)
                if (this.state.overReturnToHand) this.setState({ overReturnToHand: false })

                Animated.spring(            //Step 1
                    this.state.pan,         //Step 2
                    { toValue: { x: 0, y: 0 } }     //Step 3
                ).start();
            }
        });
    }
    examineCard = () => {
        Haptics.impactAsync("heavy")
        this.props.examineCard(this.props.item, this.props.zoneLocation)
    }
    attackPossible = (gesture) => !!(this.props.canDeclareAttack && this.props.isOverOpponent &&
        this.props.canDeclareAttack(this.props.zoneLocation) && this.props.isOverOpponent(gesture.moveY))
    endAttackHover = () => {
        if (this.overOpponent && this.props.onAttackHover) this.props.onAttackHover(false)
        this.overOpponent = false
    }
    closestSpot = (gesture) => {
        return zoneUnderFinger(this.props.coords, gesture.moveX, gesture.moveY)
    }
    lastTap = null;
    handleDoubleTap = () => {
        if (this.props.user) {
            if (this.props.item.type === "Link Monster") return
        }

        const now = Date.now();
        const DOUBLE_PRESS_DELAY = 300;
        if (this.lastTap && (now - this.lastTap) < DOUBLE_PRESS_DELAY) {
            Haptics.impactAsync("heavy")
            this.props.flipCardPosition(this.props.zoneLocation)
        } else {
            this.lastTap = now;
        }
    }
    componentDidMount() {
        console.log("in draggableCardOnField...this.props.storedCards", this.props.storedCards)
    }
    render() {
        const materialCount = (this.props.item.xyzMaterials || []).length
        // The card's contents are drawn turned around, and the picture turns itself back the
        // same way: badges use the picture's turn (in Attack Position) so their numbers read upright.
        const uprightTurn = [{ rotate: this.props.user ? (this.props.user === this.props.host ? '180deg' : '0deg') : '180deg' }]
        return (
            <Animated.View
                {...this.panResponder.panHandlers}
                ref={view => { this.cardView = view }}
                collapsable={false}
                style={[this.state.pan.getLayout(), { marginTop: (zoneStyle().height - 2 - CARD_HEIGHT) / 2, flexDirection: "column", justifyContent: "center", alignItems: "center", zIndex: 10, transform: this.props.user ? (this.props.user === this.props.host ? [{ rotate: '180deg' }] : [{ rotate: "0deg" }]) : [{ rotate: "0deg" }] }]}>
                <TouchableOpacity onLongPress={this.examineCard} onPress={this.handleDoubleTap} style={{ flexDirection: "column", justifyContent: "center", alignItems: "center", transform: [...(this.props.user ? (this.props.item.user && this.props.user === this.props.item.user ? [{ rotate: "0deg" }] : [{ rotate: '180deg' }]) : [{ rotate: '180deg' }]), { scale: this.state.overReturnToHand ? 1 : fieldCardScale() }] }}>
                    {this.props.item.counters ? <View style={{ position: "absolute", width: 25, height: 25, backgroundColor: palette.base, borderWidth: 1, borderColor: palette.cyan, borderRadius: 12.5, left: 0, bottom: 0, zIndex: 30, justifyContent: "center", alignItems: "center", transform: uprightTurn }}>
                        <Text
                            numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 15, fontWeight: "800", color: palette.text }}>
                            {this.props.item.counters}
                        </Text>
                    </View> : <React.Fragment></React.Fragment>}
                    {/* Xyz Materials: the edges of the stacked cards behind it, and how many there are. */}
                    {materialCount > 0 && [...Array(Math.min(materialCount, 2))].map((_, k) => (
                        <View key={k} pointerEvents="none" style={{ position: "absolute", width: 50, height: 73, top: 13.5 + 4 * (k + 1), left: 4 * (k + 1), borderRadius: 3, borderWidth: 1, borderColor: "#B8860B", backgroundColor: "#5C3A1A" }} />
                    ))}
                    {materialCount > 0 && <View pointerEvents="none" accessibilityLabel={`${materialCount} Xyz Materials`} style={{ position: "absolute", width: 22, height: 22, backgroundColor: "#B8860B", borderRadius: 11, borderWidth: 1, borderColor: "#FFF", right: -6, top: 8, zIndex: 30, justifyContent: "center", alignItems: "center", transform: uprightTurn }}>
                        <Text style={{ fontSize: 13, fontWeight: "bold", color: "#FFF" }}>{materialCount}</Text>
                    </View>}
                    <FadeScaleImage
                        source={this.props.item.set ? require("../../assets/default_card.png") : { uri: this.props.storedCards[this.props.item.id] ? this.props.storedCards[this.props.item.id] : this.props.item.card_images[0].image_url_small }} resizeMode={"contain"}
                        style={[{ transform: (this.props.user && !this.props.item.defensePosition) ? (this.props.user === this.props.host ? [{ rotate: '180deg' }] : [{ rotate: "0deg" }]) : (this.props.item.defensePosition ? [{ rotate: '270deg' }] : [{ rotate: '180deg' }]) }, this.state.overReturnToHand ? { width: 150 * 0.65, height: 300 * 0.65 } : { width: 50, height: CARD_HEIGHT }]} />
                </TouchableOpacity>
            </Animated.View>
        );
    }
}