import { LinearGradient } from 'expo-linear-gradient';
import { memo, ReactNode, useEffect, useMemo, useRef } from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { Glow } from './Glow';
import { chamferPath, Corner } from './geometry';
import { Telemetry, TelemetryReadout } from './TelemetryReadout';
import { motion, palette, stroke, Tone, toneColor } from './tokens';
import { useSize } from './useSize';

const DEFAULT_CORNERS: readonly Corner[] = ['topLeft', 'bottomRight'];
const SWEEP_WIDTH = 96;

export type TerminalPanelProps = {
  children?: ReactNode;
  tone?: Tone;
  cut?: number;
  corners?: readonly Corner[];
  // Brightens the border: the panel the player should look at.
  active?: boolean;
  telemetry?: Partial<Record<Corner, Telemetry>>;
  // When this changes, a refresh line sweeps across the panel (pass the phase, for example).
  sweepKey?: string | number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * A see-through panel with a glowing border, cut corners and small readouts in its corners.
 *
 * The border and glow are drawn once per size. Animations only
 * change opacity and position, so nothing is redrawn while they run.
 */
function TerminalPanelView({
  children,
  tone = 'cyan',
  cut = 14,
  corners = DEFAULT_CORNERS,
  active = false,
  telemetry,
  sweepKey,
  style,
  contentStyle,
  testID,
}: TerminalPanelProps) {
  const [size, onLayout] = useSize();
  const color = toneColor[tone];
  const glow = useSharedValue(active ? 1 : 0);
  const sweep = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const lastSweep = useRef(sweepKey);
  const width = size?.width ?? 0;

  useEffect(() => {
    glow.value = withTiming(active ? 1 : 0, motion.settle);
  }, [active, glow]);

  useEffect(() => {
    if (lastSweep.current === sweepKey) return;
    lastSweep.current = sweepKey;
    if (reducedMotion) return;
    cancelAnimation(sweep);
    sweep.value = 0;
    // One frame's wait, so the new content is there before the line passes over it.
    sweep.value = withDelay(16, withTiming(1, motion.sweep));
  }, [sweepKey, sweep, reducedMotion]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: interpolate(glow.value, [0, 1], [0.35, 1]) }));
  const sweepStyle = useAnimatedStyle(() => ({
    opacity: interpolate(sweep.value, [0, 0.05, 0.8, 1], [0, 1, 1, 0]),
    transform: [{ translateX: interpolate(sweep.value, [0, 1], [-SWEEP_WIDTH, width]) }],
  }));

  const border = useMemo(() => size && chamferPath(size.width, size.height, cut, corners, stroke.hairline / 2), [size, cut, corners]);

  return (
    <View onLayout={onLayout} style={style} testID={testID}>
      {size && border ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height}>
            <Path d={border} fill={palette.panel} stroke={color} strokeOpacity={0.8} strokeWidth={stroke.hairline} />
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
            <Glow d={border} color={color} width={size.width} height={size.height} />
          </Animated.View>
          <View style={[styles.sweepArea, { left: cut, right: cut }]}>
            <Animated.View style={[styles.sweep, sweepStyle]}>
              <LinearGradient colors={[`${color}00`, `${color}1F`, `${color}80`]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
            </Animated.View>
          </View>
        </View>
      ) : null}

      <View style={[styles.content, telemetry && styles.contentWithTelemetry, contentStyle]}>{children}</View>

      {telemetry ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {(Object.keys(telemetry) as Corner[]).map((corner) => {
            const item = telemetry[corner];
            if (!item) return null;
            // Clear of the cut, where there is one.
            const side = corners.includes(corner) ? cut + 4 : 8;
            return (
              <View key={corner} style={[styles.corner, corner.startsWith('top') ? styles.top : styles.bottom, corner.endsWith('Left') ? { left: side } : { right: side }]}>
                <TelemetryReadout {...item} />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export const TerminalPanel = memo(TerminalPanelView);

const styles = StyleSheet.create({
  content: { padding: 12 },
  contentWithTelemetry: { paddingVertical: 22 },
  corner: { position: 'absolute' },
  top: { top: 6 },
  bottom: { bottom: 6 },
  sweepArea: { position: 'absolute', top: 1, bottom: 1, overflow: 'hidden' },
  sweep: { position: 'absolute', top: 0, bottom: 0, left: 0, width: SWEEP_WIDTH, opacity: 0 },
});
