import React, { Component } from "react"
import { StyleSheet, View, Dimensions, Image, Text, Animated, TouchableOpacity, TouchableWithoutFeedback, Alert } from 'react-native';
import { colors, radius } from './ui/theme';
import { firestore } from '../backend/client';
import { myDuels } from '../backend/client';
import { openDuelInvites, declineDuelInvite, setOpenRoom } from '../backend/methods';
import { registerForPushNotifications, onNotificationOpened, getDuelOnScreen } from './utils/pushNotifications';
import Button from './components/PlainButton';
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { createUser } from "./actions"
import PhotoReel from './PhotoReel';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from './components/Dialog';
import { DuelingRoomSelectPage, DeckSelectPage, DeckSelectPopup, SettingsPopup } from "./HomePageComponents"
import { updateSelectedDeck, updatePreferences, updateUser, updateFriendsList, addFriendToList } from "./actions"
import SideMenu from "./ComplexComponents/SideMenuWithButton"
import CustomSideMenu from "./SideMenu"
import { createAudioPlayer } from 'expo-audio';
import { FadeImage } from "./ComplexComponents"
import * as Haptics from 'expo-haptics';
import EditProfileForm from "./HomePageComponents/EditProfileForm"
import FriendsPopup from "./HomePageComponents/FriendsPopup"
import setNativeProps from './utils/setNativeProps';



class HomePage extends Component {
    constructor() {
        super()
        this.state = {
            duelingRoomSelectPageVisible: false,
            deckSelectPageVisible: false,
            duelingRoomSelectPageOpacity: new Animated.Value(1),
            deckSelectPopupOpacity: new Animated.Value(0),
            duelingRoomSelectPageZPosition: 3,
            deckSelectPopupZPosition: 2,
            type: "",
            settingsPopupVisible: false,
            profilePopupVisible: false,
            friendsPopupVisible: false,
            animatedValue: new Animated.Value(0),
            FadeViewZIndex: 20
        }
        this.soundObject = null;
        this.animatedValue = new Animated.Value(0)
        this.duelingRoomButtonAnimatedValue = new Animated.Value(1)
        this.deckConstructorButtonAnimatedValue = new Animated.Value(1)

    }
    async componentDidMount() {
        console.log("(7)", this.props.storedCards)
        //now we have the cards in redux, all we need to do, when rendering image, check if exists in redux, if it does, render from file system, otherwise, render from card's url

        if (this.props.preferences.musicEnabled) {
            await this.loadAndEnableAudio()
        }
        setTimeout(() => {
            Animated.spring(this.animatedValue, {
                toValue: -400,
                duration: 400,
            }).start();
            setTimeout(() => {
                setNativeProps(this.fadeView, { zIndex: -1 })
            }, 400)
        }, 1000)
        this.watchDuelInvites()
        registerForPushNotifications(this.props.user && this.props.user.username)
        // "It's your turn": into that duel, if it's still going. Another one on screen is paused.
        this.stopNotificationTaps = onNotificationOpened(async (data) => {
            if (!data || data.type !== 'yourTurn' || !this.props.user) return
            if (!data.room || getDuelOnScreen() === data.room) return
            const { duels } = await myDuels(this.props.user.username).catch(() => ({ duels: [] }))
            const duel = duels.find((d) => d.room === data.room)
            if (!duel) return
            if (getDuelOnScreen()) {
                this.props.navigation.navigate("HomePage")
                // The duel screen has to close before it opens again for the other duel.
                for (let i = 0; i < 40 && getDuelOnScreen(); i++) await new Promise((resolve) => setTimeout(resolve, 50))
            }
            this.returnToDuel(duel)
        })
    }
    // ---- duel invites from friends ----
    // The player's own profile is watched live; a new invite whose room is still open pops up
    // with Join (pick a deck, then into the duel), Decline (the host is told) or Not now (it
    // stays at the top of Dueling Rooms). Only on the home screen, never in the middle of a duel.
    watchDuelInvites = () => {
        const username = this.props.user && this.props.user.username
        if (!username) return
        this.promptedInvites = new Set()
        this.latestInvites = []
        this.unsubscribeUser = firestore.collection("users").doc(username).onSnapshot((doc) => {
            this.latestInvites = (doc.exists && doc.data().duelInvites) || []
            // An invite that was taken up, turned down or closed is forgotten, so a new one
            // from the same friend pops up again. "Not now" keeps it listed, so it stays quiet.
            for (const room of this.promptedInvites) if (!this.latestInvites.includes(room)) this.promptedInvites.delete(room)
            this.offerDuelInvites()
        })
        if (this.props.navigation && this.props.navigation.addListener) {
            this.unsubscribeFocus = this.props.navigation.addListener("focus", () => this.offerDuelInvites())
        }
    }
    onHomeScreen = () => {
        const nav = this.props.navigation
        return !nav || typeof nav.isFocused !== "function" || nav.isFocused()
    }
    offerDuelInvites = async () => {
        const fresh = this.latestInvites.filter((room) => !this.promptedInvites.has(room))
        if (!fresh.length || this.offeringInvite || !this.onHomeScreen()) return
        this.offeringInvite = true
        try {
            const open = await openDuelInvites(this.props.user.username, fresh)
            const invite = open[0]
            if (!invite || !this.onHomeScreen()) return
            this.promptedInvites.add(invite.room)
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => { })
            Alert.alert(`${invite.username} invited you to a ${invite.match ? "Match (best of 3)" : "duel"}`, "Join, and pick the deck you'll play with.", [
                { text: "Not now", style: "cancel" },
                { text: "Decline", style: "destructive", onPress: () => declineDuelInvite({ username: this.props.user.username, room: invite.room }).catch(() => { }) },
                { text: "Join", onPress: () => this.acceptDuelInvite(invite.room) },
            ])
        } catch (err) {
            // Offline for a moment: the next update tries again.
        } finally {
            this.offeringInvite = false
        }
    }
    // Straight to the deck picker, set to join that room.
    acceptDuelInvite = (room) => {
        this.setState({ friendsPopupVisible: false })
        this.openDuelingRoomSelect()
        this.fadeOutDuelingRoomSelectPage({ room, username: this.props.user.username })
    }
    // From Friends: pick a deck, then a room opens that only this friend can join.
    inviteToDuel = (friend) => {
        this.setState({ friendsPopupVisible: false })
        this.openDuelingRoomSelect()
        this.fadeOutDuelingRoomSelectPage({ invite: friend.username })
    }
    loadAndEnableAudio = async () => {
        try {
            if (!this.soundObject) {
                this.soundObject = createAudioPlayer(require('../assets/yugioh-theme2.mp3'));
                this.soundObject.loop = true;
            }
            this.soundObject.play();
            // Your sound is playing!
        } catch (error) {
            // An error occurred!
        }
    }
    stopAudio = async () => {
        try {
            this.soundObject && this.soundObject.pause()

        } catch (err) {

        }

        // await this.soundObject.unloadAsync()
    }
    enableAudio = async () => {
        await this.loadAndEnableAudio()
    }
    componentWillUnmount() {
        if (this.unsubscribeUser) this.unsubscribeUser()
        if (this.unsubscribeFocus) this.unsubscribeFocus()
        if (this.stopNotificationTaps) this.stopNotificationTaps()
        if (this.soundObject) {
            this.soundObject.remove();
            this.soundObject = null;
        }
    }
    fadeOutDuelingRoomSelectPage = (type) => {
        Animated.timing(this.state.duelingRoomSelectPageOpacity, { toValue: 0, useNativeDriver: true, }).start();
        Animated.timing(this.state.deckSelectPopupOpacity, { toValue: 1, useNativeDriver: true, }).start();
        this.setState({ duelingRoomSelectPageZPosition: 2, deckSelectPopupZPosition: 3, type })
    }
    // Always open on the room list, fully shown, with the deck picker hidden. Going into a duel
    // closes this popup partway through its fade, which used to leave both pages half
    // see-through the next time it opened.
    openDuelingRoomSelect = () => {
        this.state.duelingRoomSelectPageOpacity.stopAnimation()
        this.state.deckSelectPopupOpacity.stopAnimation()
        this.state.duelingRoomSelectPageOpacity.setValue(1)
        this.state.deckSelectPopupOpacity.setValue(0)
        this.setState({ duelingRoomSelectPageVisible: true, duelingRoomSelectPageZPosition: 3, deckSelectPopupZPosition: 2, type: "" })
    }
    // Back into a duel that's still going: the server kept the Deck and hand, so the duel screen
    // picks up where it was (it asks the server, which recognizes a duel already dealt).
    returnToDuel = async ({ room, hosting }) => {
        this.setState({ duelingRoomSelectPageVisible: false })
        await Promise.all([this.stopAudio(), setOpenRoom(this.props.user.username, room, hosting).catch(() => { })])
        this.props.navigation.navigate("DraggableDuelingRoomPage", { enableAudio: this.enableAudio, room, hosting })
    }
    resetState = () => {
        Animated.timing(this.state.duelingRoomSelectPageOpacity, { toValue: 1, useNativeDriver: true, }).start();
        Animated.timing(this.state.deckSelectPopupOpacity, { toValue: 0, useNativeDriver: true, }).start();
        this.setState({ duelingRoomSelectPageZPosition: 3, deckSelectPopupZPosition: 2, type: "" })
    }
    dismissSettingsPopup = async () => {
        this.setState({ settingsPopupVisible: false });
        if (this.props.preferences.musicEnabled) {
            try {
                await this.enableAudio()

            } catch (err) {
                await this.loadAndEnableAudio()
            }
        } else {
            await this.stopAudio()
        }
    }
    handleLongPress = (type) => {
        Haptics.impactAsync("heavy")
        if (type === "DeckConstructor") {
            this.setState({ deckSelectPageVisible: true })
        } else {
            this.openDuelingRoomSelect()
        }
    }
    toggleFriendsPopup = () => {

        this.setState({ friendsPopupVisible: !this.state.friendsPopupVisible })
    }
    toggleProfilePopup = () => {
        this.setState({ profilePopupVisible: !this.state.profilePopupVisible })
    }
    handlePressIn = (type) => {
        Animated.timing(this[type + "ButtonAnimatedValue"], {
            toValue: 0.90,
            duration: 250
        }).start()
    }
    handlePressOut = (type) => {
        Animated.timing(this[type + "ButtonAnimatedValue"], {
            toValue: 1,
            friction: 3,
            tension: 40,
            duration: 250
        }).start()
    }
    render() {
        const deckConstructorAnimatedStyle = {
            transform: [{ scale: this.deckConstructorButtonAnimatedValue }]
        }
        const duelingRoomAnimatedStyle = {
            transform: [{ scale: this.duelingRoomButtonAnimatedValue }]
        }
        const { user, navigation, updateSelectedDeck } = this.props
        const { duelingRoomSelectPageVisible, deckSelectPageVisible, settingsPopupVisible, friendsPopupVisible, profilePopupVisible } = this.state
        return (
            <SideMenu openMenuOffset={Math.min(Dimensions.get("window").width * 0.66, 280)} menu={<CustomSideMenu screen={"HomePage"} navigation={navigation} CustomSideMenu={Dimensions.get("window").width / 3} toggleSettingsPopup={() => this.setState({ settingsPopupVisible: true })} toggleFriendsPopup={this.toggleFriendsPopup} toggleProfilePopup={this.toggleProfilePopup} user={this.props.user} />}>
                <View style={styles.container}>
                    <Animated.View style={{ position: "absolute", flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "center", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "transparent", zIndex: 20 }} ref={v => this.fadeView = v}>

                        {/* <Animated.View style={{ position: "absolute", backgroundColor: interpolateColor, flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "center", left: 0, right: 0, top: 0, bottom: 0, zIndex: this.state.FadeViewZIndex }}> */}
                        <Animated.View style={{ position: "absolute", left: this.animatedValue, top: 0, bottom: 0, width: Dimensions.get("window").width / 2, backgroundColor: colors.danger, justifyContent: "center", alignItems: 'flex-end' }}>
                            <Image source={require("../assets/loadingGifAdvanced1.png")} style={{ height: 100, width: 50 }} />
                        </Animated.View>
                        <Animated.View style={{ position: "absolute", right: this.animatedValue, top: 0, bottom: 0, width: Dimensions.get("window").width / 2, backgroundColor: colors.danger, justifyContent: "center", alignItems: 'flex-start' }}>
                            <Image source={require("../assets/loadingGifAdvanced2.png")} style={{ height: 100, width: 50 }} />
                        </Animated.View>

                    </Animated.View>
                    <PhotoReel />
                    <View style={{ height: 100, marginBottom: 25, width: "100%", flexDirection: "row", justifyContent: "center", alignItems: "center" }}>
                        <FadeImage source={require("../assets/yugiohLogo.png")} resizeMode="contain" style={{ width: "80%" }} />
                    </View>
                    <TouchableWithoutFeedback
                        onPressIn={() => this.handlePressIn("deckConstructor")}
                        onPressOut={() => this.handlePressOut("deckConstructor")}
                        onLongPress={() => this.handleLongPress("DeckConstructor")}
                        onPress={() => this.setState({ deckSelectPageVisible: true })}
                    >
                        <Animated.View style={[{
                            backgroundColor: colors.accent,
                            marginTop: 10,
                            borderRadius: radius.control,
                            width: Dimensions.get("window").width - 64,
                            height: 50,
                            alignSelf: "center",
                            justifyContent: "center",
                            alignItems: "center"
                        }, deckConstructorAnimatedStyle]}>
                            <Text style={{
                                color: colors.white,
                                fontWeight: '800',
                                fontSize: 18,
                            }}>Deck Constructor</Text>
                        </Animated.View>
                    </TouchableWithoutFeedback>
                    <TouchableWithoutFeedback
                        onPressIn={() => this.handlePressIn("duelingRoom")}
                        onPressOut={() => this.handlePressOut("duelingRoom")}
                        onPress={() => this.openDuelingRoomSelect()}
                        onLongPress={() => this.handleLongPress("DuelingRoom")}
                    >
                        <Animated.View style={[{
                            backgroundColor: colors.accent,
                            marginTop: 10,
                            borderRadius: radius.control,
                            width: Dimensions.get("window").width - 64,
                            height: 50,
                            alignSelf: "center",
                            justifyContent: "center",
                            alignItems: "center"
                        }, duelingRoomAnimatedStyle]}>
                            <Text style={{
                                color: colors.white,
                                fontWeight: '800',
                                fontSize: 18,
                            }}>Dueling Room</Text>
                        </Animated.View>
                    </TouchableWithoutFeedback>

                    {/* <Button
                        title="Dueling Room"
                        titleStyle={{
                            color: colors.white,
                            fontWeight: '800',
                            fontSize: 18
                        }}
                        buttonStyle={{
                            backgroundColor: colors.accent,
                            marginTop: 10,
                            borderRadius: radius.control,
                            width: Dimensions.get("window").width - 64,
                            height: 50,
                            alignSelf: "center"
                        }}
                        loading={false}
                        onPress={() => this.openDuelingRoomSelect()}
                        onLongPress={() => this.handleLongPress("DuelingRoom")}

                    /> */}
                    <Dialog
                        visible={deckSelectPageVisible}
                        width={0.88}
                        height={0.60}
                        dialogAnimation={new ScaleAnimation({
                            initialValue: 0, // optional
                            useNativeDriver: true, // optional
                        })}
                        onTouchOutside={() => {
                            this.setState({ deckSelectPageVisible: false });
                        }}
                    >
                        <DialogContent style={{ flex: 1 }}>
                            <DeckSelectPage user={user} navigation={navigation} updateSelectedDeck={updateSelectedDeck} dismissDeckSelectPage={() => this.setState({ deckSelectPageVisible: false })} disableAudio={this.stopAudio} enableAudio={this.enableAudio} />
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        visible={duelingRoomSelectPageVisible}
                        width={0.88}
                        height={0.60}

                        dialogAnimation={new ScaleAnimation({
                            initialValue: 0, // optional
                            useNativeDriver: true, // optional
                        })}
                        onTouchOutside={() => {
                            this.setState({ duelingRoomSelectPageVisible: false });
                            this.resetState()
                        }}
                        dialogStyle={{ width: Dimensions.get('window').width, height: Dimensions.get("window").height * 0.60, backgroundColor: "transparent", borderRadius: radius.card }}
                    >
                        <DialogContent style={{ flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "flex-start", backgroundColor: "transparent" }}>
                            <Animated.View style={{ flex: 1, zIndex: this.state.duelingRoomSelectPageZPosition, opacity: this.state.duelingRoomSelectPageOpacity, width: Dimensions.get('window').width * 0.88, height: Dimensions.get("window").height * 0.60, backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}>
                                <DuelingRoomSelectPage user={user} dismissDuelingRoomSelectPage={() => this.setState({ duelingRoomSelectPageVisible: false })} fadeOutDuelingRoomSelectPage={this.fadeOutDuelingRoomSelectPage} returnToDuel={this.returnToDuel} />
                            </Animated.View>
                            <Animated.View style={{ flex: 1, zIndex: this.state.deckSelectPopupZPosition, opacity: this.state.deckSelectPopupOpacity, width: Dimensions.get('window').width * 0.88, height: Dimensions.get("window").height * 0.60, backgroundColor: colors.surface, borderRadius: radius.card, padding: 16, position: "absolute" }}>
                                <DeckSelectPopup user={user} navigation={navigation} dismissDuelingRoomSelectPage={() => this.setState({ duelingRoomSelectPageVisible: false })} updateSelectedDeck={this.props.updateSelectedDeck} resetState={this.resetState} type={this.state.type} disableAudio={this.stopAudio} enableAudio={this.enableAudio} preferences={this.props.preferences} />
                            </Animated.View>
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        visible={settingsPopupVisible}
                        width={0.88}
                        height={205}

                        dialogAnimation={new ScaleAnimation({
                            initialValue: 0, // optional
                            useNativeDriver: true, // optional
                        })}
                        onTouchOutside={this.dismissSettingsPopup}
                    >
                        <DialogContent style={{ flex: 1 }}>
                            <SettingsPopup updatePreferences={this.props.updatePreferences} preferences={this.props.preferences} loadAndEnableAudio={this.loadAndEnableAudio} />
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        // visible={profilePopupVisible}
                        visible={friendsPopupVisible}

                        children={[]}
                        onTouchOutside={this.toggleFriendsPopup}
                        dialogAnimation={new ScaleAnimation({
                            initialValue: 0, // optional
                            useNativeDriver: true, // optional
                        })}
                        width={0.90}
                        height={0.60}
                        dialogStyle={{ width: Dimensions.get('window').width, height: Dimensions.get("window").height * 0.60, backgroundColor: "transparent", borderRadius: radius.card }}
                    >
                        <DialogContent style={{ flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "flex-start", backgroundColor: "transparent" }}>
                            <View style={{ width: Dimensions.get('window').width * 0.90, height: Dimensions.get("window").height * 0.60, backgroundColor: colors.surface, borderRadius: radius.card, overflow: "hidden", paddingTop: 8 }}>
                                <FriendsPopup user={this.props.user} inviteToDuel={this.inviteToDuel} friendsList={this.props.friendsList} updateFriendsList={this.props.updateFriendsList} addFriendToList={this.props.addFriendToList} />
                            </View>
                        </DialogContent>
                    </Dialog>
                    <Dialog
                        // visible={profilePopupVisible}
                        visible={profilePopupVisible}

                        children={[]}
                        onTouchOutside={this.toggleProfilePopup}
                        dialogAnimation={new ScaleAnimation({
                            initialValue: 0, // optional
                            useNativeDriver: true, // optional
                        })}
                        width={0.88}
                        height={Math.min(Dimensions.get("window").height * 0.85, 600)}
                    // dialogStyle={{ backgroundColor: "transparent", width: Dimensions.get("window").width * 0.80, height: Dimensions.get("window").height * 0.80 }}
                    >
                        <DialogContent style={{ flex: 1, flexDirection: "row", justifyContent: "center", alignItems: "flex-start", backgroundColor: colors.white }}>
                            <EditProfileForm user={this.props.user} updateUser={this.props.updateUser} />
                        </DialogContent>
                    </Dialog>

                </View>
            </SideMenu>
        )
    }
}

const styles = StyleSheet.create({
    panelStyles: {
        flex: 1,
        backgroundColor: colors.white,
        flexDirection: "column",
        justifyContent: "flex-start",
        alignItems: 'center',
        borderTopLeftRadius: 25,
        borderTopRightRadius: 25,
        padding: 20
    },
    container: {
        flex: 1,
        backgroundColor: colors.text,
        justifyContent: 'center',
        alignItems: 'center'
    },
});

const mapStateToProps = (state) => {
    const { user, cards, preferences, friendsList, storedCards } = state
    return { user, cards, preferences, friendsList, storedCards }
};
const mapDispatchToProps = dispatch => (
    bindActionCreators({
        createUser,
        updateSelectedDeck, updatePreferences,
        updateUser, updateFriendsList, addFriendToList
    }, dispatch)
);

export default connect(mapStateToProps, mapDispatchToProps)(HomePage);