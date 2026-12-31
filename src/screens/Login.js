import React, { Component } from 'react'
import { Keyboard, KeyboardAvoidingView, StyleSheet } from 'react-native'
import Alert from '../components/duelAlert'

import { Block, Input, Text } from '../components';
import { theme } from '../constants';
import { CardDrift } from '../ui/terminal';
import AppButton from '../ui/AppButton';

const VALID_EMAIL = "yugi@moto.com";
const VALID_PASSWORD = "******";
import { createUser } from "../actions"
import { connect } from 'react-redux';
import { bindActionCreators } from 'redux';
import { auth } from "../../backend/client"

class Login extends Component {
  state = {
    email: "",
    password: "",
    errors: [],
    loading: false,
  }
  validEmail = (e) => {
    var filter = /^\s*[\w\-\+_]+(\.[\w\-\+_]+)*\@[\w\-\+_]+\.[\w\-\+_]+(\.[\w\-\+_]+)*\s*$/;
    return String(e).search(filter) != -1;
  }
  signIn = async (email, password) => {
    return await auth.signInWithEmailAndPassword(email, password);
  };

  handleLogin = async () => {
    // Ignore taps while a login is in progress (the flag is set at once, before re-render).
    if (this.busy) return;
    this.busy = true;
    try {
      await this.login();
    } finally {
      this.busy = false;
    }
  }

  login = async () => {
    const { navigation } = this.props;
    const { email, password } = this.state;
    const errors = [];

    Keyboard.dismiss();
    this.setState({ loading: true });

    // check with backend API or with some static data
    if (!this.validEmail(email)) {
      errors.push('email');
    }
    if (!password.length) {
      errors.push("password")
    }
    if (errors.length) {
      this.setState({ loading: false, errors });
    } else {
      try {
        await this.signIn(email, password)
      } catch (err) {
        if (err.code === "auth/user-not-found") {
          Alert.alert('Email does not exist!')
        } else if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
          Alert.alert('Invalid email or password!')
        } else if (err.code === "auth/too-many-requests") {
          Alert.alert('Too many attempts. Please wait a moment and try again.')
        } else {
          console.log(err.toString())
          Alert.alert('Login failed', err.message)
        }
      }
      this.setState({ loading: false });
    }






  }

  render() {
    const { navigation } = this.props;
    const { loading, errors } = this.state;
    const hasErrors = key => errors.includes(key) ? styles.hasErrors : null;

    return (
      <KeyboardAvoidingView style={styles.login} behavior="padding">
        <CardDrift shade="form" />
        <Block padding={[0, theme.sizes.base * 2]}>
          <Text h1 bold>Log In</Text>
          <Block middle>
            <Input
              label="Email"
              error={hasErrors('email')}
              style={[styles.input, hasErrors('email')]}
              placeholder={"yugi@moto.com"}
              onChangeText={text => this.setState({ email: text })}
            />
            <Input
              secure
              label="Password"
              error={hasErrors('password')}
              style={[styles.input, hasErrors('password')]}
              placeholder={"******"}
              onChangeText={text => this.setState({ password: text })}
            />
            <AppButton title="Log In" onPress={this.handleLogin} loading={loading} style={{ marginVertical: 8 }} />

            <AppButton title="Forgot your password?" variant="text" onPress={() => navigation.navigate('Forgot')} style={{ marginVertical: 8 }} />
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

export default connect(mapStateToProps, mapDispatchToProps)(Login);


const styles = StyleSheet.create({
  login: {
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
