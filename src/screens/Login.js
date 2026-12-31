import React, { useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import AppButton from '../ui/AppButton';
import { AuthLink, AuthPage, EMAIL_RE, Field, FormProblem } from '../components/AuthForm';
import { auth } from '../../backend/client';

export default function Login({ navigation }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const busy = useRef(false); // set at once, before the button redraws
  const passwordField = useRef(null);

  const type = (key, set) => (value) => { set(value); setErrors({}); };

  const logIn = async () => {
    if (busy.current) return;
    Keyboard.dismiss();
    const found = {};
    if (!EMAIL_RE.test(email.trim())) found.email = 'Enter your email address.';
    if (!password) found.password = 'Enter your password.';
    setErrors(found);
    if (Object.keys(found).length) return;
    busy.current = true;
    setLoading(true);
    try {
      // On success the sign-in listener takes the app to the home screen.
      const { user } = await auth.signInWithEmailAndPassword(email.trim(), password);
      // An account whose sign-up stopped before the username: go on from there.
      if (user && !user.displayName) navigation.navigate('SignUp');
    } catch (err) {
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') setErrors({ password: 'Wrong email or password.' });
      else if (err.code === 'auth/too-many-requests') setErrors({ form: err.message || 'Too many tries. Wait a moment, then try again.' });
      else setErrors({ form: "Couldn't log in. Check your connection and try again." });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthPage title="Log In" footer={<AuthLink words="New here?" link="Create account" onPress={() => navigation.navigate('SignUp')} />}>
      <Field
        label="Email"
        value={email}
        error={errors.email}
        onChangeText={type('email', setEmail)}
        placeholder="yugi@moto.com"
        keyboardType="email-address"
        textContentType="username"
        autoComplete="email"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordField.current && passwordField.current.focus()}
      />
      <Field
        ref={passwordField}
        secure
        label="Password"
        value={password}
        error={errors.password}
        onChangeText={type('password', setPassword)}
        textContentType="password"
        autoComplete="current-password"
        returnKeyType="go"
        onSubmitEditing={logIn}
      />
      <FormProblem>{errors.form}</FormProblem>
      <AppButton title="Log In" onPress={logIn} loading={loading} style={{ marginTop: 6 }} />
      <AppButton title="Forgot your password?" variant="text" onPress={() => navigation.navigate('Forgot')} style={{ marginTop: 4 }} />
    </AuthPage>
  );
}
