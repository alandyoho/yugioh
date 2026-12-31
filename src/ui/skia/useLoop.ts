import { useIsFocused } from '@react-navigation/native';
import { useEffect } from 'react';
import { cancelAnimation, Easing, SharedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import useReduceMotion from '../../utils/useReduceMotion';

/**
 * Counts from 0 to 1 every `duration` ms, on the UI thread, while the screen is in front. Holds at
 * `still` with Reduce Motion on. Returns the count and whether it's moving.
 */
export function useLoop(duration: number, still = 0): [SharedValue<number>, boolean] {
  const time = useSharedValue(still);
  const focused = useIsFocused();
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
