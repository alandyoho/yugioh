import React, { Component } from 'react';
import {
    View,
    Image, Dimensions, Animated, Platform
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
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

// The web build has no file system, so card images are loaded straight from their URLs there.
const HAS_FILE_SYSTEM = Platform.OS !== 'web';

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
            loaded: false,
            animatedValue: new Animated.Value(0)
        }
    }
    componentDidMount() {
        Animated.timing(this.state.animatedValue, {
            toValue: 150,
            duration: 1500,
            useNativeDriver: false,
        }).start();
        this.ifNecessaryCreateDirectory().catch(e => console.info("ERROR", e))
        this.authSubscription()
    }
    ifNecessaryCreateDirectory = async () => {
        if (!HAS_FILE_SYSTEM) return
        const metaDataDir = await FileSystem.getInfoAsync(FileSystem.documentDirectory + "CARD_IMAGES");
        const isDir = metaDataDir.isDirectory;
        if (!isDir) {
            console.log("no directory here")
            try {
                await FileSystem.makeDirectoryAsync(
                    FileSystem.documentDirectory + "CARD_IMAGES",
                    { intermediates: true }
                );
            } catch (e) {
                console.info("ERROR", e);
            }
        } else {
            console.log("directory present")
            try {
                const storedCards = await FileSystem.readDirectoryAsync(FileSystem.documentDirectory + "CARD_IMAGES")
                console.log("stored cards {1}", storedCards)
                const storedCardsAsObj = storedCards.reduce(function (result, item, index, array) {
                    result[item] = true; //a, b, c
                    return result;
                }, {})
                console.log("stored cards {2}", storedCardsAsObj)

                this.props.updateStoredCardsList(storedCardsAsObj)
            } catch (e) {
                console.info("ERROR,", e)
            }
        }
    }
    _retrieveData = async () => {
        try {
            const value = await AsyncStorage.getItem('sound-preferences');
            if (value !== null) {
                // We have data!!
                const valueAsObj = JSON.parse(value)

                return valueAsObj
            } else {
                return { musicEnabled: true, soundEffectsEnabled: false, dragAndDropEnabled: true }
            }
        } catch (error) {

        }
    };
    _retrieveCardHash = async () => {
        try {
            const value = await AsyncStorage.getItem('card-hash');
            if (value !== null) {
                // We have data!!
                const valueAsObj = JSON.parse(value)

                return valueAsObj
            } else {
                return {}
            }
        } catch (error) {

        }
    };
    _storeCardHash = async (obj) => {
        try {
            await AsyncStorage.setItem('card-hash', JSON.stringify(obj));
        } catch (error) {
            console.error(error)
            // Error saving data
        }
    };
    // File name for a card image cached on the phone. Works for any image link: the card
    // database's (".../images/cards_small/46986414.jpg") and our own server's
    // ("http://<server>:4000/files/<name>"). The old code expected Firebase Storage links
    // ("/o/<name>?..."), and for anything else built a name with slashes in it, so the
    // download failed and startup crashed.
    cacheFileName = (uri) => {
        const last = String(uri).split("?")[0].split("#")[0].split("/").pop() || "card"
        return decodeURIComponent(last).replace(/\.jpe?g$/i, "").replace(/[^A-Za-z0-9._-]/g, "_")
    }
    createEntry = async (uri) => {
        if (!HAS_FILE_SYSTEM) return { exists: true, uri }
        try {
            const createdEntry = await FileSystem.downloadAsync(uri, FileSystem.documentDirectory + "CARD_IMAGES/" + `${this.cacheFileName(uri)}.jpg`)
            if (createdEntry && createdEntry.status === 200) return createdEntry
            console.log("ERROR_CREATING_ENTRY: status", createdEntry && createdEntry.status, uri)
        } catch (e) {
            console.log("ERROR_CREATING_ENTRY", e)
        }
        // Couldn't save it on the phone: show it straight from the server instead.
        return { exists: false, uri }
    }
    retrieveEntry = async (uri) => {
        if (!HAS_FILE_SYSTEM) return { exists: true, uri }
        try {
            const retrievedEntry = await FileSystem.getInfoAsync(FileSystem.documentDirectory + "CARD_IMAGES/" + `${this.cacheFileName(uri)}.jpg`, { md5: false, size: false })
            return retrievedEntry || { exists: false }
        } catch (e) {
            console.log("ERROR_RETRIEVING_ENTRY", e)
            return { exists: false }
        }
    }
    retrieveDocumentInfo = async () => {
        if (!HAS_FILE_SYSTEM) return
        try {
            const info = await FileSystem.getInfoAsync(FileSystem.documentDirectory + "CARD_IMAGES")
        } catch (e) {
            console.log("error :(", e)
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

                        let cardImgs = []
                        if (userFromDB.hasUpdates) {
                            let storedCards = {}
                            for (let i = 0; i < userFromDB.decks.length; i++) {
                                const { mainDeck, extraDeck } = await retrieveCardsFromDeck({ username: userFromDB.username, deck: userFromDB.decks[i] })
                                for (let j = 0; j < mainDeck.length; j++) {
                                    const cardImg = mainDeck[j]?.card_images?.[0]?.image_url_small
                                    if (!cardImg) continue
                                    const info = await this.retrieveEntry(cardImg)

                                    if (!info.exists) {
                                        console.log("card is not in file system")
                                        const createdEntry = await this.createEntry(cardImg)

                                        storedCards[mainDeck[j].id] = createdEntry.uri
                                        cardImgs.push(createdEntry.uri)
                                    } else {
                                        storedCards[mainDeck[j].id] = info.uri
                                        cardImgs.push(info.uri)
                                    }
                                }
                                for (let j = 0; j < extraDeck.length; j++) {
                                    const cardImg = extraDeck[j]?.card_images?.[0]?.image_url_small
                                    if (!cardImg) continue

                                    const info = await this.retrieveEntry(cardImg)
                                    if (!info.exists) {
                                        console.log("card is not in file system")
                                        const createdEntry = await this.createEntry(cardImg)
                                        storedCards[extraDeck[j].id] = createdEntry.uri
                                        cardImgs.push(createdEntry.uri)
                                    } else {
                                        storedCards[extraDeck[j].id] = info.uri
                                        cardImgs.push(info.uri)
                                    }
                                }
                            }
                            this.props.updateStoredCardsList(storedCards)
                            await this._storeCardHash(storedCards)
                            await updateUser(user.displayName, { hasUpdates: false })
                        } else {
                            const storedMap = await this._retrieveCardHash()
                            this.props.updateStoredCardsList(storedMap)
                            cardImgs = Object.values(storedMap)
                        }
                        // await this._loadAssetsAsync(cardImgs)
                        await this._loadAssetsAsync(cardImgs)
                        this.props.navigation.navigate("App")
                        this.props.updateDeckList(userFromDB.decks)
                    } catch (err) {
                        // Without this the app sat on the loading screen forever when the profile couldn't be loaded.
                        console.error(err)
                        this.props.navigation.navigate("Auth")
                    }
                } else {
                    await this._loadAssetsAsync()
                    this.retrieveDocumentInfo()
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
            require("../assets/searchIcon.png"),
            require("../assets/skeletonscreen.gif"),
            require("../assets/upArrow.png"),
            // require("../assets/yugioh_gif1.gif"),
            // require("../assets/yugioh_gif2.gif"),
            require("../assets/returnToHand.gif"),
            require("../assets/loadingScreen-1.gif"),
            require("../assets/loadingGifAdvanced1.png"),
            require("../assets/loadingGifAdvanced2.png"),
            require('../assets/images/deckConstructor.png'),
            require('../assets/images/cardSearch.jpeg'),
            require('../assets/images/duelingRoom.png'),
            ...images
        ]);
        await Promise.all([...imageAssets]);
    }


    render() {
        const interpolateColor = this.state.animatedValue.interpolate({
            inputRange: [0, 150],
            outputRange: ['rgb(0,0,0)', 'rgb(230, 77, 61)']
        })


        return (
            <Animated.View style={{ backgroundColor: interpolateColor, flex: 1, justifyContent: "center", alignItems: "center" }}>
                {/* <FadeImage source={require('../assets/textLoading.gif')} style={{ height: 200, width: Dimensions.get("window").width, zIndex: 0, position: "absolute", left: 0, right: 0, bottom: 0, top: 0 }} /> */}
                <FadeImage source={require('../assets/loadingGifAdvanced.gif')} style={{ height: 100, width: 100, zIndex: 0 }} />
            </Animated.View>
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