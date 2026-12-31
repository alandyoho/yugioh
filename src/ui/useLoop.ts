import { NavigationContext } from '@react-navigation/native';
import { useContext, useEffect, useState } from 'react';
import { cancelAnimation, Easing, SharedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import useReduceMotion from '../utils/useReduceMotion';

/**
 * Whether this screen is in front. Popups are drawn above every screen, outside the navigation
 * (components/Portal.js), where useIsFocused throws: they're always in front.
 */
function useInFront(): boolean {
  const navigation = useContext(NavigationContext);
  const [front, setFront] = useState(() => !navigation || navigation.isFocused());
  useEffect(() => {
    if (!navigation) return undefined;
    setFront(navigation.isFocused());
    const stops = [navigation.addListener('focus', () => setFront(true)), navigation.addListener('blur', () => setFront(false))];
    return () => stops.forEach((stop) => stop());
  }, [navigation]);
  return front;
}

/**
 * Counts from 0 to 1 every `duration` ms, on the UI thread, while the screen is in front. Holds at
 * `still` with Reduce Motion on. Returns the count and whether it's moving.
 */
export function useLoop(duration: number, still = 0): [SharedValue<number>, boolean] {
  const time = useSharedValue(still);
  const focused = useInFront();
  const reduce = useReduceMotion();
  const moving = focused && reduce === false;
  useEffect(() => {
    if (!moving) {
      if (reduce) time.value = still;
      return undefined;
    }
    time.value = 0;
    time.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(time);
  }, [moving, reduce, duration, still, time]);
  return [time, moving];
}
