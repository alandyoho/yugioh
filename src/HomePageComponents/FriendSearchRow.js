import React, { Component } from "react"

import { Animated } from "react-native"
import Alert from "../components/duelAlert"
import PlayerRowLayout from "./PlayerRowLayout"
import AppButton from "../ui/AppButton"

export default class FriendSearchRow extends Component {
    constructor(props) {
        super(props)
        // A request sent earlier shows as already sent.
        const sent = !!(props.item && props.item.requestSent)
        this.state = { loadingImageOpacity: new Animated.Value(0), contentOpacity: new Animated.Value(0), sending: false, sent }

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
    // Spinner while sending, then "Sent!"; the button stays locked once a request has gone.
    sendFriendRequest = async () => {
        if (this.sending || this.state.sent) return
        this.sending = true
        this.setState({ sending: true })
        try {
            await this.props.sendFriendRequest(this.props.item)
            this.setState({ sent: true })
        } catch (err) {
            Alert.alert("Couldn't send the friend request", "Check your connection and try again.")
        } finally {
            this.sending = false
            this.setState({ sending: false })
        }
    }


    render() {
        return (
            <PlayerRowLayout item={this.props.item} contentOpacity={this.state.contentOpacity} loadingOpacity={this.state.loadingImageOpacity}
                onImageLoad={this.handleContentLoad} onLoadingImageLoad={this.fadeInLoadingImage}>
                <AppButton size="small" variant={this.state.sent ? "text" : "secondary"} icon={this.state.sent ? "check" : "user-plus"} title={this.state.sent ? "Sent" : "Add Friend"}
                    loading={this.state.sending} disabled={this.state.sent} onPress={this.sendFriendRequest} />
            </PlayerRowLayout>
        )
    }
}