import React, { Component } from 'react';
import { Alert, ActivityIndicator, Keyboard, KeyboardAvoidingView, StyleSheet, TouchableOpacity, Dimensions, Image } from 'react-native';

import { Button, Block, Input, Text } from '../components';
import { theme } from '../constants';
import * as ImagePicker from 'expo-image-picker'
import { randomUUID } from 'expo-crypto';
import defaultAvatarImage from "../../assets/default-image.jpg"
import { storage, auth, firestore } from "../../backend/client"
import { updateUserInfo } from "../../backend/methods"

import { createUser } from "../actions"
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';

class SignUp extends Component {
  state = {
    email: null,
    username: null,
    password: null,
    inviteCode: null,
    errors: [],
    loading: false,
    uploading: false,
    image: null
  }
  validEmail = (e) => {
    var filter = /^\s*[\w\-\+_]+(\.[\w\-\+_]+)*\@[\w\-\+_]+\.[\w\-\+_]+(\.[\w\-\+_]+)*\s*$/;
    return String(e).search(filter) != -1;
  }

  handleSignUp = async () => {
    // Ignore taps while a sign-up is in progress (the flag is set at once, before re-render).
    if (this.busy) return;
    this.busy = true;
    try {
      await this.signUpWithForm();
    } finally {
      this.busy = false;
      this.setState({ loading: false });
    }
  }

  signUpWithForm = async () => {
    const { navigation } = this.props;
    const { email, username, password, inviteCode } = this.state;
    const errors = [];

    Keyboard.dismiss();
    this.setState({ loading: true });

    // check with backend API or with some static data
    if (!this.validEmail(email)) errors.push('email');
    if (!username) errors.push('username');
    if (!password) errors.push('password');

    if (!errors.length) {
      const user = {
        email, username, password, inviteCode,
        "imageURL": this.state.image || null
      }

      //check if user email exists as authenticated user

      await this.signUp(user)
      this.setState({ loading: false });

    } else {
      this.setState({ errors, loading: false });

    }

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
        const uploadUrl = await this.uploadImageAsync(pickerResult.assets[0].uri);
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
    if (typeof blob.close === "function") blob.close();
    return await snapshot.ref.getDownloadURL();
  }
  signUp = async (user) => {
    //create the account on the local server
    try {
      await firestore.collection("users").doc(user.username).get()
        .then(async (docSnapshot) => {
          if (docSnapshot.exists) {
            return Alert.alert("Username already taken!")
          } else {
            await auth.createUserWithEmailAndPassword(user.email, user.password, user.inviteCode);
            await auth.currentUser.updateProfile({
              photoURL: user.photoURL,
              displayName: user.username
            })
            // await auth.signInWithEmailAndPassword(user.email, user.password);
            Alert.alert(
              'Success!',
              'Your account has been created',
            )
            //update redux store with user info
            this.props.createUser(user)
            // Write the profile before signing back in: signing in triggers the auth listener,
            // which loads this document and would find nothing if it came second.
            // The password is never stored in Firestore.
            const { password, inviteCode, ...profile } = user
            await updateUserInfo(profile)
            await auth.signOut()
            await auth.signInWithEmailAndPassword(user.email, user.password)
          }
        });
      //users can currently overwrite other usernames during signUp



    } catch (err) {
      if (err.code === "auth/weak-password") {
        Alert.alert("Password must have at least six characters.")
      } else if (err.code === "auth/email-already-in-use") {
        Alert.alert("An account with that email already exists. Please log in.")
      } else if (err.code === "auth/invalid-email") {
        Alert.alert("That email address isn't valid.")
      } else if (err.code === "auth/invalid-invite") {
        Alert.alert("Invite code not valid", "Check the code you were sent. Each code works for one account.")
      } else if (err.code === "auth/too-many-requests") {
        Alert.alert("Too many attempts", err.message)
      } else {
        Alert.alert(err.toString())
      }
      console.log(err)
      return false
    }
    //create user info in firestore, update user object to contain displayName
  }

  render() {
    const { navigation } = this.props;
    const { loading, errors } = this.state;
    const hasErrors = key => errors.includes(key) ? styles.hasErrors : null;

    return (
      <KeyboardAvoidingView style={styles.signup} behavior="padding">
        <Block padding={[0, theme.sizes.base * 2]}>
          <Text h1 bold>Sign Up</Text>
          <TouchableOpacity style={styles.avatarContainer} onPress={this._pickImage}>
            <Image style={styles.avatar} source={this.state.uploading ? require("../../assets/loading.gif") : (this.state.image ? { uri: this.state.image } : defaultAvatarImage)} />
          </TouchableOpacity>
          <Block middle>
            <Input
              email
              label="Email"
              error={hasErrors('email')}
              style={[styles.input, hasErrors('email')]}
              defaultValue={this.state.email}
              placeholder={"yugi@moto.com"}
              onChangeText={text => this.setState({ email: text })}
            />
            <Input
              label="Username"
              error={hasErrors('username')}
              style={[styles.input, hasErrors('username')]}
              defaultValue={this.state.username}
              placeholder={"yugimoto"}
              onChangeText={text => this.setState({ username: text })}
            />
            <Input
              secure
              label="Password"
              error={hasErrors('password')}
              style={[styles.input, hasErrors('password')]}
              defaultValue={this.state.password}
              placeholder={"******"}
              onChangeText={text => this.setState({ password: text })}
            />
            <Input
              label="Invite code"
              style={styles.input}
              defaultValue={this.state.inviteCode}
              placeholder={"ABCD-EFGH-JKLM"}
              autoCapitalize="characters"
              onChangeText={text => this.setState({ inviteCode: text })}
            />
            <Button gradient onPress={() => this.handleSignUp()} disabled={loading}>
              {loading ?
                <ActivityIndicator size="small" color="white" /> :
                <Text bold white center>Sign Up</Text>
              }
            </Button>

            <Button onPress={() => navigation.navigate('Welcome')}>
              <Text gray caption center style={{ textDecorationLine: 'underline' }}>
                Back
              </Text>
            </Button>
          </Block>
        </Block>
      </KeyboardAvoidingView>
    )
  }
}



const mapStateToProps = (state) => {
  const { user, cards } = state
  return { user, cards }
};
const mapDispatchToProps = dispatch => (
  bindActionCreators({
    createUser
  }, dispatch)
);

export default connect(mapStateToProps, mapDispatchToProps)(SignUp);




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
    width: 130,
    height: 130,
    borderRadius: 63,
    borderWidth: 2,
    borderColor: 'rgb(130, 69, 91)',
    marginBottom: 10,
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
  },
  signup: {
    flex: 1,
    justifyContent: 'center',
  },
  input: {
    borderRadius: 0,
    borderWidth: 0,
    borderBottomColor: theme.colors.gray2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hasErrors: {
    borderBottomColor: theme.colors.accent,
  }
})
