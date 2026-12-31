import React, { Component } from "react"

import { Animated } from "react-native"
import PlayerRowLayout from "./PlayerRowLayout"
import AppButton from "../ui/AppButton"
import { shown } from "../utils/playerNames"


export default class FriendRow extends Component {
    constructor() {
        super()
        this.state = { loadingImageOpacity: new Animated.Value(0), contentOpacity: new Animated.Value(0) }
    }

    fadeInLoadingImage = () => {
        Animated.timing(this.state.loadingImageOpacity, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
        }).start();
    }
    handleContentLoad = () => {
        setTimeout(() => {
            Animated.timing(this.state.loadingImageOpacity, {
                toValue: 0,
                duration: 500,
                useNativeDriver: true,
            }).start();
            Animated.timing(this.state.contentOpacity, {
                toValue: 1,
                duration: 500,
                useNativeDriver: true,
            }).start();
        }, 1000)
    }
    render() {
        const { username } = this.props.item
        return (
            <PlayerRowLayout stacked onOpen={this.props.onOpen && (() => this.props.onOpen(this.props.item))} item={this.props.item} contentOpacity={this.state.contentOpacity} loadingOpacity={this.state.loadingImageOpacity}
                onImageLoad={this.handleContentLoad} onLoadingImageLoad={this.fadeInLoadingImage}>
                {this.props.onDecks &&
                    <AppButton size="small" variant="secondary" title="Decks" onPress={() => this.props.onDecks(this.props.item)}
                        accessibilityLabel={`See ${shown(username)}'s decks`} />}
                {this.props.duel && this.props.onWatch &&
                    <AppButton size="small" variant="secondary" title="Watch" onPress={() => this.props.onWatch(this.props.duel)}
                        accessibilityLabel={`Watch ${shown(username)}'s duel`} />}
                {this.props.onInvite &&
                    <AppButton size="small" title="Duel" onPress={() => this.props.onInvite(this.props.item)}
                        accessibilityLabel={`Invite ${shown(username)} to a duel`} />}
            </PlayerRowLayout>
        )
    }
}
