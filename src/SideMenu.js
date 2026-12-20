import React, { Component } from "react"
import { ScrollView, StyleSheet, View, Dimensions, Image, Text, Animated, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TouchableOpacity } from "react-native-gesture-handler";
import { auth } from "../backend/client"
import * as Haptics from 'expo-haptics';
import defaultAvatarImage from "../assets/default-image.jpg"
import Icon from '@expo/vector-icons/MaterialCommunityIcons'

import FriendsIcon from '@expo/vector-icons/FontAwesome5'

import SettingsIcon from '@expo/vector-icons/Octicons'

import LogOutIcon from '@expo/vector-icons/SimpleLineIcons'

import BackIcon from '@expo/vector-icons/Entypo'

export default class CustomSideMenu extends Component {
    // Close the menu, then open what was picked, so the popup isn't covered by the open menu.
    choose = (open) => {
        if (this.props.closeMenu) this.props.closeMenu()
        if (open) open()
    }
    // Shows "Leaving…" and ignores repeat taps while the duel room is cleaned up.
    handleLeaveDuel = async () => {
        if (this.leaving) return
        this.leaving = true
        this.setState({ leaving: true })
        try {
            await this.props.leaveDuel()
        } finally {
            this.leaving = false
            if (this.mounted !== false) this.setState({ leaving: false })
        }
    }
    componentWillUnmount() { this.mounted = false }
    logOut = () => {
        auth.signOut()
        this.props.navigation.navigate("Auth")
    }
    handleLongPress = (type) => {
        Haptics.impactAsync("heavy")
        if (type === "preferences") {
            this.props.toggleSettingsPopup()
        } else if (type === "friends") {
            this.props.toggleFriendsPopup()
        } else if (type === "profile") {
            this.props.toggleProfilePopup()
        }
    }
    renderScreen = () => {
        if (this.props.screen === "HomePage") {
            return (
                <React.Fragment>

                    <TouchableOpacity onPress={() => this.choose(this.props.toggleProfilePopup)} onLongPress={() => this.handleLongPress("profile")}>
                        <Image style={{
                            width: 130,
                            height: 130,
                            borderRadius: 63,
                            borderWidth: 2,
                            borderColor: "#000000",
                            marginBottom: 10,
                        }} source={(this.props.user.imageURL ? { uri: this.props.user.imageURL } : defaultAvatarImage)}
                        />

                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => this.choose(this.props.toggleProfilePopup)} onLongPress={() => this.handleLongPress("profile")} style={styles.tabContainerTouchableOpacity}>
                        <View style={styles.tabContainerContents}>
                            <Icon
                                name="face-man-profile"
                                color={"black"}
                                size={20}
                                style={{ paddingRight: 10 }}
                            />
                            <Text style={styles.tabContainerText}>Profile</Text>
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => this.choose(this.props.toggleFriendsPopup)} onLongPress={() => this.handleLongPress("friends")} style={styles.tabContainerTouchableOpacity}>
                        <View style={styles.tabContainerContents}>
                            <FriendsIcon
                                name="user-friends"
                                color={"black"}
                                size={20}
                                style={{ paddingRight: 10 }}

                            />
                            <Text style={styles.tabContainerText}>Friends</Text>
                        </View>
                    </TouchableOpacity>

                    <TouchableOpacity onPress={() => this.choose(this.props.toggleSettingsPopup)} onLongPress={() => this.handleLongPress("preferences")} style={styles.tabContainerTouchableOpacity}>
                        <View style={styles.tabContainerContents}>
                            <SettingsIcon
                                name="gear"
                                color={"black"}
                                size={20}
                                style={{ paddingRight: 10 }}

                            />
                            <Text style={styles.tabContainerText}>Preferences</Text>
                        </View>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={this.logOut} style={styles.tabContainerTouchableOpacity}>
                        <View style={styles.tabContainerContents}>
                            <LogOutIcon
                                name="logout"
                                color={"black"}
                                size={20}
                                style={{ paddingRight: 10 }}

                            />
                            <Text style={styles.tabContainerText}>Log Out</Text>
                        </View>
                    </TouchableOpacity>
                </React.Fragment>
            )
        } else if (this.props.screen === "DuelingRoomPage") {
            return (

                <TouchableOpacity disabled={!!(this.state && this.state.leaving)} onPress={this.handleLeaveDuel} style={styles.tabContainerTouchableOpacity}>
                    <View style={styles.tabContainerContents}>
                        {this.state && this.state.leaving ?
                            <ActivityIndicator size="small" color="black" style={{ paddingRight: 10 }} /> :
                            <BackIcon
                                name="back"
                                color={"black"}
                                size={20}
                                style={{ paddingRight: 10 }}
                            />}
                        <Text style={styles.tabContainerText}>{this.state && this.state.leaving ? "Leaving…" : "Leave Duel"}</Text>
                    </View>
                </TouchableOpacity>
            )
        } else if (this.props.screen === "DeckConstructorPage") {
            return (
                <TouchableOpacity onPress={this.props.goHome} style={styles.tabContainerTouchableOpacity}>
                    <View style={styles.tabContainerContents}>
                        <BackIcon
                            name="back"
                            color={"black"}
                            size={20}
                            style={{ paddingRight: 10 }}
                        />
                        <Text style={styles.tabContainerText}>Home</Text>
                    </View>
                </TouchableOpacity>
            )

        }
    }
    render() {
        return (
            <ScrollView style={styles.scrollViewContainer}
                scrollEnabled={false}
                contentContainerStyle={{
                    flex: 1,
                    flexDirection: "column",
                    justifyContent: "flex-end",
                    backgroundColor: 'black'
                }}>
                <SafeAreaView style={styles.safeAreaViewContainer} forceInset={{ top: 'always', horizontal: 'never' }}>
                    <View style={styles.tabContainer}>
                        {
                            this.renderScreen()
                        }

                    </View>
                </SafeAreaView>
            </ScrollView >

        )
    }
}


const styles = StyleSheet.create({
    scrollViewContainer: {
        backgroundColor: "#FFF"
    },
    safeAreaViewContainer: {
        flex: 1,
        backgroundColor: "#FFF"
    },
    tabContainer: {
        flex: 1,
        paddingLeft: 20,
        flexDirection: "column",
        justifyContent: "flex-end",
        backgroundColor: "#FFF"
    },

    tabContainerTouchableOpacity: {
        // borderWidth: 2,
        // borderColor: "#fff",
        padding: 20
    },
    tabContainerContents: {
        flexDirection: "row",
        justifyContent: "flex-start",
        alignItems: "center",
    },
    tabContainerImage: {
        width: 25,
        height: 25
    },
    tabContainerText: {
        fontSize: 20,
        color: "black",
        fontWeight: "800"
    }


});

