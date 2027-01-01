import React, { Component } from "react"
import { View, Text, StyleSheet, SectionList } from "react-native"
import FriendRow from "./FriendRow"
import FriendRequestRow from "./FriendRequestRow"
import FriendSearchRow from "./FriendSearchRow"
import { addFriend, retrieveFriendInfo, deleteFriendRequest, sendFriendRequest } from "../../backend/methods"
import { listPlayers, liveDuels } from "../../backend/client"
import { colors, type } from '../ui/theme';
import FriendDecksDialog from '../components/FriendDecksDialog';
import WatchDialog from '../DuelingRoomPageComponents/WatchDialog';

// Friend requests, friends, and everyone else signed up, each with an Add Friend button.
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
        const declined = { username: user.username, imageURL: user.imageURL || null, rank: user.rank, friend: false, requestSent: false, requestReceived: false }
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
        // Profiles don't have the rank; the list of players does.
        const ranks = Object.fromEntries((players || []).map(p => [p.username, p.rank]))
        const ranked = (list) => list.map(p => ({ ...p, rank: ranks[p.username] }))
        this.setState({
            friends: ranked(info.friends),
            requests: ranked(info.requests),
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
            return <FriendRow item={item} onOpen={this.props.onOpen} duel={duel} onWatch={(d) => this.setState({ watching: d })} onInvite={this.props.inviteToDuel} onDecks={(f) => this.setState({ decksOf: f.username })} />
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
            // First, so a notification's tap shows them however many friends there are.
            ...(requests.length ? [{ title: "Friend Requests", data: requests }] : []),
            { title: "Friends", data: friends },
            { title: "Players", data: players },
        ]
        return (
            <View style={{ flex: 1 }}>
                {this.state.watching && <WatchDialog room={this.state.watching.room || this.state.watching.host} host={this.state.watching.host} opponent={this.state.watching.opponent} onClose={() => this.setState({ watching: null })} />}
                {this.state.decksOf && <FriendDecksDialog username={this.props.user.username} friend={this.state.decksOf} onClose={() => this.setState({ decksOf: null })} />}
                <SectionList
                    indicatorStyle="white"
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
        ...StyleSheet.flatten(type.section),
    },
    emptyText: {
        paddingHorizontal: 20,
        paddingBottom: 10,
        color: colors.textMuted,
        fontSize: 15
    },
})
