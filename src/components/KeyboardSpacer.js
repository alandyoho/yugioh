// Takes up the keyboard's height while it's open, so content above it can move up.
// Stands in for react-native-keyboard-spacer (unmaintained since 2017).
import React, { useEffect, useState } from 'react';
import { Keyboard, LayoutAnimation, Platform, View } from 'react-native';

export default function KeyboardSpacer({ topSpacing = 0, style }) {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    // iOS reports the keyboard just before it moves, so the spacer can move with it.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const animate = (event) => {
      if (Platform.OS === 'ios' && event && event.duration) {
        LayoutAnimation.configureNext({
          duration: event.duration,
          update: { type: LayoutAnimation.Types.keyboard || 'keyboard' },
        });
      }
    };
    const show = Keyboard.addListener(showEvent, (event) => {
      animate(event);
      setHeight((event.endCoordinates && event.endCoordinates.height) || 0);
    });
    const hide = Keyboard.addListener(hideEvent, (event) => {
      animate(event);
      setHeight(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return <View style={[{ height: height ? height + topSpacing : 0, left: 0, right: 0, bottom: 0 }, style]} />;
}
