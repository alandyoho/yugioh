import React, { Component } from "react"
import { StyleSheet, Text, View, Dimensions, TextInput, ActivityIndicator, ScrollView, Image, TouchableOpacity } from 'react-native';
import Alert from '../components/duelAlert';
import { TouchableWithoutFeedback, Keyboard } from 'react-native';
// import { auth } from "../backend/client"
import defaultAvatarImage from "../../assets/default-image.jpg"
import { updateUserInfo, updateUser } from "../../backend/methods"


import { auth, changeShownName, storage } from "../../backend/client"
import { setMyName, shown } from "../utils/playerNames"
// import { ImagePicker, Permissions } from 'expo';
import * as ImagePicker from 'expo-image-picker'
import { randomUUID } from 'expo-crypto';
import { colors, type } from '../ui/theme';
import AppButton from '../ui/AppButton';



export default class EditProfileForm extends Component {
    constructor() {
        super()
        this.state = {
            userId: "",
            image: null
        }
        this.inputs = {};
    }
    _pickImage = async () => {
        await ImagePicker.requestMediaLibraryPermissionsAsync();
        let pickerResult = await ImagePicker.launchImageLibraryAsync({
            allowsEditing: true,
            aspect: [4, 3],
        });
        this._handleImagePicked(pickerResult);
    };

    _handleImagePicked = async pickerResult => {
        try {
            this.setState({ uploading: true });

            if (!pickerResult.canceled) {
                // The old Firebase version swapped in a "thumb_" copy made by a cloud function that
                // was never deployed, so the picture broke after 10 seconds. Use the upload directly.
                const uploadUrl = await this.uploadImageAsync(pickerResult.assets[0].uri);
                await auth.currentUser.updateProfile({ photoURL: uploadUrl })
                this.props.updateUser({ "imageURL": uploadUrl })
                await updateUser(this.props.user.username, { "imageURL": uploadUrl })

                // //create user info in firestore, update user object to contain displayName
                //     await updateUserInfo(user)



                this.setState({ image: uploadUrl });





            }
        } catch (e) {
            console.log(e);
            alert('Upload failed, sorry :(');
        } finally {
            this.setState({ uploading: false });
        }
    };

    uploadImageAsync = async (uri) => {
        const blob = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.onload = function () {
                resolve(xhr.response);
            };
            xhr.onerror = function (e) {
                console.log(e);
                reject(new TypeError('Network request failed'));
            };
            xhr.responseType = 'blob';
            xhr.open('GET', uri, true);
            xhr.send(null);
        });
        const ref = storage
            .ref()
            .child(randomUUID());
        const snapshot = await ref.put(blob);
        if (typeof blob.close === 'function') blob.close();
        return await snapshot.ref.getDownloadURL();
    }


    focusNextField = (key) => {
        this.inputs[key].focus();
    }
    submitChanges = async (user) => {
        try {
            await updateUserInfo(user)
            return "successfully created account"
        } catch (error) {
            return false
        }
    }
    componentDidMount() {
        // console.log("user beans", this.props.user)
    }

    submitPasswordChange = async () => {
        const { currentPassword, newPassword, confirmPassword } = this.state
        if (!currentPassword || !newPassword) return Alert.alert("Enter your current password and a new one.")
        if (newPassword.length < 6) return Alert.alert("Password must have at least six characters.")
        if (newPassword !== confirmPassword) return Alert.alert("The new passwords don't match.")
        this.setState({ changingPassword: true })
        try {
            await auth.changePassword(currentPassword, newPassword)
            this.setState({ currentPassword: "", newPassword: "", confirmPassword: "" })
            Alert.alert("Password changed", "You've been signed out on your other devices.")
        } catch (err) {
            Alert.alert(err.code === "auth/invalid-credential" ? "Your current password is incorrect." : `Couldn't change your password: ${err.message}`)
        }
        this.setState({ changingPassword: false })
    }

    // Only the name on screen changes (utils/playerNames.js), so it's fine in the middle of a duel.
    submitUsername = async () => {
        const name = (this.state.newUsername || "").trim()
        if (!name || name === shown(this.props.user.username)) return
        Keyboard.dismiss()
        this.setState({ changingUsername: true })
        try {
            const saved = await changeShownName(this.props.user.username, name)
            setMyName(this.props.user.username, saved)
            this.setState({ newUsername: null })
            Alert.alert("Username changed", `Everyone sees you as ${saved} now, also in the duels you're playing.`)
        } catch (err) {
            Alert.alert("Couldn't change your username", err.message)
        }
        this.setState({ changingUsername: false })
    }

    renderUsername(user) {
        const { newUsername, changingUsername } = this.state
        const current = shown(user.username) || ""
        const typed = newUsername == null ? current : newUsername
        const changed = !!typed.trim() && typed.trim() !== current
        return (
            <View style={styles.field}>
                <Text style={styles.fieldLabel}>Username</Text>
                <View style={styles.usernameRow}>
                    <TextInput
                        style={[styles.fieldValue, styles.usernameInput]}
                        value={typed}
                        onChangeText={text => this.setState({ newUsername: text })}
                        onSubmitEditing={this.submitUsername}
                        editable={!changingUsername}
                        maxLength={16}
                        returnKeyType="done"
                        keyboardAppearance="dark"
                        autoCapitalize="none"
                        autoCorrect={false}
                        spellCheck={false}
                        accessibilityLabel="Username"
                    />
                    {changed && <AppButton size="small" title="Save" loading={changingUsername} onPress={this.submitUsername} accessibilityLabel="Save your new username" />}
                </View>
                <Text style={styles.hint}>{changed ? "3 to 16 letters, numbers or _" : "Tap the name to change it"}</Text>
            </View>
        )
    }

    renderPasswordInput(key, placeholder) {
        return (
            <TextInput
                style={styles.passwordInput}
                placeholder={placeholder}
                placeholderTextColor={colors.textFaint}
                secureTextEntry
                keyboardAppearance="dark"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={key === "currentPassword" ? "current-password" : "new-password"}
                value={this.state[key] || ""}
                onChangeText={text => this.setState({ [key]: text })}
                accessibilityLabel={placeholder}
            />
        )
    }



    renderField(label, value) {
        return (
            <View style={styles.field} key={label}>
                <Text style={styles.fieldLabel}>{label}</Text>
                <Text style={styles.fieldValue} numberOfLines={1}>{value || "—"}</Text>
            </View>
        )
    }

    render() {
        const { user } = this.props;
        return (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
            <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
                <View style={styles.inner}>
                    <Text style={styles.heading}>Profile</Text>
                    <TouchableOpacity style={styles.avatarContainer} onPress={this._pickImage} disabled={this.state.uploading} accessibilityLabel="Change profile picture">
                        <View>
                            <Image
                                source={this.state.image ? { uri: this.state.image } : (user.imageURL ? { uri: user.imageURL } : defaultAvatarImage)}
                                style={styles.avatar} />
                            {this.state.uploading && <ActivityIndicator color={colors.accent} size={"large"} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />}
                        </View>
                        <Text style={styles.avatarHint}>{this.state.uploading ? "Uploading…" : "Tap to change picture"}</Text>
                    </TouchableOpacity>
                    {!!user.name && this.renderField("Full name", user.name)}
                    {this.renderUsername(user)}
                    {this.renderField("Email address", user.email)}
                    <Text style={styles.sectionTitle}>Change password</Text>
                    {this.renderPasswordInput("currentPassword", "Current password")}
                    {this.renderPasswordInput("newPassword", "New password")}
                    {this.renderPasswordInput("confirmPassword", "Confirm new password")}
                    <AppButton title="Change password" loading={this.state.changingPassword} onPress={this.submitPasswordChange} accessibilityLabel="Change password" style={{ marginTop: 16, alignSelf: "stretch" }} />
                </View>
            </TouchableWithoutFeedback>
            </ScrollView>
        )
    }
}

const styles = StyleSheet.create({
    // Sized to the popup, not the screen: fields used to be screen-wide and got cut off.
    scroll: {
        flex: 1,
        alignSelf: 'stretch',
    },
    container: {
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'flex-start',
        paddingHorizontal: 16,
        paddingTop: 4,
        paddingBottom: 16,
    },
    heading: type.heading,
    inner: {
        width: '100%',
        maxWidth: 480,
        alignItems: 'center',
    },
    avatarContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
    },
    avatar: {
        width: 96,
        height: 96,
        borderRadius: 48,
        borderWidth: 2,
        borderColor: colors.accent,
        marginBottom: 10,
    },
    avatarHint: {
        color: colors.accent,
        fontSize: 13,
    },
    field: {
        width: '100%',
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
    },
    fieldLabel: {
        color: colors.textMuted,
        fontSize: 13,
        marginBottom: 2,
    },
    fieldValue: {
        color: colors.text,
        fontSize: 17,
    },
    usernameRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
    },
    usernameInput: {
        flex: 1,
        paddingVertical: 8,
    },
    hint: {
        color: colors.textMuted,
        fontSize: 13,
    },
    sectionTitle: {
        width: '100%',
        color: colors.accent,
        fontWeight: '700',
        fontSize: 15,
        marginTop: 22,
        marginBottom: 4,
    },
    passwordInput: {
        width: '100%',
        height: 40,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        fontSize: 16,
        color: colors.text,
    },
});
