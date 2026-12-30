import React, { Component } from "react"
import { StyleSheet, View, Text, TouchableOpacity, FlatList, Image } from 'react-native';
import Icon from '@expo/vector-icons/Feather'
import { returnAvailableDuels } from "../../backend/methods"
import { myDuels } from "../../backend/client"
import defaultAvatarImage from "../../assets/default-image.jpg"
import { colors } from '../ui/theme';
import AppButton from '../ui/AppButton';

const ACCENT = colors.accent

export default class DuelingRoomSelectPage extends Component {
    constructor() {
        super()
        this.state = {
            rooms: [],
            refreshing: false,
            // Your unfinished duels, those waiting for you first, and the most you can have.
            duels: [],
            most: 0,
        }
    }
    async componentDidMount() {
        await this.retrieveInfo()
    }

    retrieveInfo = async () => {
        const [rooms, mine] = await Promise.all([
            returnAvailableDuels(this.props.user.username).catch(() => this.state.rooms),
            myDuels(this.props.user.username).catch(() => ({ duels: this.state.duels, most: this.state.most })),
        ])
        this.setState({ rooms, duels: mine.duels, most: mine.most, refreshing: false })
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
            <TouchableOpacity style={styles.row} onPress={() => this.joinDuel({ room: item.room, username: this.props.user.username })}
                accessibilityRole="button" accessibilityLabel={`Join ${item.username}'s room`}>
                <Image style={styles.avatar} source={item.imageURL ? { uri: item.imageURL } : defaultAvatarImage} />
                <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{item.username}</Text>
                    {item.invitedYou ?
                        <Text style={[styles.hint, { color: ACCENT, fontWeight: "700" }]}>{item.match ? "Invited you to a Match · Best of 3" : "Invited you to a duel"}</Text> :
                        <Text style={styles.hint}>{item.match ? "Match · Best of 3" : "Waiting for an opponent"}</Text>}
                </View>
                <View style={styles.joinPill}>
                    <Text style={styles.joinText}>Join</Text>
                </View>
            </TouchableOpacity>
        )
    }
    // Your duels, above the open rooms.
    renderDuels = () => {
        const { duels, most, rooms } = this.state
        if (!duels.length) return null
        return (
            <View>
                <Text style={styles.section}>{`Your duels · ${duels.length} of ${most}`}</Text>
                {duels.map((duel, i) => {
                    const { match } = duel
                    const where = match && match.betweenDuels ? "Next duel ready" : `Turn ${duel.turn}`
                    const score = match ? ` · Match ${match.mine}–${match.theirs}` : ""
                    return (
                        <View key={duel.room}>
                            {i > 0 && this.FlatListItemSeparator()}
                            <TouchableOpacity style={styles.row} onPress={() => this.props.returnToDuel(duel)}
                                accessibilityRole="button" accessibilityLabel={`Resume your duel with ${duel.opponentName}. ${duel.yourMove ? "Your move" : "Their move"}`}>
                                <Image style={styles.avatar} source={duel.imageURL ? { uri: duel.imageURL } : defaultAvatarImage} />
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.rowTitle} numberOfLines={1}>{duel.opponentName}</Text>
                                    <Text style={styles.hint} numberOfLines={1}>
                                        <Text style={duel.yourMove ? { color: ACCENT, fontWeight: "700" } : null}>{duel.yourMove ? "Your move" : "Their move"}</Text>
                                        {` · ${where}${score}`}
                                    </Text>
                                </View>
                                <View style={styles.joinPill}>
                                    <Text style={styles.joinText}>Resume</Text>
                                </View>
                            </TouchableOpacity>
                        </View>
                    )
                })}
                <Text style={[styles.section, { marginTop: 14 }]}>Open rooms</Text>
                {!rooms.length && <Text style={styles.hint}>None right now.</Text>}
            </View>
        )
    }
    FlatListItemSeparator = () => {
        return (
            <View
                style={{
                    height: StyleSheet.hairlineWidth,
                    width: "100%",
                    backgroundColor: colors.border,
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
        const { rooms, duels } = this.state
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
                        keyExtractor={(item) => item.room}
                        ListHeaderComponent={this.renderDuels()}
                        ItemSeparatorComponent={this.FlatListItemSeparator}
                        contentContainerStyle={rooms.length || duels.length ? null : { flexGrow: 1 }}
                        ListEmptyComponent={duels.length ? null :
                            <View style={styles.empty}>
                                <Text style={styles.emptyTitle}>No open rooms</Text>
                                <Text style={[styles.hint, { textAlign: "center" }]}>Create one and wait for a friend to join, or play the practice bot.</Text>
                            </View>
                        }
                    />
                </View>
                <View style={styles.buttonBar}>
                    <AppButton icon="plus" title="Create Room" variant={duels.length ? "secondary" : "primary"} onPress={this.hostDuel} accessibilityLabel="Create Room" />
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
        color: colors.textMuted,
        marginTop: 2,
    },
    section: {
        fontSize: 13,
        fontWeight: "700",
        color: colors.textMuted,
        marginBottom: 2,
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
        backgroundColor: colors.surfaceAlt,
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
        color: colors.white,
        fontWeight: "800",
    },
    buttonBar: {
        paddingTop: 10,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.border,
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
        color: colors.white,
        fontSize: 15,
        fontWeight: "800",
        marginLeft: 6,
        flexShrink: 1,
    },
})
