import { memo, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { motion, palette, text, Tone, toneColor } from './tokens';

export type Telemetry = {
  // Real information only: "TURN 08", "LINK 43MS". Made-up numbers cost the player's trust.
  value: string;
  tone?: Tone;
  // A status dot. "live" breathes; use it for one thing on the screen at a time.
  dot?: 'steady' | 'live';
};

// Small text in a panel's corner. It lights up when its value changes, then settles.
function TelemetryReadoutView({ value, tone = 'cyan', dot }: Telemetry) {
  const color = toneColor[tone];
  const flash = useSharedValue(0);
  const breath = useSharedValue(1);
  const reducedMotion = useReducedMotion();
  const shown = useRef(value);

  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    flash.value = 1;
    flash.value = withTiming(0, motion.settle);
  }, [value, flash]);

  useEffect(() => {
    if (dot !== 'live' || reducedMotion) {
      cancelAnimation(breath);
      breath.value = 1;
      return undefined;
    }
    breath.value = withRepeat(withTiming(0.35, motion.pulse), -1, true);
    return () => cancelAnimation(breath);
  }, [dot, reducedMotion, breath]);

  const textStyle = useAnimatedStyle(() => ({ color: interpolateColor(flash.value, [0, 1], [palette.label, color]) }));
  const dotStyle = useAnimatedStyle(() => ({ opacity: breath.value }));

  return (
    <View style={styles.row}>
      {dot ? <Animated.View style={[styles.dot, { backgroundColor: color }, dotStyle]} /> : null}
      <Animated.Text numberOfLines={1} style={[text.telemetry, textStyle]}>
        {value}
      </Animated.Text>
    </View>
  );
}

export const TelemetryReadout = memo(TelemetryReadoutView);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
