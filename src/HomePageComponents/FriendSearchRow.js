import React, { Component } from "react"

import { View, FlatList, Text, StyleSheet, Dimensions, Image, Animated, Alert } from "react-native"
import Button from '../components/PlainButton';
import defaultAvatarImage from "../../assets/default-image.jpg"
let FriendRequestLoadingSmall = require("../../assets/friendRequestLoadingSmall.gif")

export default class FriendSearchRow extends Component {
    constructor(props) {
        super(props)
        // A request sent earlier shows as already sent.
        const sent = !!(props.item && props.item.requestSent)
        this.state = { loadingImageOpacity: new Animated.Value(0), contentOpacity: new Animated.Value(0), buttonText: sent ? "Sent!" : "Add Friend", sending: false, sent }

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
            this.setState({ sent: true, buttonText: "Sent!" })
        } catch (err) {
            Alert.alert("Couldn't send the friend request", "Check your connection and try again.")
        } finally {
            this.sending = false
            this.setState({ sending: false })
        }
    }


    render() {
        const { username, imageURL } = this.props.item
        return (
            <View style={{ width: "100%", height: 120, flexDirection: "row" }}>
                <Animated.View
                    style={{ opacity: this.state.contentOpacity, flexDirection: "row" }}
                >
                    <Image
                        style={{
                            width: 80,
                            height: 80,
                            borderRadius: 40,
                            borderColor: "#000000",
                            marginLeft: "5%"
                        }}
                        onLoad={this.handleContentLoad}
                        source={imageURL ? { uri: imageURL } : defaultAvatarImage} />
                    <View style={{ flexDirection: "column", justifyContent: "flex-start", alignItems: "flex-start" }}>
                        <Animated.Text
                            style={{
                                fontWeight: 'bold',
                                backgroundColor: 'transparent',
                                fontSize: 18,
                                left: 20,
                            }}
                        >{username}</Animated.Text>
                        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "flex-end", left: 20 }}>
                            <Button
                                title={this.state.buttonText}
                                titleStyle={{
                                    color: 'white',
                                    fontWeight: '500',
                                    fontSize: 12,
                                }}
                                buttonStyle={{
                                    backgroundColor: 'rgb(74, 130, 247)',
                                    marginTop: 10,
                                    borderRadius: 10,
                                    width: 80,
                                    height: 40,
                                    alignSelf: "flex-end"
                                }}
                                loading={this.state.sending}
                                disabled={this.state.sent}
                                disabledStyle={{ backgroundColor: 'rgb(74, 130, 247)', opacity: 0.6 }}
                                disabledTitleStyle={{ color: 'white' }}
                                onPress={this.sendFriendRequest}
                            />
                        </View>
                    </View>
                </Animated.View>
                <Animated.Image
                    pointerEvents="none"
                    resizeMode={"cover"}
                    onLoad={this.fadeInLoadingImage}
                    style={{
                        width: "100%", height: "80%", position: "absolute", left: 0, top: 0, opacity: this.state.loadingImageOpacity, zIndex: 10
                    }}
                    source={FriendRequestLoadingSmall} />
            </View>
        )
    }
}