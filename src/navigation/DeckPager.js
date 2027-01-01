// The deck constructor's pages, side by side: swipe between them, or use the bar below.
// header() stays still above them.
// A page that needs sideways drags for itself turns swiping off with the option swipeEnabled: false.
import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { createNavigatorFactory, TabRouter, useNavigation, useNavigationBuilder } from '@react-navigation/native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { MazeBackdrop } from '../ui/terminal';
import { colors } from '../ui/theme';

const FLICK = 500; // points a second: faster than this turns the page however short the swipe
const SPRING = { damping: 32, stiffness: 320, mass: 0.9, overshootClamping: true };

function DeckPager({ initialRouteName, children, screenOptions, header, tabBar }) {
  const { state, navigation, descriptors, NavigationContent } = useNavigationBuilder(TabRouter, { initialRouteName, children, screenOptions, backBehavior: 'none' });
  const page = useNavigation(); // the deck constructor's own place among the app's screens
  const { width } = useWindowDimensions();
  const { index, routes } = state;
  const last = routes.length - 1;
  const at = useSharedValue(index); // the page in view; between two while swiping
  const start = useSharedValue(index);
  const swipes = descriptors[routes[index].key].options.swipeEnabled !== false;

  // The page you came for opens first; its neighbours a moment later, before you can swipe to them.
  const [all, setAll] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setAll(true), 350);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => { at.value = withSpring(index, SPRING); }, [index, at]);
  // From the other pages a swipe from the screen's edge goes to the page before, not out to the home screen.
  // Nor does dragging a card to the right while editing.
  useEffect(() => {
    page.setOptions({ gestureEnabled: index === 0 && swipes });
  }, [index, page, swipes]);

  const go = (to) => { if (to !== index) navigation.navigate(routes[to].name); };
  const pan = usePanGesture({
    enabled: swipes,
    maxPointers: 1,
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12], // that's scrolling
    onActivate: () => {
      'worklet';
      start.value = at.value;
    },
    onUpdate: (e) => {
      'worklet';
      const to = start.value - e.translationX / width;
      // Past the first or last page it gives a little.
      at.value = to < 0 ? to / 4 : to > last ? last + (to - last) / 4 : to;
    },
    onDeactivate: (e) => {
      'worklet';
      const way = e.velocityX < -FLICK ? 1 : e.velocityX > FLICK ? -1 : 0;
      const wanted = way ? index + way : Math.round(at.value);
      const to = Math.max(0, Math.min(last, Math.max(index - 1, Math.min(index + 1, wanted))));
      at.value = withSpring(to, SPRING);
      scheduleOnRN(go, to);
    },
  });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: -at.value * width }] }));

  return (
    <NavigationContent>
      <View style={styles.screen}>
        <MazeBackdrop />
        {header && header()}
        <GestureDetector gesture={pan}>
          <Animated.View style={[styles.row, { width: width * routes.length }, row]}>
            {routes.map((route, i) => (
              <View key={route.key} style={{ width }} accessibilityElementsHidden={i !== index} importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}>
                {(all || i === index) && descriptors[route.key].render()}
              </View>
            ))}
          </Animated.View>
        </GestureDetector>
        {tabBar({ state, navigation, descriptors })}
      </View>
    </NavigationContent>
  );
}

export const createDeckPager = createNavigatorFactory(DeckPager);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.backdrop, overflow: 'hidden' },
  row: { flex: 1, flexDirection: 'row' },
});
