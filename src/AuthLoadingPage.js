import React, { Component } from 'react';
import {
    View,
    Image, Dimensions, Platform
} from 'react-native';
import { auth } from '../backend/client';
import { createUser, updateDeckList, updatePreferences, updateStoredCardsList } from "./actions"
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { retrieveDeckInfo, retrieveCardsFromDeck, updateUser } from "../backend/methods"
import { Asset } from 'expo-asset';
import * as Font from "expo-font"
import { FadeImage } from "./ComplexComponents"
import MatrixRegularSmallCaps from "../assets/MatrixRegularSmallCaps.ttf"
import { colors } from './ui/theme';
import { syncDone } from './tutorial/progress';
import { isNewPlayer } from './utils/newPlayer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { loadCacheIndex, storedCardsMap, onCacheChange, cacheCards } from './utils/cardImages';


function cacheImages(images) {
    return images.map(image => {
        if (typeof image === 'string') {
            return Image.prefetch(image);
        } else {
            return Asset.fromModule(image).downloadAsync();
        }
    });
}
// async function cacheFonts(font) {
//     return Font.loadAsync(font)
// }

class AuthLoadingScreen extends Component {
    constructor(props) {
        super(props);
        this.state = {
            loaded: false
        }
    }
    componentDidMount() {
        // Saved card pictures (cardImages.js): paths are rebuilt from the folder every launch.
        loadCacheIndex().then(() => this.props.updateStoredCardsList(storedCardsMap()))
        this.stopCacheUpdates = onCacheChange((map) => this.props.updateStoredCardsList(map))
        this.authSubscription()
    }
    _retrieveData = async () => {
        try {
            const value = await AsyncStorage.getItem('sound-preferences');
            if (value !== null) {
                // We have data!!
                const valueAsObj = JSON.parse(value)

                return valueAsObj
            } else {
                return { musicEnabled: true, soundEffectsEnabled: false }
            }
        } catch (error) {

        }
    };
    cacheDeckPictures = async (userFromDB) => {
        try {
            await loadCacheIndex()
            for (const deck of userFromDB.decks || []) {
                const { mainDeck = [], extraDeck = [], sideDeck = [] } = (await retrieveCardsFromDeck({ username: userFromDB.username, deck })) || {}
                await cacheCards([...mainDeck, ...extraDeck, ...sideDeck])
            }
            if (userFromDB.hasUpdates) await updateUser(userFromDB.username, { hasUpdates: false })
        } catch (err) {
            console.warn("Couldn't save deck pictures", err)
        }
    }
    authSubscription = () => {
        // Give the intro animation time to play before leaving this screen.
        this.authTimer = setTimeout(() => {
            this.unsubscribeAuth = auth.onAuthStateChanged(async (user) => {
                console.log("auth listener firing")
                console.log("user!!", user)
                if (user && user.displayName) {
                    try {
                        const userFromDB = await retrieveDeckInfo(user.displayName)

                        this.props.createUser(userFromDB)


                        const preferences = await this._retrieveData()


                        this.props.updatePreferences(preferences)

                        await this._loadAssetsAsync()
                        // Save this player's deck pictures in the background; the cache tells the
                        // app as they arrive, so nothing waits on it.
                        this.cacheDeckPictures(userFromDB)
                        // Someone new meets Juno first (WelcomePage.js), with the home page underneath.
                        const greet = isNewPlayer(userFromDB) && isNewPlayer(userFromDB, await syncDone(userFromDB.username))
                        this.props.navigation.navigate("App", greet ? { screen: "WelcomePage", initial: false } : undefined)
                        this.props.updateDeckList(userFromDB.decks)
                    } catch (err) {
                        // Without this the app sat on the loading screen forever when the profile couldn't be loaded.
                        console.error(err)
                        this.props.navigation.navigate("Auth")
                    }
                } else {
                    await this._loadAssetsAsync()
                    this.props.navigation.navigate("Auth")
                }
            })
        }, 3000)
    }
    async _loadAssetsAsync(images = []) {
        await Font.loadAsync({
            'MatrixRegularSmallCaps': require('../assets/MatrixRegularSmallCaps.ttf'),
        });

        const imageAssets = cacheImages([
            require("../assets/friendRequestLoadingSmall.gif"),
            require("../assets/background-0.png"),
            require("../assets/background-1.png"),
            require("../assets/background-2.png"),
            require("../assets/background-3.png"),
            require("../assets/background-4.png"),
            require("../assets/background-5.png"),
            require("../assets/background-6.png"),
            require("../assets/background-7.png"),
            require("../assets/background-8.png"),
            require("../assets/background-9.png"),
            require("../assets/yugi-loading.gif"),
            require("../assets/arrow.png"),
            require("../assets/default_card.png"),
            require("../assets/downArrow.png"),
            require("../assets/overview.png"),
            require("../assets/skeletonscreen.gif"),
            require("../assets/upArrow.png"),
            // require("../assets/yugioh_gif1.gif"),
            // require("../assets/yugioh_gif2.gif"),
            require("../assets/returnToHand.gif"),
            require("../assets/loadingGifAdvanced1.png"),
            require("../assets/loadingGifAdvanced2.png"),
            require('../assets/images/deckConstructor.jpeg'),
            require('../assets/images/cardSearch.jpeg'),
            require('../assets/images/duelingRoom.jpeg'),
            ...images
        ]);
        await Promise.all([...imageAssets]);
    }


    render() {

        return (
            <View style={{ backgroundColor: colors.surface, flex: 1, justifyContent: "center", alignItems: "center" }}>
                {/* <FadeImage source={require('../assets/textLoading.gif')} style={{ height: 200, width: Dimensions.get("window").width, zIndex: 0, position: "absolute", left: 0, right: 0, bottom: 0, top: 0 }} /> */}
                <FadeImage source={require('../assets/loadingGifAdvanced.gif')} style={{ height: 100, width: 100, zIndex: 0 }} />
            </View>
        );
    }
}

const mapStateToProps = (state) => {
    const { user, cards } = state
    return { user, cards }
};
const mapDispatchToProps = dispatch => (
    bindActionCreators({
        createUser, updateDeckList, updatePreferences, updateStoredCardsList
    }, dispatch)
);




export default connect(mapStateToProps, mapDispatchToProps)(AuthLoadingScreen);