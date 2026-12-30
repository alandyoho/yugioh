import React, { Component } from "react"
import { StyleSheet, View, Image, Text, ActivityIndicator, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auth } from "../backend/client"
import { unregisterPushNotifications } from "./utils/pushNotifications"
import defaultAvatarImage from "../assets/default-image.jpg"
import Icon from '@expo/vector-icons/Feather'
import { colors } from './ui/theme';
import { colors as duel } from './ui/duelTheme';
import { codeVersion } from "./utils/appUpdates"

// The slide-out menu. On the home page: the player at the top (tap for Profile), then
// Friends and Preferences, with Log Out kept apart at the bottom. Elsewhere it holds one way back.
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
    logOut = async () => {
        // Stop this phone getting the player's invites, without holding up Log Out for long.
        await Promise.race([unregisterPushNotifications(), new Promise((resolve) => setTimeout(resolve, 3000))])
        auth.signOut()
        this.props.navigation.navigate("Auth")
    }
    // ink: the colour of the words and icon (light, on the dark menu inside a duel).
    renderRow = ({ icon, label, onPress, danger, busy, disabled, ink = colors.text }) => (
        <TouchableOpacity key={label} onPress={onPress} disabled={disabled} style={styles.row} accessibilityRole="button" accessibilityLabel={label}>
            {busy ? <ActivityIndicator size="small" color={ink} style={styles.rowIcon} /> :
                <Icon name={icon} size={20} color={danger ? DANGER : ink} style={styles.rowIcon} />}
            <Text style={[styles.rowText, { color: ink }, danger && { color: DANGER }]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    )
    renderScreen = () => {
        const { screen, user = {} } = this.props
        if (screen === "HomePage") {
            return (
                <View style={styles.column}>
                    <TouchableOpacity style={styles.player} onPress={() => this.choose(this.props.toggleProfilePopup)} accessibilityRole="button" accessibilityLabel="Profile">
                        <Image style={styles.avatar} source={user.imageURL ? { uri: user.imageURL } : defaultAvatarImage} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.name} numberOfLines={1}>{user.username || "Your profile"}</Text>
                            <Text style={styles.subtle}>View profile</Text>
                        </View>
                    </TouchableOpacity>
                    <View style={styles.divider} />
                    {this.renderRow({ icon: "users", label: "Friends", onPress: () => this.choose(this.props.toggleFriendsPopup) })}
                    {this.renderRow({ icon: "settings", label: "Preferences", onPress: () => this.choose(this.props.toggleSettingsPopup) })}
                    <View style={{ flex: 1 }} />
                    <View style={styles.divider} />
                    {this.renderRow({ icon: "log-out", label: "Log Out", onPress: this.logOut, danger: true })}
                    {/* Which code this phone runs: over-the-air updates (utils/appUpdates.js). */}
                    <Text style={[styles.subtle, { marginHorizontal: 8, marginTop: 4 }]}>{codeVersion()}</Text>
                </View>
            )
        }
        if (screen === "DuelingRoomPage") {
            const leaving = !!(this.state && this.state.leaving)
            return (
                <View style={styles.column}>
                    {this.props.pauseDuel && this.renderRow({ icon: "pause", label: "Pause Duel", onPress: this.props.pauseDuel, disabled: leaving, ink: duel.text })}
                    {this.props.pauseDuel && <Text style={[styles.subtle, { color: duel.textMuted, marginHorizontal: 8, marginBottom: 8 }]}>Come back to it from Dueling Rooms.</Text>}
                    {this.renderRow({ icon: "arrow-left", label: leaving ? "Leaving…" : "Leave Duel", onPress: this.handleLeaveDuel, busy: leaving, disabled: leaving, ink: duel.text })}
                </View>
            )
        }
        if (screen === "DeckConstructorPage") {
            return (
                <View style={styles.column}>
                    {this.renderRow({ icon: "home", label: "Home", onPress: this.props.goHome })}
                </View>
            )
        }
        return null
    }
    render() {
        return (
            <SafeAreaView style={[styles.container, this.props.screen === "DuelingRoomPage" && styles.duel]} edges={["top", "bottom", "left"]}>
                {this.renderScreen()}
            </SafeAreaView>
        )
    }
}

const DANGER = colors.danger

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.white,
    },
    duel: { backgroundColor: duel.surface },
    column: {
        flex: 1,
        paddingHorizontal: 12,
        paddingTop: 12,
        paddingBottom: 8,
    },
    player: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        paddingVertical: 12,
    },
    avatar: {
        width: 52,
        height: 52,
        borderRadius: 26,
        marginRight: 12,
        backgroundColor: colors.surfaceAlt,
    },
    name: {
        fontSize: 17,
        fontWeight: "700",
        color: "#111",
    },
    subtle: {
        fontSize: 13,
        color: colors.textMuted,
        marginTop: 2,
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
        marginVertical: 8,
        marginHorizontal: 8,
    },
    row: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        paddingVertical: 14,
        borderRadius: 10,
    },
    rowIcon: {
        width: 28,
    },
    rowText: {
        fontSize: 17,
        fontWeight: "600",
        color: colors.text,
        flexShrink: 1,
    },
});
