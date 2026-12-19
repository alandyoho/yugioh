import React, { Component } from 'react';
import { Alert, ActivityIndicator, Keyboard, KeyboardAvoidingView, StyleSheet } from 'react-native';

import { Button, Block, Input, Text } from '../components';
import { theme } from '../constants';

export default class Forgot extends Component {
  state = {
    email: '',
    errors: [],
    loading: false,
  }

  // There's no email service on the local server, so a forgotten password is reset by
  // whoever runs it (`npm run reset-password -- <email>` in the server folder).
  handleForgot() {
    const { navigation } = this.props;
    const email = this.state.email.trim();
    Keyboard.dismiss();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.setState({ errors: ['email'] });
      Alert.alert('Error', 'Please check your email address.', [{ text: 'Try again' }], { cancelable: false });
      return;
    }

    this.setState({ errors: [] });
    Alert.alert(
      'Ask the server owner',
      `Passwords can't be emailed from this server. Ask the person who runs it to reset the password for ${email}. They'll give you a temporary one, which you can change from your profile.`,
      [{ text: 'OK', onPress: () => navigation.navigate('Login') }],
      { cancelable: false }
    );
  }

  render() {
    const { navigation } = this.props;
    const { loading, errors } = this.state;
    const hasErrors = key => errors.includes(key) ? styles.hasErrors : null;

    return (
      <KeyboardAvoidingView style={styles.forgot} behavior="padding">
        <Block padding={[0, theme.sizes.base * 2]}>
          <Text h1 bold>Forgot</Text>
          <Block middle>
            <Input
              label="Email"
              error={hasErrors('email')}
              style={[styles.input, hasErrors('email')]}
              defaultValue={this.state.email}
              onChangeText={text => this.setState({ email: text })}
            />
            <Button gradient onPress={() => this.handleForgot()}>
              {loading ?
                <ActivityIndicator size="small" color="white" /> :
                <Text bold white center>Forgot</Text>
              }
            </Button>

            <Button onPress={() => navigation.navigate('Login')}>
              <Text gray caption center style={{ textDecorationLine: 'underline' }}>
                Back to Login
              </Text>
            </Button>
          </Block>
        </Block>
      </KeyboardAvoidingView>
    )
  }
}

const styles = StyleSheet.create({
  forgot: {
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
