// The layout shared by every row in the Friends popup: the player's picture, their name, and
// their buttons on the right. Fades in once the picture has loaded, over a loading animation.
import React from "react"
import { View, Text, StyleSheet, Image, Animated } from "react-native"
import defaultAvatarImage from "../../assets/default-image.jpg"
import { colors, type } from "../ui/theme"

const loadingImage = require("../../assets/friendRequestLoadingSmall.gif")

export default function PlayerRowLayout({ item, contentOpacity, loadingOpacity, onImageLoad, onLoadingImageLoad, children }) {
    const { username, imageURL } = item
    return (
        <View style={styles.row}>
            <Animated.View style={[styles.content, { opacity: contentOpacity }]}>
                <Image style={styles.avatar} onLoad={onImageLoad} source={imageURL ? { uri: imageURL } : defaultAvatarImage} />
                <Text style={styles.name} numberOfLines={1}>{username}</Text>
                <View style={styles.actions}>{children}</View>
            </Animated.View>
            <Animated.Image pointerEvents="none" resizeMode="cover" onLoad={onLoadingImageLoad} source={loadingImage}
                style={[styles.loading, { opacity: loadingOpacity }]} />
        </View>
    )
}

const styles = StyleSheet.create({
    row: { width: "100%", height: 72, justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    content: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt },
    name: { ...StyleSheet.flatten(type.rowTitle), flex: 1, marginLeft: 12 },
    actions: { flexDirection: "row", alignItems: "center", gap: 8 },
    loading: { width: "100%", height: "100%", position: "absolute", left: 0, top: 0, zIndex: 10 },
})
