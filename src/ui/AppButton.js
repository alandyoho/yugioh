// The app's one button. variant:
//   primary   filled plum, the main action of a screen or popup
//   secondary plum outline, the other actions
//   text      plum words only, for Cancel, Back and links
//   danger    filled red, for actions that delete or lose something
//   dangerText red words only
// size: "large" (48 high, the default) or "small" (36 high, for buttons in rows and toolbars).
// icon: a Feather icon name shown before the title.
import React from 'react';
import { TouchableOpacity, Text, View, ActivityIndicator, StyleSheet } from 'react-native';
import Icon from '@expo/vector-icons/Feather';
import { colors, radius } from './theme';

const VARIANTS = {
  primary: { box: { backgroundColor: colors.accent }, text: colors.white },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.accent }, text: colors.accent },
  text: { box: { backgroundColor: 'transparent' }, text: colors.accent },
  danger: { box: { backgroundColor: colors.danger }, text: colors.white },
  dangerText: { box: { backgroundColor: 'transparent' }, text: colors.danger },
};

export default function AppButton({ title, onPress, variant = 'primary', size = 'large', icon, disabled, loading, style, textStyle, subtitle, children, ...rest }) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  const small = size === 'small';
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading) }}
      {...rest}
      style={[styles.base, small ? styles.small : styles.large, v.box, (disabled || loading) && styles.disabled, style]}>
      {loading ? <ActivityIndicator color={v.text} /> : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={small ? 14 : 16} color={v.text} style={{ marginRight: 6 }} /> : null}
          <View style={{ alignItems: 'center', flexShrink: 1 }}>
            {title !== undefined ? <Text numberOfLines={1} style={[small ? styles.smallText : styles.largeText, { color: v.text }, textStyle]}>{title}</Text> : null}
            {subtitle ? <Text numberOfLines={1} style={[styles.subtitle, { color: v.text }]}>{subtitle}</Text> : null}
          </View>
          {children}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  large: { minHeight: 48 },
  small: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  largeText: { fontSize: 16, fontWeight: '800' },
  smallText: { fontSize: 14, fontWeight: '800' },
  subtitle: { fontSize: 11, fontWeight: '600', opacity: 0.85, marginTop: 1 },
  disabled: { opacity: 0.45 },
});
