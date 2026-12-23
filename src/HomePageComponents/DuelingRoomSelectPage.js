import React, { Component } from "react"
import { StyleSheet, View, Text, TouchableOpacity, FlatList, Image } from 'react-native';
import Icon from '@expo/vector-icons/Feather'
import { returnAvailableDuels, findActiveDuel } from "../../backend/methods"
import defaultAvatarImage from "../../assets/default-image.jpg"

const ACCENT = 'rgb(130, 69, 91)'
const GREEN = 'rgb(46, 125, 50)'

export default class DuelingRoomSelectPage extends Component {
    constructor() {
        super()
        this.state = {
            rooms: [],
            refreshing: false,
            activeDuel: null,

        }
    }
    async componentDidMount() {
        await this.retrieveInfo()
    }

    retrieveInfo = async () => {
        const [rooms, activeDuel] = await Promise.all([
            returnAvailableDuels(this.props.user.username),
            findActiveDuel(this.props.user.username).catch(() => null),
        ])
        this.setState({ rooms, activeDuel, refreshing: false })
    }
    hostDuel = () => {
        // hostDuel(this.props.user.username)
        this.props.fadeOutDuelingRoomSelectPage("Host")
    }
    joinDuel = (obj) => {
        // joinDuel(obj)
        this.props.fadeOutDuelingRoomSelectPage(obj)
    }

    renderItem = ({ item }) => {
        return (
            <TouchableOpacity style={styles.row} onPress={() => this.joinDuel({ hostUsername: item.username, username: this.props.user.username })}
                accessibilityRole="button" accessibilityLabel={`Join ${item.username}'s room`}>
                <Image style={styles.avatar} source={item.imageURL ? { uri: item.imageURL } : defaultAvatarImage} />
                <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{item.username}</Text>
                    {item.invitedYou ?
                        <Text style={[styles.hint, { color: ACCENT, fontWeight: "700" }]}>Invited you to a duel</Text> :
                        <Text style={styles.hint}>Waiting for an opponent</Text>}
                </View>
                <View style={styles.joinPill}>
                    <Text style={styles.joinText}>Join</Text>
                </View>
            </TouchableOpacity>
        )
    }
    FlatListItemSeparator = () => {
        return (
            <View
                style={{
                    height: StyleSheet.hairlineWidth,
                    width: "100%",
                    backgroundColor: "#BBB",
                }}
            />
        );
    }
    handleRefresh = () => {
        this.setState({
            refreshing: true,
        }, () => {
            this.retrieveInfo()
        })
    }
    render() {
        const { rooms, activeDuel } = this.state
        return (
            <View style={styles.container}>
                {/* Header, then the rooms taking the space left, then the buttons in a bar of
                    fixed height, so they always fit. */}
                <Text style={styles.heading}>Dueling Rooms</Text>
                <Text style={[styles.hint, { textAlign: "center" }]}>{rooms.length ? "Tap a room to join it · pull down to refresh" : "Pull down to refresh"}</Text>
                <View style={styles.listArea}>
                    <FlatList
                        data={rooms}
                        refreshing={this.state.refreshing}
                        onRefresh={this.handleRefresh}
                        renderItem={(item) => this.renderItem(item)}
                        keyExtractor={(item) => item.username}
                        ItemSeparatorComponent={this.FlatListItemSeparator}
                        contentContainerStyle={rooms.length ? null : { flexGrow: 1 }}
                        ListEmptyComponent={
                            <View style={styles.empty}>
                                <Text style={styles.emptyTitle}>No open rooms</Text>
                                <Text style={[styles.hint, { textAlign: "center" }]}>Create one and wait for a friend to join, or play the practice bot.</Text>
                            </View>
                        }
                    />
                </View>
                <View style={styles.buttonBar}>
                    {activeDuel &&
                        <TouchableOpacity style={[styles.barButton, { backgroundColor: GREEN, marginBottom: 8 }]} onPress={() => this.props.returnToDuel(activeDuel)}
                            accessibilityRole="button" accessibilityLabel={`Return to your duel with ${activeDuel.opponentName}`}>
                            <Icon name="corner-up-left" size={18} color="#FFF" />
                            <Text style={styles.barButtonText} numberOfLines={1}>Resume duel with {activeDuel.opponentName}</Text>
                        </TouchableOpacity>}
                    <TouchableOpacity style={[styles.barButton, { backgroundColor: ACCENT }]} onPress={this.hostDuel}
                        accessibilityRole="button" accessibilityLabel="Create Room">
                        <Icon name="plus" size={18} color="#FFF" />
                        <Text style={styles.barButtonText}>Create Room</Text>
                    </TouchableOpacity>
                </View>
            </View>
        )
    }
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: "transparent",
    },
    heading: {
        fontSize: 24,
        fontWeight: "800",
        textAlign: "center",
    },
    hint: {
        fontSize: 12,
        color: "#777",
        marginTop: 2,
    },
    listArea: {
        flex: 1,
        marginTop: 8,
    },
    empty: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 16,
    },
    emptyTitle: {
        fontSize: 18,
        fontWeight: "700",
    },
    row: {
        height: 60,
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 4,
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        marginRight: 12,
        backgroundColor: "#EEE",
    },
    rowTitle: {
        fontSize: 17,
        fontWeight: "700",
    },
    joinPill: {
        paddingVertical: 6,
        paddingHorizontal: 14,
        borderRadius: 16,
        backgroundColor: ACCENT,
    },
    joinText: {
        color: "#FFF",
        fontWeight: "800",
    },
    buttonBar: {
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: "#BBB",
    },
    barButton: {
        height: 46,
        borderRadius: 10,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 12,
    },
    barButtonText: {
        color: "#FFF",
        fontSize: 15,
        fontWeight: "800",
        marginLeft: 6,
        flexShrink: 1,
    },
})
