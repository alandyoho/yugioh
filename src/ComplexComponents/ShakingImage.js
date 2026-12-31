import { View, StyleSheet, Animated, Easing, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import Alert from '../components/duelAlert';
import React, { Component } from "react"
import * as FileSystem from 'expo-file-system/legacy'
import { colors, shapes } from '../ui/theme';
import Icon from '@expo/vector-icons/Feather';


export default class ShakingImage extends Component {
    constructor() {
        super()
        this.animatedValue = new Animated.Value(0)

    }
    state = {
        imageOpacity: new Animated.Value(0),
        imageBackground: new Animated.Value(0),
        opacity: new Animated.Value(0),
        deleting: false,
    }

    // The red X shows a spinner and ignores taps until the card is removed.
    handleDelete = async () => {
        if (this.deleting) return
        this.deleting = true
        this.setState({ deleting: true })
        try {
            await this.props.deleteCard(this.props.item)
        } catch (err) {
            Alert.alert("Couldn't remove the card", "Check your connection and try again.")
        } finally {
            this.deleting = false
            this.setState({ deleting: false })
        }
    }

    onLoadEnd = async () => {
        this.imageFadeAnimation().start(() => {
            Animated.timing(this.state.imageOpacity, {
                toValue: 1,
                duration: 250
            }).start()
            Animated.timing(this.state.imageBackground, {
                toValue: 1,
                duration: 250,
            }).start()
        })

        // this.imageFadeAnimation().stop()
    }
    imageFadeAnimation = () => {
        return Animated.loop(
            Animated.sequence([
                Animated.timing(this.state.imageBackground, {
                    toValue: 1,
                    duration: 500,
                }),
                Animated.timing(this.state.imageBackground, {
                    toValue: 0,
                    duration: 500
                })
            ]),
            {
                iterations: 2
            }
        )
    }

    handleAnimation = () => {
        // A loop is needed for continuous animation
        return Animated.loop(
            // Animation consists of a sequence of steps
            Animated.sequence([
                // start rotation in one direction (only half the time is needed)
                Animated.timing(this.animatedValue, { toValue: 1.0, duration: 150, easing: Easing.linear }),
                // rotate in other direction, to minimum value (= twice the duration of above)
                Animated.timing(this.animatedValue, { toValue: -1.0, duration: 300, easing: Easing.linear }),
                // return to begin position
                Animated.timing(this.animatedValue, { toValue: 0.0, duration: 150, easing: Easing.linear })
            ])
        )
    }

    render() {
        const imageBackground = this.state.imageBackground.interpolate({
            inputRange: [0, 1],
            outputRange: [colors.surfaceAlt, "rgba(20, 29, 48, 0)"]

        })
        if (this.props.shaking) {
            this.handleAnimation().start();
        } else {
            this.handleAnimation().stop()
            Animated.timing(this.animatedValue, { toValue: 0.0, duration: 150, easing: Easing.linear }).start()

        }
        return (
            <Animated.View
                style={[
                    {
                        backgroundColor: imageBackground,
                        borderRadius: 4,
                        transform: [
                            {

                                rotate: this.animatedValue.interpolate({
                                    inputRange: [-1, 1],
                                    outputRange: ['-0.1rad', '0.1rad']
                                })
                            }]
                    },
                    this.props.style,
                ]}>
                <Animated.Image
                    onLoad={this.onLoadEnd}
                    style={{ ...this.props.style, opacity: this.state.imageOpacity }}
                    resizeMode={"contain"}
                    source={{ uri: this.props.storedCards[this.props.item.id] ? this.props.storedCards[this.props.item.id] : this.props.source }}
                />
                {this.props.shaking ?
                    <TouchableOpacity style={styles.remove} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} disabled={this.state.deleting} onPress={this.handleDelete}
                        accessibilityRole="button" accessibilityLabel={`Remove ${this.props.item && this.props.item.name}`}>
                        {this.state.deleting ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Icon name="x" size={16} color={colors.onAccent} />}
                    </TouchableOpacity> : <Animated.View pointerEvents="none" style={[shapes.countBadge, styles.count, { opacity: this.state.imageOpacity }]}>
                        <Text style={shapes.countBadgeText}>×{(this.props.item && Number(this.props.item.quantity)) || 1}</Text>
                    </Animated.View>}
            </Animated.View>
        );
    }
}

const styles = StyleSheet.create({
    remove: { width: 26, height: 26, position: "absolute", top: -2, right: -2, borderRadius: 13, zIndex: 5, borderColor: colors.surface, borderWidth: 2, backgroundColor: colors.danger, justifyContent: "center", alignItems: "center" },
    count: { position: "absolute", top: -2, right: -2, zIndex: 5 },
})
