import React, { useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text } from 'react-native';
import Alert from '../components/duelAlert';
import AppButton from '../ui/AppButton';
import { colors } from '../ui/theme';
import { AuthPage, EMAIL_RE, Field, FormProblem, PASSWORD_MIN } from '../components/AuthForm';
import { auth } from '../../backend/client';

const OFFLINE = 'Check your connection and try again.';

// Forgotten password, in two steps: ask for a 6-digit code by email, then type it with a new
// password. A correct code signs you in, and the app goes on as after logging in.
// If the server can't send email, it says to ask the person who runs it instead
// (`npm run reset-password -- <email>` in the server folder).
export default function Forgot({ navigation }) {
  const [step, setStep] = useState('email'); // 'email', then 'code'
  const [form, setForm] = useState({ email: '', code: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const busy = useRef(false); // set at once, before the button redraws

  const email = form.email.trim();
  const type = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: null, form: null }));
  };
  const run = async (work) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try { await work(); } finally { busy.current = false; setLoading(false); }
  };

  const askOwner = () => Alert.alert(
    'Ask the server owner',
    `Passwords can't be emailed from this server. Ask the person who runs it to reset the password for ${email}. They'll give you a temporary one, which you can change from your profile.`,
    [{ text: 'OK', onPress: () => navigation.navigate('Login') }],
    { cancelable: false }
  );

  const sendCode = () => {
    Keyboard.dismiss();
    if (!EMAIL_RE.test(email)) return setErrors({ email: 'Enter your email address.' });
    setErrors({});
    return run(async () => {
      try {
        await auth.requestPasswordReset(email);
        setForm((f) => ({ ...f, code: '' }));
        setStep('code');
      } catch (err) {
        if (err.code === 'auth/reset-unavailable') askOwner();
        else if (err.code === 'auth/invalid-email') setErrors({ email: err.message });
        else if (err.code === 'auth/too-many-requests') setErrors({ form: err.message });
        else setErrors({ form: `Couldn't send a code. ${OFFLINE}` });
      }
    });
  };

  const resetPassword = () => {
    Keyboard.dismiss();
    const found = {};
    if (form.code.replace(/\D/g, '').length !== 6) found.code = 'The code in the email has 6 digits.';
    if (form.password.length < PASSWORD_MIN) found.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (form.password !== form.confirm) found.confirm = "The passwords don't match.";
    setErrors(found);
    if (Object.keys(found).length) return undefined;
    return run(async () => {
      try {
        // On success the sign-in listener takes the app to the home screen.
        await auth.confirmPasswordReset(email, form.code, form.password);
      } catch (err) {
        if (err.code === 'auth/invalid-code') setErrors({ code: "That code didn't work. It may be mistyped, expired, or replaced by a newer one." });
        else if (err.code === 'auth/weak-password') setErrors({ password: err.message });
        else if (err.code === 'auth/too-many-requests') setErrors({ form: err.message });
        else setErrors({ form: `Couldn't reset your password. ${OFFLINE}` });
      }
    });
  };

  return (
    <AuthPage title="Forgot Password">
      {step === 'email' ? (
        <>
          <Text style={styles.note}>Type your account's email. We'll send it a 6-digit code to reset your password.</Text>
          <Field
            label="Email"
            value={form.email}
            error={errors.email}
            onChangeText={type('email')}
            placeholder="yugi@moto.com"
            keyboardType="email-address"
            textContentType="username"
            autoComplete="email"
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
          <FormProblem>{errors.form}</FormProblem>
          <AppButton title="Send code" onPress={sendCode} loading={loading} style={styles.main} />
        </>
      ) : (
        <>
          <Text style={styles.note}>If {email} has an account, a code is on its way. It can take a minute, so check spam too. It works for 15 minutes.</Text>
          <Field
            label="6-digit code"
            value={form.code}
            error={errors.code}
            onChangeText={type('code')}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={7}
          />
          <Field secure label="New password" value={form.password} error={errors.password} hint={`At least ${PASSWORD_MIN} characters.`} onChangeText={type('password')} textContentType="newPassword" autoComplete="new-password" />
          <Field secure label="Confirm new password" value={form.confirm} error={errors.confirm} onChangeText={type('confirm')} textContentType="newPassword" autoComplete="new-password" returnKeyType="go" onSubmitEditing={resetPassword} />
          <FormProblem>{errors.form}</FormProblem>
          <AppButton title="Reset password" onPress={resetPassword} loading={loading} style={styles.main} />
          <AppButton title="Send a new code" variant="text" onPress={sendCode} disabled={loading} />
          <AppButton title="Use a different email" variant="text" onPress={() => { setErrors({}); setStep('email'); }} disabled={loading} />
        </>
      )}
      <AppButton title="Back to Log In" variant="text" onPress={() => navigation.navigate('Login')} />
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginBottom: 16 },
  main: { marginTop: 6 },
});
