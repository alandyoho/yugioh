import { View, StyleSheet, Animated } from 'react-native';
import React, { Component } from "react"
import { resolveUri, cacheImage } from "../utils/cardImages"

export default class FadeScaleImage extends Component {
    state = {
        opacity: new Animated.Value(0),

    }

    // Picks the saved copy of a picture when there is one (see cardImages.js). The choice is made
    // when the link changes, not on every render, so a picture finishing saving in the background
    // doesn't make the card fade in again.
    pickSource = (source) => {
        const uri = source && source.uri
        if (!uri) return source
        if (this.lastUri !== uri) {
            this.lastUri = uri
            this.usingUri = resolveUri(uri)
        }
        return this.usingUri === uri ? source : { ...source, uri: this.usingUri }
    }

    // A saved file that's gone (or unreadable) falls back to the original link.
    onError = (e) => {
        const uri = this.props.source && this.props.source.uri
        if (uri && this.usingUri !== uri) {
            this.usingUri = uri
            this.forceUpdate()
        }
        if (this.props.onError) this.props.onError(e)
    }

    onLoad = (e) => {
        const uri = this.props.source && this.props.source.uri
        // Shown straight from the server: keep a copy for next time.
        if (uri && this.usingUri === uri) cacheImage(uri)
        if (this.props.onLoad) this.props.onLoad(e)
        Animated.timing(this.state.opacity, {
            toValue: 1,
            duration: 500,
            useNativeDriver: true,
        }).start();
    }

    // source={this.props.item.set ? require("../assets/default_card.png") : { uri: this.props.item.card_images[0].image_url_small }} resizeMode={"contain"} style={[{ transform: this.props.item.defensePosition ? [{ rotate: '90deg' }] : [{ rotate: '0deg' }] }
    render() {

        return (
            <Animated.Image
                {...this.props}
                onLoad={this.onLoad}
                onError={this.onError}
                source={(this.props.item && this.props.item.set) ? require("../../assets/default_card.png") : this.pickSource(this.props.source)}
                style={[
                    {
                        opacity: this.state.opacity,
                        transform: [
                            {
                                scale: this.state.opacity.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: [0.85, 1],
                                })
                            }, { rotate: (this.props.item && this.props.item.defensePosition) ? '90deg' : '0deg' }]
                    },
                    this.props.style,
                ]}
            />
        );
    }
}
