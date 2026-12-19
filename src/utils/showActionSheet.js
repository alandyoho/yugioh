import { ActionSheetIOS, Alert, Platform } from 'react-native';

// ActionSheetIOS exists only on iOS. Elsewhere, show the same choices as an alert with buttons
// (Android stacks up to three; the cancel option, if any, is kept as the dismiss button).
export default function showActionSheet(config, callback) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(config, callback);
    return;
  }
  const { title = '', message, options = [], cancelButtonIndex } = config;
  Alert.alert(
    title,
    message,
    options.map((text, index) => ({
      text,
      style: index === cancelButtonIndex ? 'cancel' : 'default',
      onPress: () => callback(index),
    })),
    {
      cancelable: true,
      onDismiss: () => cancelButtonIndex !== undefined && callback(cancelButtonIndex),
    },
  );
}
