import React, { Children, useSyncExternalStore } from "react"
import { Text } from "react-native"
import { currentNames, duelText, shown, subscribeNames } from "../utils/playerNames"

// Players on screen: their shown name in place of their username, which never changes
// (server/shared/player-names.js). Drawn again as soon as a name changes.

export const useNames = () => useSyncExternalStore(subscribeNames, currentNames)

// Inside a <Text>.
export function PlayerName({ username }) {
    useNames()
    return shown(username) || null
}

// React Native's Text for the duel screen and its windows: the duel's own players' usernames are
// swapped wherever they are in a sentence.
export function DuelText({ children, accessibilityLabel, ...props }) {
    useNames()
    return (
        <Text {...props} accessibilityLabel={duelText(accessibilityLabel)}>
            {typeof children === "string" ? duelText(children) : Array.isArray(children) ? Children.map(children, c => (typeof c === "string" ? duelText(c) : c)) : children}
        </Text>
    )
}
