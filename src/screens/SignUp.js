import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@expo/vector-icons/Feather';
import * as ImagePicker from 'expo-image-picker';
import { randomUUID } from 'expo-crypto';
import Alert from '../components/duelAlert';
import AppButton from '../ui/AppButton';
import { colors, radius } from '../ui/theme';
import { AuthLink, AuthPage, EMAIL_RE, Field, FormProblem, PASSWORD_MIN } from '../components/AuthForm';
import { usernameProblem } from '../utils/usernameRules';
import { auth, firestore, storage } from '../../backend/client';
import { updateUserInfo } from '../../backend/methods';
import defaultAvatarImage from '../../assets/default-image.jpg';

const CHECK_AFTER_MS = 450; // once the typing pauses

// Whether someone already goes by this name. Your own half-made profile doesn't count.
async function taken(name, email) {
  const doc = await firestore.collection('users').doc(name).get();
  if (!doc.exists) return false;
  const profile = doc.data();
  return !(auth.currentUser && profile && profile.email && profile.email.toLowerCase() === email.toLowerCase());
}

async function uploadPicture(uri) {
  const blob = await (await fetch(uri)).blob();
  const { ref } = await storage.ref().child(randomUUID()).put(blob);
  if (typeof blob.close === 'function') blob.close();
  return ref.getDownloadURL();
}

// Creating an account, in two steps: the invite code, email and password, then the username and
// picture. The account is made at the end. If the profile can't be saved after that, trying again
// goes on with the same account, also after closing the app.
export default function SignUp({ navigation }) {
  const [made, setMade] = useState(() => !!auth.currentUser && !auth.currentUser.displayName);
  const [step, setStep] = useState(made ? 2 : 1);
  const [form, setForm] = useState({ inviteCode: '', email: '', password: '', username: '' });
  const [errors, setErrors] = useState({});
  const [picture, setPicture] = useState(null);
  const [name, setName] = useState(null); // the username check: null, 'checking' or 'free'
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const emailField = useRef(null);
  const passwordField = useRef(null);

  const email = made ? auth.currentUser.email : form.email.trim();
  const username = form.username.trim();

  const type = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: null, form: null }));
  };

  useEffect(() => {
    setName(null);
    if (step !== 2 || !username || usernameProblem(username)) return undefined;
    let live = true;
    const timer = setTimeout(async () => {
      setName('checking');
      try {
        const used = await taken(username, email);
        if (!live) return;
        setName(used ? null : 'free');
        if (used) setErrors((e) => ({ ...e, username: 'That username is taken.' }));
      } catch {
        if (live) setName(null); // no connection: it's checked again at the end
      }
    }, CHECK_AFTER_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [username, step]);

  const next = () => {
    const found = {};
    if (!form.inviteCode.trim()) found.inviteCode = 'Enter the code you were sent.';
    if (!EMAIL_RE.test(email)) found.email = 'Enter your email address.';
    if (form.password.length < PASSWORD_MIN) found.password = `Use at least ${PASSWORD_MIN} characters.`;
    setErrors(found);
    if (Object.keys(found).length) return;
    Keyboard.dismiss();
    setStep(2);
  };

  const pickPicture = async () => {
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.8 });
      if (!picked.canceled) setPicture(picked.assets[0].uri);
    } catch {
      Alert.alert("Couldn't open your photos", 'You can add a picture later, from your profile.');
    }
  };

  // Back to the field the server refused.
  const refused = (err) => {
    const first = (field, words) => { setErrors({ [field]: words }); setStep(1); };
    if (err.code === 'auth/invalid-invite') return first('inviteCode', "That code isn't valid, or it has been used already.");
    if (err.code === 'auth/email-already-in-use') return first('email', 'That email already has an account. Log in instead.');
    if (err.code === 'auth/invalid-email') return first('email', "That email address isn't valid.");
    if (err.code === 'auth/weak-password') return first('password', `Use at least ${PASSWORD_MIN} characters.`);
    if (err.code === 'auth/too-many-requests') return setErrors({ form: err.message || 'Too many tries. Wait a moment, then try again.' });
    if (err.code === 'permission-denied') return setErrors({ username: 'That username is taken.' });
    console.log(err);
    return setErrors({ form: "Couldn't finish creating your account. Check your connection and try again." });
  };

  const createAccount = async () => {
    if (busy.current) return;
    Keyboard.dismiss();
    const problem = usernameProblem(username);
    if (problem) return setErrors({ username: problem });
    busy.current = true;
    setLoading(true);
    setErrors({});
    try {
      if (await taken(username, email)) return setErrors({ username: 'That username is taken.' });
      if (!made) {
        await auth.createUserWithEmailAndPassword(email, form.password, form.inviteCode);
        setMade(true);
      }
      // The server only takes pictures from players who are signed in, so not before this.
      let imageURL = null;
      if (picture) {
        try { imageURL = await uploadPicture(picture); } catch (err) {
          Alert.alert("Your picture couldn't be saved", 'Your account is ready. You can add a picture from your profile.');
        }
      }
      await updateUserInfo({ email, username, imageURL });
      if (!auth.currentUser || auth.currentUser.displayName !== username) throw new Error('The username was not saved');
      auth.profileReady(); // on to the home screen
    } catch (err) {
      refused(err);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthPage
      title="Create Account"
      logo={false}
      footer={made ? null : <AuthLink words="Have an account?" link="Log in" onPress={() => navigation.navigate('Login')} />}
    >
      <View accessible accessibilityLabel={`Step ${step} of 2`} style={styles.steps}>
        <View style={[styles.step, styles.stepOn]} />
        <View style={[styles.step, step === 2 && styles.stepOn]} />
      </View>
      <Text style={styles.stepWords}>{step === 1 ? 'Step 1 of 2: your account' : 'Step 2 of 2: your duelist'}</Text>

      {step === 1 ? (
        <>
          <Field
            label="Invite code"
            value={form.inviteCode}
            error={errors.inviteCode}
            hint="From the person who invited you."
            onChangeText={type('inviteCode')}
            placeholder="ABCD-EFGH-JKLM"
            autoCapitalize="characters"
            autoComplete="off"
            textContentType="none"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => emailField.current && emailField.current.focus()}
          />
          <Field
            ref={emailField}
            label="Email"
            value={form.email}
            error={errors.email}
            onChangeText={type('email')}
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
            value={form.password}
            error={errors.password}
            hint={`At least ${PASSWORD_MIN} characters.`}
            onChangeText={type('password')}
            textContentType="newPassword"
            autoComplete="new-password"
            returnKeyType="next"
            onSubmitEditing={next}
          />
          <FormProblem>{errors.form}</FormProblem>
          <AppButton title="Next" onPress={next} style={{ marginTop: 6, marginBottom: 4 }} />
        </>
      ) : (
        <>
          <TouchableOpacity onPress={pickPicture} disabled={loading} accessibilityRole="button" accessibilityLabel={picture ? 'Change picture' : 'Add a picture, optional'} style={styles.duelist}>
            <Image source={picture ? { uri: picture } : defaultAvatarImage} style={styles.picture} />
            <View style={styles.duelistWords}>
              <Text numberOfLines={1} style={[styles.duelistName, !username && { color: colors.textFaint }]}>{username || 'Your name'}</Text>
              <Text style={styles.pictureLink}>{picture ? 'Change picture' : 'Add a picture (optional)'}</Text>
            </View>
          </TouchableOpacity>
          <Field
            label="Username"
            value={form.username}
            error={errors.username || (username && name === null ? usernameProblem(username, { typing: true }) : null)}
            hint={name === 'free' ? 'Available. Other duelists see this name.' : 'Other duelists see this name.'}
            right={name === 'checking' ? <ActivityIndicator size="small" color={colors.textMuted} /> : name === 'free' ? <Icon name="check" size={18} color={colors.accent} /> : null}
            onChangeText={type('username')}
            placeholder="yugimoto"
            autoComplete="off"
            textContentType="none"
            returnKeyType="go"
            onSubmitEditing={createAccount}
          />
          <FormProblem>{errors.form}</FormProblem>
          <AppButton title="Start Dueling" onPress={createAccount} loading={loading} style={{ marginTop: 6 }} />
          {made ? null : <AppButton title="Back" variant="text" disabled={loading} onPress={() => setStep(1)} style={{ marginTop: 4 }} />}
        </>
      )}
    </AuthPage>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, height: 3, backgroundColor: colors.border },
  stepOn: { backgroundColor: colors.accent },
  stepWords: { fontSize: 13, color: colors.textMuted, marginTop: 8, marginBottom: 16 },
  duelist: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, marginBottom: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, backgroundColor: colors.surfaceAlt },
  picture: { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: colors.accent },
  duelistWords: { flex: 1 },
  duelistName: { fontSize: 18, fontWeight: '700', color: colors.text },
  pictureLink: { fontSize: 14, color: colors.accent, marginTop: 3 },
});
