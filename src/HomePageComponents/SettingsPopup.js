import React, { Component } from "react"
import { StyleSheet, View, Dimensions, FlatList, Text, TouchableOpacity, Image, Switch } from 'react-native';
import Dialog, { DialogContent, DialogTitle, DialogFooter, DialogButton, ScaleAnimation } from '../components/Dialog';
import { TextInput } from "react-native-gesture-handler";
import { updateMainDeckInfo, retrieveDeckInfo, deleteDeck, hostDuel, joinDuel } from "../../backend/methods"
import { tutorialProgress } from "../../backend/client"
import { duelAlert } from "../components/duelAlert"
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, radius, switchColors, type } from '../ui/theme';


export default class SettingsPopup extends Component {
    constructor(props) {
        super(props)
        // Start from the settings the app is using right now. These come from storage, or from
        // the defaults (music on) when nothing has been saved yet.
        const { musicEnabled = true, soundEffectsEnabled = false } = props.preferences || {}
        this.state = { musicEnabled, soundEffectsEnabled, reminders: null } // reminders: kept on the server, null until it answers
    }
    loadReminders = () => tutorialProgress(this.props.username, []).then(({ reminders }) => this.setState({ reminders: reminders !== false }), () => { })
    updateReminders = async (isOn) => {
        this.setState({ reminders: isOn })
        try {
            await tutorialProgress(this.props.username, [], isOn)
        } catch (err) {
            this.setState({ reminders: !isOn })
            duelAlert("Not saved", "The server didn't answer. Please try again.")
        }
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
        this.loadReminders()
        const presets = await this._retrieveData()
        if (!presets) return // nothing saved yet: keep the app's current settings
        try {
            const { musicEnabled, soundEffectsEnabled } = JSON.parse(presets)
            this.setState({ musicEnabled, soundEffectsEnabled })
        } catch (err) {
            // ignore a corrupt saved value; the next change overwrites it
        }
    }

    renderRow(title, detail, value, onChange, last, disabled) {
        return (
            <View style={[styles.row, !last && styles.rowDivider]}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={styles.rowTitle}>{title}</Text>
                    <Text style={styles.rowDetail}>{detail}</Text>
                </View>
                <Switch
                    value={value}
                    {...switchColors}
                    activeThumbColor={colors.text}
                    onValueChange={onChange}
                    disabled={disabled}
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
                    {this.renderRow("Sound Effects", "Sounds during a duel", this.state.soundEffectsEnabled, (isOn) => this.updateSoundEffectsEnabled(isOn))}
                    {this.renderRow("Duel-lingo Reminders", "A question from Juno, once a day", !!this.state.reminders, (isOn) => this.updateReminders(isOn), true, this.state.reminders === null)}
                </View>
            </View>
        )
    }
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    heading: {
        ...StyleSheet.flatten(type.heading),
        marginBottom: 12,
    },
    card: {
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingHorizontal: 14,
    },
    row: {
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 18,
    },
    rowDivider: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
    },
    rowTitle: type.rowTitle,
    rowDetail: {
        fontSize: 12,
        color: colors.textMuted,
        marginTop: 2,
    },
});
