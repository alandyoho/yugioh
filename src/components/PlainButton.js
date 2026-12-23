// A plain button: the parts of react-native-elements' Button this app used, with the same
// default look, so swapping it in doesn't change how buttons appear.
//   title, onPress, onLongPress, disabled, loading (shows a spinner instead of the title)
//   buttonStyle, titleStyle, disabledStyle, disabledTitleStyle, loadingProps, containerStyle
import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colors } from '../ui/theme';

const PRIMARY = colors.accent;
const DISABLED = 'hsl(208, 8%, 90%)';
const DISABLED_TITLE = 'hsl(208, 8%, 63%)';

export default function PlainButton({
  title,
  onPress,
  onLongPress,
  disabled = false,
  loading = false,
  buttonStyle,
  titleStyle,
  disabledStyle,
  disabledTitleStyle,
  loadingProps,
  containerStyle,
  accessibilityLabel,
}) {
  return (
    <View style={[styles.container, containerStyle]}>
      <TouchableOpacity
        onPress={loading ? undefined : onPress}
        onLongPress={loading ? undefined : onLongPress}
        disabled={disabled}
        delayPressIn={0}
        activeOpacity={0.3}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      >
        <View style={[styles.button, { backgroundColor: PRIMARY }, buttonStyle, disabled && styles.disabled, disabled && disabledStyle]}>
          {loading
            ? <ActivityIndicator style={styles.loading} color="white" size="small" {...loadingProps} />
            : <Text style={[styles.title, titleStyle, disabled && styles.disabledTitle, disabled && disabledTitleStyle]}>{title}</Text>}
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { overflow: 'hidden', borderRadius: 3 },
  button: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 3,
    padding: 8,
  },
  title: {
    color: 'white',
    textAlign: 'center',
    paddingVertical: 1,
    ...Platform.select({ android: { fontSize: 16, fontFamily: 'sans-serif-medium' }, default: { fontSize: 18 } }),
  },
  disabled: { backgroundColor: DISABLED },
  disabledTitle: { color: DISABLED_TITLE },
  loading: { marginVertical: 2 },
});
