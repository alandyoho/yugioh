// The pieces of the sign-in screens (Log In, Create Account, Forgot Password): a page with the
// title in one panel, and boxed fields that show their own problem underneath.
import React, { forwardRef, useEffect, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from '@expo/vector-icons/Feather';
import { CardDrift, TerminalPanel } from '../ui/terminal';
import { colors, radius, type } from '../ui/theme';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 6; // the server's rule (server/src/auth.js)

export function Logo({ style }) {
  return <Image source={require('../../assets/yugiohLogo.png')} resizeMode="contain" accessibilityLabel="Yu-Gi-Oh!" style={[styles.logo, style]} />;
}

// footer: what goes under the panel, such as a link to the other screen.
export function AuthPage({ title, logo = true, footer, children }) {
  return (
    <View style={styles.page}>
      <CardDrift shade="form" />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets showsVerticalScrollIndicator={false}>
        {logo ? <Logo /> : null}
        <TerminalPanel contentStyle={styles.panel}>
          <Text accessibilityRole="header" style={[type.heading, styles.title]}>{title}</Text>
          {children}
        </TerminalPanel>
        {footer}
      </ScrollView>
    </View>
  );
}

// "New here? Create account": words, then a link.
export function AuthLink({ words, link, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" accessibilityLabel={`${words} ${link}`} style={styles.link}>
      <Text style={styles.linkWords}>{words} <Text style={styles.linkTo}>{link}</Text></Text>
    </TouchableOpacity>
  );
}

// A problem with no field of its own, such as no connection.
export function FormProblem({ children }) {
  return children ? <Text accessibilityLiveRegion="polite" style={[styles.under, styles.problem, styles.formProblem]}>{children}</Text> : null;
}

// error: a sentence, shown in place of the hint. right: something small at the end of the box.
export const Field = forwardRef(function Field({ label, error, hint, secure, right, style, value, onFocus, onBlur, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  // iOS leaves a password it fills in itself black, which can't be read on the dark box, and keeps
  // it black whatever colour the field is given. A new field with the same text gets ours, so make
  // one once a password is in and nobody is typing in it.
  const [redrawn, setRedrawn] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios' || !secure || !value || focused) return undefined;
    const timer = setTimeout(() => setRedrawn((n) => n + 1), 50);
    return () => clearTimeout(timer);
  }, [secure, value, focused]);
  const under = error || hint;
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, focused && styles.boxFocused, error && styles.boxProblem]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={under || undefined}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardAppearance="dark"
          placeholderTextColor={colors.textFaint}
          selectionColor={colors.accent}
          secureTextEntry={!!secure && !shown}
          onFocus={(e) => { setFocused(true); if (onFocus) onFocus(e); }}
          onBlur={(e) => { setFocused(false); if (onBlur) onBlur(e); }}
          key={redrawn}
          value={value}
          style={[styles.input, style]}
          {...props}
        />
        {secure ? (
          <TouchableOpacity onPress={() => setShown(!shown)} accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} style={styles.eye}>
            <Icon name={shown ? 'eye-off' : 'eye'} size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {under ? <Text accessibilityLiveRegion="polite" style={[styles.under, error && styles.problem]}>{under}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.backdrop },
  scroll: { flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 48 },
  logo: { width: 200, height: 70, alignSelf: 'center', marginBottom: 20 },
  panel: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 14 },
  title: { marginBottom: 14 },
  field: { marginBottom: 14 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textMuted, marginBottom: 6 },
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, backgroundColor: colors.surfaceAlt },
  boxFocused: { borderColor: colors.accent },
  boxProblem: { borderColor: colors.danger },
  input: { flex: 1, minHeight: 46, paddingHorizontal: 12, fontSize: 16, color: colors.text },
  eye: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
  right: { paddingRight: 14 },
  under: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 6 },
  problem: { color: '#FF8A82' }, // the red, lighter so small words stay readable
  formProblem: { marginTop: 0, marginBottom: 12 },
  link: { minHeight: 44, marginTop: 12, alignItems: 'center', justifyContent: 'center' },
  linkWords: { fontSize: 15, color: colors.textMuted },
  linkTo: { fontWeight: '700', color: colors.accent },
});
