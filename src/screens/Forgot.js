import React, { Component } from 'react';
import { Alert, ActivityIndicator, Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';

import { Button, Block, Input, Text } from '../components';
import { theme } from '../constants';
import { auth } from '../../backend/client';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Forgotten password, in two steps: ask for a 6-digit code by email, then type it with a new
// password. A correct code signs you in, and the app goes on as after logging in.
// If the server can't send email, it says to ask the person who runs it instead
// (`npm run reset-password -- <email>` in the server folder).
export default class Forgot extends Component {
  state = {
    step: 'email', // 'email', then 'code'
    email: '',
    code: '',
    password: '',
    confirm: '',
    errors: [],
    loading: false,
  }

  askOwner(email) {
    Alert.alert(
      'Ask the server owner',
      `Passwords can't be emailed from this server. Ask the person who runs it to reset the password for ${email}. They'll give you a temporary one, which you can change from your profile.`,
      [{ text: 'OK', onPress: () => this.props.navigation.navigate('Login') }],
      { cancelable: false }
    );
  }

  sendCode = async () => {
    if (this.state.loading) return;
    const email = this.state.email.trim();
    Keyboard.dismiss();
    if (!EMAIL_RE.test(email)) {
      this.setState({ errors: ['email'] });
      Alert.alert('Check your email address', "That doesn't look like an email address.");
      return;
    }
    this.setState({ errors: [], loading: true });
    try {
      await auth.requestPasswordReset(email);
      this.setState({ step: 'code', code: '' });
    } catch (err) {
      if (err.code === 'auth/reset-unavailable') this.askOwner(email);
      else if (err.code === 'auth/too-many-requests') Alert.alert('Too many codes asked for', err.message);
      else Alert.alert("Couldn't send a code", 'Check your connection and try again.');
    } finally {
      this.setState({ loading: false });
    }
  }

  resetPassword = async () => {
    if (this.state.loading) return;
    const { email, code, password, confirm } = this.state;
    Keyboard.dismiss();
    const errors = [];
    if (code.replace(/\D/g, '').length !== 6) errors.push('code');
    if (password.length < 6) errors.push('password');
    if (password !== confirm) errors.push('confirm');
    this.setState({ errors });
    if (errors.includes('code')) return Alert.alert('Check the code', 'The code in the email has 6 digits.');
    if (errors.includes('password')) return Alert.alert('Choose a longer password', 'Use at least 6 characters.');
    if (errors.includes('confirm')) return Alert.alert("Passwords don't match", 'Type the same new password twice.');

    this.setState({ loading: true });
    try {
      // On success the sign-in listener takes the app to the home screen.
      await auth.confirmPasswordReset(email.trim(), code, password);
    } catch (err) {
      this.setState({ loading: false });
      if (err.code === 'auth/invalid-code') {
        this.setState({ errors: ['code'] });
        Alert.alert("That code didn't work", "It may be mistyped or expired, or replaced by a newer one. Check the latest email, or send a new code.");
      } else if (err.code === 'auth/too-many-requests') {
        Alert.alert('Too many tries', err.message);
      } else if (err.code === 'auth/weak-password') {
        Alert.alert('Choose a longer password', err.message);
      } else {
        Alert.alert("Couldn't reset your password", 'Check your connection and try again.');
      }
    }
  }

  renderEmailStep(hasErrors) {
    const { loading } = this.state;
    return (
      <>
        <Text gray style={styles.note}>Type your account's email. We'll send it a 6-digit code to reset your password.</Text>
        <Input
          label="Email"
          error={hasErrors('email')}
          style={[styles.input, hasErrors('email')]}
          defaultValue={this.state.email}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          onChangeText={text => this.setState({ email: text })}
        />
        <Button gradient onPress={this.sendCode} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color="white" /> : <Text bold white center>Send code</Text>}
        </Button>
      </>
    );
  }

  renderCodeStep(hasErrors) {
    const { loading, email } = this.state;
    return (
      <>
        <Text gray style={styles.note}>
          If {email.trim()} has an account, a code is on its way. It can take a minute, so check spam too. It works for 15 minutes.
        </Text>
        <Input
          label="6-digit code"
          error={hasErrors('code')}
          style={[styles.input, hasErrors('code')]}
          value={this.state.code}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={7}
          onChangeText={text => this.setState({ code: text })}
        />
        <Input
          secure
          label="New password"
          error={hasErrors('password')}
          style={[styles.input, hasErrors('password')]}
          textContentType="newPassword"
          onChangeText={text => this.setState({ password: text })}
        />
        <Input
          secure
          label="Confirm new password"
          error={hasErrors('confirm')}
          style={[styles.input, hasErrors('confirm')]}
          textContentType="newPassword"
          onChangeText={text => this.setState({ confirm: text })}
        />
        <Button gradient onPress={this.resetPassword} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color="white" /> : <Text bold white center>Reset password</Text>}
        </Button>
        <Button onPress={this.sendCode} disabled={loading}>
          <Text gray caption center style={{ textDecorationLine: 'underline' }}>Send a new code</Text>
        </Button>
        <Button onPress={() => this.setState({ step: 'email', errors: [] })} disabled={loading}>
          <Text gray caption center style={{ textDecorationLine: 'underline' }}>Use a different email</Text>
        </Button>
      </>
    );
  }

  render() {
    const { navigation } = this.props;
    const { errors, step } = this.state;
    const hasErrors = key => errors.includes(key) ? styles.hasErrors : null;

    return (
      <KeyboardAvoidingView style={styles.forgot} behavior="padding">
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Block padding={[0, theme.sizes.base * 2]}>
            <Text h1 bold>Forgot password</Text>
            <Block middle style={{ marginTop: theme.sizes.base }}>
              {step === 'email' ? this.renderEmailStep(hasErrors) : this.renderCodeStep(hasErrors)}
              <Button onPress={() => navigation.navigate('Login')}>
                <Text gray caption center style={{ textDecorationLine: 'underline' }}>
                  Back to Login
                </Text>
              </Button>
            </Block>
          </Block>
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }
}

const styles = StyleSheet.create({
  forgot: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: theme.sizes.base * 2,
  },
  note: {
    marginBottom: theme.sizes.base,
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
