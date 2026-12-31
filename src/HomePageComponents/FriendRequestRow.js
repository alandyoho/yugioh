import React, { Component } from "react"

import { Animated } from "react-native"
import Alert from "../components/duelAlert"
import PlayerRowLayout from "./PlayerRowLayout"
import AppButton from "../ui/AppButton"

export default class FriendRow extends Component {
    constructor() {
        super()
        this.state = { loadingImageOpacity: new Animated.Value(0), contentOpacity: new Animated.Value(0), pending: null }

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
    // Confirm and Delete lock together while either is saving; the row goes away when it's done.
    respond = async (which, action) => {
        if (this.pending) return
        this.pending = which
        this.setState({ pending: which })
        try {
            await action(this.props.item)
        } catch (err) {
            Alert.alert("Couldn't update the friend request", "Check your connection and try again.")
        } finally {
            this.pending = null
            this.setState({ pending: null })
        }
    }
    addFriend = () => this.respond("confirm", this.props.addFriend)
    deleteFriendRequest = () => this.respond("delete", this.props.deleteFriendRequest)

    render() {
        return (
            <PlayerRowLayout stacked item={this.props.item} contentOpacity={this.state.contentOpacity} loadingOpacity={this.state.loadingImageOpacity}
                onImageLoad={this.handleContentLoad} onLoadingImageLoad={this.fadeInLoadingImage}>
                <AppButton size="small" variant="text" title="Delete" loading={this.state.pending === "delete"} disabled={this.state.pending === "confirm"} onPress={this.deleteFriendRequest} />
                <AppButton size="small" title="Confirm" loading={this.state.pending === "confirm"} disabled={this.state.pending === "delete"} onPress={this.addFriend} />
            </PlayerRowLayout>
        )
    }
}