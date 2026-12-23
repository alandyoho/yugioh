import React, { Component } from "react"
import { StyleSheet, View, Dimensions, FlatList, Text, TouchableOpacity, Image, Switch } from 'react-native';
import Button from '../components/PlainButton';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from '../components/Dialog';
import { TextInput } from "react-native-gesture-handler";
import { updateMainDeckInfo, retrieveDeckInfo, deleteDeck, hostDuel, joinDuel } from "../../backend/methods"
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, switchColors } from '../ui/theme';


export default class SettingsPopup extends Component {
    constructor(props) {
        super(props)
        // Start from the settings the app is using right now. These come from storage, or from
        // the defaults (music on) when nothing has been saved yet.
        const { musicEnabled = true, soundEffectsEnabled = false } = props.preferences || {}
        this.state = { musicEnabled, soundEffectsEnabled }
    }
    _storeData = async ({ musicEnabled, soundEffectsEnabled }) => {
        try {
            const preferences = { musicEnabled, soundEffectsEnabled }
            await AsyncStorage.setItem('sound-preferences', JSON.stringify(preferences));
            this.props.updatePreferences(preferences)
        } catch (error) {

        }
    };
    _retrieveData = async () => {
        try {
            const value = await AsyncStorage.getItem('sound-preferences');
            if (value !== null) {
                // We have data!!
                return value
            }
        } catch (error) {

        }
    };
    updateMusicEnabled = async (isOn) => {
        this.setState({ musicEnabled: isOn })
        await this._storeData({ musicEnabled: isOn, soundEffectsEnabled: this.state.soundEffectsEnabled })
    }
    updateSoundEffectsEnabled = async (isOn) => {
        this.setState({ soundEffectsEnabled: isOn })
        await this._storeData({ musicEnabled: this.state.musicEnabled, soundEffectsEnabled: isOn })
    }


    async componentDidMount() {
        const presets = await this._retrieveData()
        if (!presets) return // nothing saved yet: keep the app's current settings
        try {
            const { musicEnabled, soundEffectsEnabled } = JSON.parse(presets)
            this.setState({ musicEnabled, soundEffectsEnabled })
        } catch (err) {
            // ignore a corrupt saved value; the next change overwrites it
        }
    }

    renderRow(title, detail, value, onChange, last) {
        return (
            <View style={[styles.row, !last && styles.rowDivider]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.rowTitle}>{title}</Text>
                    <Text style={styles.rowDetail}>{detail}</Text>
                </View>
                <Switch
                    value={value}
                    {...switchColors}
                    activeThumbColor={colors.white}
                    onValueChange={onChange}
                    accessibilityLabel={title}
                />
            </View>
        )
    }

    render() {
        return (
            <View style={styles.container}>
                <Text style={styles.heading}>Preferences</Text>
                <View style={styles.card}>
                    {this.renderRow("Music", "Background music on the menus", this.state.musicEnabled, (isOn) => this.updateMusicEnabled(isOn))}
                    {this.renderRow("Sound Effects", "Sounds during a duel", this.state.soundEffectsEnabled, (isOn) => this.updateSoundEffectsEnabled(isOn), true)}
                </View>
            </View>
        )
    }
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.white,
    },
    heading: {
        fontSize: 24,
        fontWeight: "800",
        textAlign: "center",
        marginBottom: 12,
    },
    card: {
        borderRadius: 10,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingHorizontal: 14,
    },
    row: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 14,
    },
    rowDivider: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
    },
    rowTitle: {
        fontSize: 17,
        fontWeight: "700",
    },
    rowDetail: {
        fontSize: 12,
        color: colors.textMuted,
        marginTop: 2,
    },
});
