// Push notifications for duel invites and "It's your turn" (iPhone only). The phone's push address goes to the game
// server, which pushes an invite straight to Apple when a friend invites this player
// (server/src/push.js). Opening the app from the notification lands on the home screen, where
// the invite pops up as usual.
import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { registerPushToken, unregisterPushToken } from '../../backend/client'

// The duel on screen (its room's id), or null.
let duelOnScreen = null
export const setDuelOnScreen = (room) => { duelOnScreen = room }
export const getDuelOnScreen = () => duelOnScreen

// A friend request, or someone accepting yours.
export const isFriendNews = (data) => !!data && (data.type === 'friendRequest' || data.type === 'friendAccepted')

// What the server sent with a notification. On an iPhone, content.data is only a push's "body";
// the whole push is in trigger.payload.
const dataOf = (notification) => {
    const { content, trigger } = (notification && notification.request) || {}
    return (content && content.data) || (trigger && trigger.payload) || {}
}

// While the app is open, invites pop up inside it instead of as a banner. News of a duel shows,
// unless it's the one on screen; news of friends does, except during a duel.
if (Platform.OS === 'ios') {
    Notifications.setNotificationHandler({
        handleNotification: async (notification) => {
            const data = dataOf(notification)
            const otherDuel = data.type === 'yourTurn' && !!data.room && data.room !== duelOnScreen
            const friends = isFriendNews(data) && !duelOnScreen
            return { shouldShowBanner: otherDuel || friends, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }
        },
    })
}

let registered = null // { token, username }

// Asks once for permission, then tells the server where to reach this phone. Quiet on failure:
// invites still show up in the app without pushes.
export async function registerForPushNotifications(username) {
    if (Platform.OS !== 'ios' || !username) return
    try {
        let { status } = await Notifications.getPermissionsAsync()
        if (status === 'undetermined') status = (await Notifications.requestPermissionsAsync()).status
        if (status !== 'granted') return
        const { data: token } = await Notifications.getDevicePushTokenAsync()
        if (typeof token !== 'string' || !token) return
        await registerPushToken(token, username)
        registered = { token, username }
    } catch (err) {
        console.log("Couldn't set up push notifications:", err && err.message)
    }
}

// Tapping a notification: calls onOpen(data) with what the server sent (data.type: 'yourTurn',
// 'duelInvite', 'deckGift', 'friendRequest', 'friendAccepted'), also for the tap that opened the app. Returns a function that stops
// listening.
export function onNotificationOpened(onOpen) {
    if (Platform.OS !== 'ios') return () => {}
    let seen = null
    const handle = (response) => {
        const id = response && response.notification && response.notification.request && response.notification.request.identifier
        if (!response || id === seen) return
        seen = id
        onOpen(dataOf(response.notification))
    }
    Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {})
    const subscription = Notifications.addNotificationResponseReceivedListener(handle)
    return () => subscription.remove()
}

// Before signing out, so the next player on this phone doesn't get this one's invites.
export async function unregisterPushNotifications() {
    if (!registered) return
    const { token, username } = registered
    registered = null
    await unregisterPushToken(token, username).catch(() => {})
}
