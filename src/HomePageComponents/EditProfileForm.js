import React, { Component } from "react"
import { StyleSheet, Text, View, Dimensions } from 'react-native';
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

    changePassword = (currentPassword, newPassword) => auth.changePassword(currentPassword, newPassword)
    changeEmail = (currentPassword, newEmail) => auth.changeEmail(currentPassword, newEmail)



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
            <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
                <View style={styles.container}>
                    <TouchableOpacity style={styles.avatarContainer} onPress={this._pickImage} accessibilityLabel="Change profile picture">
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
                </View>
            </TouchableWithoutFeedback>
        )
    }
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff',
        alignItems: 'center',
        justifyContent: 'center',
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
        width: Dimensions.get("window").width - 64,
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
        width: Dimensions.get("window").width - 64,
        height: 50,
        alignSelf: "center"
    },
    textSubmitButton: {
        color: 'white',
        fontWeight: '800',
        fontSize: 18
    }
});
