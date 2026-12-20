// React Native 0.81+ removed StyleSheet.absoluteFillObject and kept only absoluteFill.
// Several libraries this app uses still read absoluteFillObject when they load
// (react-native-popup-dialog, react-native-elements, react-native-image-progress).
// Without it, their "cover the whole screen" styles silently lose position: 'absolute',
// so on phones every popup was laid out under the screen and squeezed it, instead of
// floating on top. react-native-web still has the constant, so the web build was fine.
// This file must be imported before anything else.
import { StyleSheet } from 'react-native';

if (!StyleSheet.absoluteFillObject) {
  StyleSheet.absoluteFillObject = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };
}
