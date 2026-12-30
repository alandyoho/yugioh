import React, { Component } from "react"
import { View, Text, StyleSheet, SectionList } from "react-native"
import FriendRow from "./FriendRow"
import FriendRequestRow from "./FriendRequestRow"
import FriendSearchRow from "./FriendSearchRow"
import { addFriend, retrieveFriendInfo, deleteFriendRequest, sendFriendRequest } from "../../backend/methods"
import { listPlayers, liveDuels } from "../../backend/client"
import { colors } from '../ui/theme';
import FriendDecksDialog from '../components/FriendDecksDialog';
import WatchDialog from '../DuelingRoomPageComponents/WatchDialog';

// Friends, friend requests, and everyone else signed up, each with an Add Friend button.
export default class FriendsComponent extends Component {
    constructor() {
        super()
        this.state = { friends: [], requests: [], players: [], refreshing: false, playersError: false, decksOf: null, duels: [], watching: null }
    }
    addFriend = async (user) => {
        await addFriend({ name: user.username, username: this.props.user.username })
        this.setState({
            requests: this.state.requests.filter(friend => friend.username !== user.username),
            friends: [...this.state.friends, user],
            players: this.state.players.filter(p => p.username !== user.username),
        })
    }
    deleteFriendRequest = async (user) => {
        await deleteFriendRequest({ name: user.username, username: this.props.user.username })
        const requests = this.state.requests.filter(friend => friend.username !== user.username)
        // A declined request puts them back in the list of players.
        const declined = { username: user.username, imageURL: user.imageURL || null, friend: false, requestSent: false, requestReceived: false }
        const players = [...this.state.players.filter(p => p.username !== user.username), declined]
            .sort((a, b) => a.username.localeCompare(b.username, undefined, { sensitivity: "base" }))
        this.setState({ requests, players })
    }
    async componentDidMount() {
        await this.retrieveInfo()
    }
    retrieveInfo = async () => {
        const [info, players, duels] = await Promise.all([
            retrieveFriendInfo(this.props.user.username),
            listPlayers().catch(() => null),
            liveDuels(this.props.user.username).catch(() => []),
        ])
        this.setState({
            friends: info.friends,
            requests: info.requests,
            // Friends and people who've asked you are already in the sections above.
            players: players ? players.filter(p => !p.friend && !p.requestReceived) : this.state.players,
            playersError: !players,
            refreshing: false,
            duels: duels || [],
        })
    }
    sendFriendRequest = async (item) => {
        await sendFriendRequest({ item, username: this.props.user.username })
        this.setState({ players: this.state.players.map(p => p.username === item.username ? { ...p, requestSent: true } : p) })
    }
    handleRefresh = () => {
        this.setState({ refreshing: true }, () => this.retrieveInfo())
    }
    renderItem = (item, section) => {
        if (section.title === "Friends") {
            // A duel this friend is playing in, to watch.
            const duel = this.state.duels.find(d => d.host === item.username || d.opponent === item.username)
            return <FriendRow item={item} duel={duel} onWatch={(d) => this.setState({ watching: d })} onInvite={this.props.inviteToDuel} onDecks={(f) => this.setState({ decksOf: f.username })} />
        }
        if (section.title === "Friend Requests") {
            return <FriendRequestRow item={item} addFriend={this.addFriend} deleteFriendRequest={this.deleteFriendRequest} />
        }
        return <FriendSearchRow item={item} sendFriendRequest={this.sendFriendRequest} />
    }
    renderEmpty = (section) => {
        const text = section.title === "Players"
            ? (this.state.playersError ? "Couldn't load the list of players. Pull down to try again." : "Everyone signed up is already your friend.")
            : section.title === "Friends" ? "No friends yet. Add someone from Players below." : null
        return text ? <Text style={styles.emptyText}>{text}</Text> : null
    }
    render() {
        const { friends, requests, players } = this.state
        const sections = [
            { title: "Friends", data: friends },
            ...(requests.length ? [{ title: "Friend Requests", data: requests }] : []),
            { title: "Players", data: players },
        ]
        return (
            <View style={{ flex: 1 }}>
                {this.state.watching && <WatchDialog room={this.state.watching.room || this.state.watching.host} host={this.state.watching.host} opponent={this.state.watching.opponent} onClose={() => this.setState({ watching: null })} />}
                {this.state.decksOf && <FriendDecksDialog username={this.props.user.username} friend={this.state.decksOf} onClose={() => this.setState({ decksOf: null })} />}
                <SectionList
                    refreshing={this.state.refreshing}
                    onRefresh={this.handleRefresh}
                    renderItem={({ item, section }) => this.renderItem(item, section)}
                    renderSectionFooter={({ section }) => section.data.length === 0 ? this.renderEmpty(section) : null}
                    stickySectionHeadersEnabled={false}
                    renderSectionHeader={({ section: { title } }) => (
                        <Text style={styles.sectionTitle}>{title}</Text>
                    )}
                    sections={sections}
                    keyExtractor={(item, index) => `${item.username}-${index}`}
                />
            </View>
        )
    }
}

const styles = StyleSheet.create({
    sectionTitle: {
        paddingVertical: 10,
        paddingHorizontal: 20,
        fontWeight: "800",
        fontSize: 20
    },
    emptyText: {
        paddingHorizontal: 20,
        paddingBottom: 10,
        color: colors.textFaint,
        fontSize: 15
    },
    deckSearchTextInput: {
        alignItems: "center",
        left: 6,
        color: colors.textMuted
    },
    deckSearchContainer: {
        shadowColor: colors.text,
        backgroundColor: colors.white,
        shadowOffset: { height: 5, width: 5 },
        shadowOpacity: 0.4,
        shadowRadius: 5,
        borderRadius: 5,
        width: "100%",
        height: 41,
        alignSelf: "center",
        // top: 94,
        justifyContent: "center",
        // zIndex: 10,
    },
    searchIcon: {
        position: "absolute",
        height: 13,
        width: 13,
        right: 10,
    },
    leftAction: {
        flex: 1,
        backgroundColor: colors.success,
        justifyContent: 'center',
    },
    actionIcon: {
        width: 30,
        marginHorizontal: 10,
    },
    rightAction: {
        alignItems: 'flex-end',
        backgroundColor: colors.danger,
        flex: 1,
        justifyContent: 'center',
    },
    rectButton: {
        // flex: 1,
        // width: Dimensions.get("window").width * 0.80,
        height: 80,
        // paddingVertical: 10,
        // paddingHorizontal: 20,
        // justifyContent: 'space-between',
        flexDirection: 'column',
        flex: 1,
        // borderRadius: 10,
        // shadowColor: 'grey',
        backgroundColor: colors.white,
        // shadowOffset: { height: 0.25, width: 0.25 },
        // shadowOpacity: 0.8,
        // shadowRadius: 2.5,
        // borderRadius: 2.5,
        width: "100%",
        // height: 41,
        // alignSelf: "center",
        // top: 94,
        // justifyContent: "center",
        // zIndex: 10,
    },
    rectButtonContainer: {
        width: "100%",
        flex: 1,
        height: 120,
        paddingVertical: 10,
        paddingHorizontal: 20,
        justifyContent: 'space-between',
        flexDirection: 'row',
        backgroundColor: colors.white,
    },
    separator: {
        backgroundColor: 'rgb(200, 199, 204)',
        height: StyleSheet.hairlineWidth,
    },
    fromText: {
        fontWeight: 'bold',
        backgroundColor: 'transparent',
        fontSize: 18,
        left: 20
    },
    messageText: {
        color: colors.textFaint,
        backgroundColor: 'transparent',
        fontSize: 15
    },
    dateText: {
        backgroundColor: 'transparent',
        position: 'absolute',
        right: 20,
        top: 10,
        color: colors.textFaint,
        fontWeight: 'bold',
    },
});