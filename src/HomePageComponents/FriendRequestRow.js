import React, { Component } from "react"

import { View, FlatList, Text, StyleSheet, Dimensions, Image, Animated, Alert } from "react-native"
import { Button } from 'react-native-elements';
import defaultAvatarImage from "../../assets/default-image.jpg"
let FriendRequestLoadingSmall = require("../../assets/friendRequestLoadingSmall.gif")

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
                                title="Confirm"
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
                                loading={this.state.pending === "confirm"}
                                disabled={this.state.pending === "delete"}
                                onPress={this.addFriend}
                            />
                            <Button
                                title="Delete"
                                titleStyle={{
                                    color: "rgb(142, 149, 156)",
                                    fontWeight: '500',
                                    fontSize: 12,
                                }}
                                buttonStyle={{
                                    backgroundColor: '#FFF',
                                    marginTop: 10,
                                    borderRadius: 10,
                                    borderColor: "rgb(142, 149, 156)",
                                    borderWidth: 1,
                                    marginLeft: 10,
                                    width: 80,
                                    height: 40,
                                    alignSelf: "flex-end"
                                }}
                                loading={this.state.pending === "delete"}
                                loadingProps={{ color: "rgb(142, 149, 156)" }}
                                disabled={this.state.pending === "confirm"}
                                onPress={this.deleteFriendRequest}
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