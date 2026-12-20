import React, { Component } from "react"
import { StyleSheet, Text, View, Dimensions, TextInput, Alert, ActivityIndicator, ScrollView } from 'react-native';
import { TouchableWithoutFeedback, Keyboard } from 'react-native';
// import { auth } from "../backend/client"
import defaultAvatarImage from "../../assets/default-image.jpg"
import { updateUserInfo, updateUser } from "../../backend/methods"

import Image from 'react-native-image-progress';
import ProgressBar from 'react-native-progress/Pie'

import { auth, storage } from "../../backend/client"
// import { ImagePicker, Permissions } from 'expo';
import * as ImagePicker from 'expo-image-picker'
import { randomUUID } from 'expo-crypto';
import { TouchableOpacity } from "react-native-gesture-handler";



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

    renderPasswordInput(key, placeholder) {
        return (
            <TextInput
                style={styles.passwordInput}
                placeholder={placeholder}
                placeholderTextColor="#999"
                secureTextEntry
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
                    <TouchableOpacity style={styles.avatarContainer} onPress={this._pickImage} disabled={this.state.uploading} accessibilityLabel="Change profile picture">
                        <Image
                            source={this.state.image ? { uri: this.state.image } : (user.imageURL ? { uri: user.imageURL } : defaultAvatarImage)}
                            indicator={ProgressBar}
                            indicatorProps={{
                                size: 80,
                                borderWidth: 0,
                                color: 'rgb(130, 69, 91)',
                                unfilledColor: 'rgba(200, 200, 200, 0.2)'
                            }}
                            imageStyle={styles.avatar}
                            style={{ ...styles.avatar, borderColor: "transparent" }} />
                        <Text style={styles.avatarHint}>{this.state.uploading ? "Uploading…" : "Tap to change picture"}</Text>
                    </TouchableOpacity>
                    {this.renderField("Full name", user.name)}
                    {this.renderField("Username", user.username)}
                    {this.renderField("Email address", user.email)}
                    <Text style={styles.sectionTitle}>Change password</Text>
                    {this.renderPasswordInput("currentPassword", "Current password")}
                    {this.renderPasswordInput("newPassword", "New password")}
                    {this.renderPasswordInput("confirmPassword", "Confirm new password")}
                    <TouchableOpacity style={styles.submitButton} onPress={this.submitPasswordChange} disabled={this.state.changingPassword} accessibilityRole="button" accessibilityLabel="Change password">
                        {this.state.changingPassword ? <ActivityIndicator color="#FFF" /> : <Text style={styles.submitButtonText}>Change password</Text>}
                    </TouchableOpacity>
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
        backgroundColor: '#fff',
    },
    container: {
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
        paddingBottom: 24,
    },
    inner: {
        width: '100%',
        maxWidth: 480,
        alignItems: 'center',
    },
    avatarContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: "#ffff",
        padding: 15
    },
    avatar: {
        width: 110,
        height: 110,
        borderRadius: 55,
        borderWidth: 2,
        borderColor: 'rgb(130, 69, 91)',
        marginBottom: 10,
    },
    avatarHint: {
        color: 'rgb(130, 69, 91)',
        fontSize: 13,
    },
    field: {
        width: '100%',
        paddingVertical: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#ccc',
    },
    fieldLabel: {
        color: '#888',
        fontSize: 13,
        marginBottom: 2,
    },
    fieldValue: {
        color: 'black',
        fontSize: 17,
    },
    sectionTitle: {
        width: '100%',
        color: 'rgb(130, 69, 91)',
        fontWeight: '700',
        fontSize: 15,
        marginTop: 22,
        marginBottom: 4,
    },
    passwordInput: {
        width: '100%',
        height: 40,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: '#ccc',
        fontSize: 16,
        color: 'black',
    },
    submitButtonText: {
        color: '#FFF',
        fontWeight: '700',
        textAlign: 'center',
    },
    welcomeDuelist: {
        color: 'black',
        fontWeight: '800',
        fontSize: 30,
        fontStyle: "italic",
        alignSelf: "center"
    },
    submitButton: {
        backgroundColor: 'rgb(130, 69, 91)',
        marginTop: 10,
        borderRadius: 10,
        width: '100%',
        height: 50,
        alignSelf: "center",
        justifyContent: "center",
    },
    textSubmitButton: {
        color: 'white',
        fontWeight: '800',
        fontSize: 18
    }
});
