import React, { Component } from "react"

import { Animated } from "react-native"
import PlayerRowLayout from "./PlayerRowLayout"
import AppButton from "../ui/AppButton"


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
            <PlayerRowLayout item={this.props.item} contentOpacity={this.state.contentOpacity} loadingOpacity={this.state.loadingImageOpacity}
                onImageLoad={this.handleContentLoad} onLoadingImageLoad={this.fadeInLoadingImage}>
                {this.props.onDecks &&
                    <AppButton size="small" variant="secondary" icon="layers" title="Decks" onPress={() => this.props.onDecks(this.props.item)}
                        accessibilityLabel={`See ${username}'s decks`} style={{ marginRight: 6 }} />}
                {this.props.duel && this.props.onWatch &&
                    <AppButton size="small" variant="secondary" icon="eye" title="Watch" onPress={() => this.props.onWatch(this.props.duel)}
                        accessibilityLabel={`Watch ${username}'s duel`} style={{ marginRight: 6 }} />}
                {this.props.onInvite &&
                    <AppButton size="small" icon="zap" title="Duel" onPress={() => this.props.onInvite(this.props.item)}
                        accessibilityLabel={`Invite ${username} to a duel`} />}
            </PlayerRowLayout>
        )
    }
}
