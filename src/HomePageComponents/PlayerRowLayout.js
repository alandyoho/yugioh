// The layout shared by every row in the Friends popup: the player's picture, their name, and
// their buttons on the right. Fades in once the picture has loaded, over a placeholder drawn in
// the same shapes (a circle, a name bar and a button) so nothing is cropped at any row width.
import React, { useEffect, useRef } from "react"
import { View, Text, StyleSheet, Image, Animated } from "react-native"
import defaultAvatarImage from "../../assets/default-image.jpg"
import { colors, type } from "../ui/theme"

function RowPlaceholder({ opacity, onShown }) {
    const pulse = useRef(new Animated.Value(1)).current
    useEffect(() => {
        onShown && onShown()
        const loop = Animated.loop(Animated.sequence([
            Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
            Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]))
        loop.start()
        return () => loop.stop()
    }, [])
    return (
        <Animated.View pointerEvents="none" style={[styles.loading, { opacity }]}>
            <Animated.View style={[styles.content, { opacity: pulse }]}>
                <View style={[styles.avatar, styles.bone]} />
                <View style={[styles.bone, styles.nameBone]} />
                <View style={[styles.bone, styles.buttonBone]} />
            </Animated.View>
        </Animated.View>
    )
}

export default function PlayerRowLayout({ item, contentOpacity, loadingOpacity, onImageLoad, onLoadingImageLoad, children }) {
    const { username, imageURL } = item
    return (
        <View style={styles.row}>
            <Animated.View style={[styles.content, { opacity: contentOpacity }]}>
                <Image style={styles.avatar} onLoad={onImageLoad} source={imageURL ? { uri: imageURL } : defaultAvatarImage} />
                <Text style={styles.name} numberOfLines={1}>{username}</Text>
                <View style={styles.actions}>{children}</View>
            </Animated.View>
            <RowPlaceholder opacity={loadingOpacity} onShown={onLoadingImageLoad} />
        </View>
    )
}

const styles = StyleSheet.create({
    row: { width: "100%", height: 72, justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    content: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16 },
    avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceAlt },
    name: { ...StyleSheet.flatten(type.rowTitle), flex: 1, marginLeft: 12 },
    actions: { flexDirection: "row", alignItems: "center", gap: 8 },
    loading: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, justifyContent: "center", zIndex: 10 },
    bone: { backgroundColor: colors.surfaceAlt },
    nameBone: { flex: 1, height: 14, borderRadius: 7, marginLeft: 12, marginRight: 40 },
    buttonBone: { width: 76, height: 32, borderRadius: 16 },
})
