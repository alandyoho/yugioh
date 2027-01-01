import { memo, useMemo } from 'react';
import { AccessibilityState, ActivityIndicator, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { Glow } from './Glow';
import { bracketPath, chamferPath, Corner } from './geometry';
import { haptic, HapticKind } from './haptics';
import { motion, palette, stroke, text, Tone, toneColor } from './tokens';
import { useSize } from './useSize';

const CUT = 10;
const ARM = 7;
const CORNERS: readonly Corner[] = ['topLeft', 'bottomRight'];
// The brackets sit this far outside the border, and close in on it while pressed.
const GAP = 4;

export type TerminalButtonProps = {
  title: string;
  // A small line above the title, such as "Next phase".
  caption?: string;
  onPress: () => void;
  tone?: Tone;
  // "solid" is the screen's one main action.
  variant?: 'outline' | 'solid';
  feedback?: HapticKind;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * A button with cut corners and brackets that lock on while it's pressed.
 *
 * The press runs on the UI thread and only changes transforms and opacity. The SVG is drawn once
 * per size. Inside a React Native <Modal>, wrap the content in GestureHandlerRootView.
 */
function TerminalButtonView({
  title,
  caption,
  onPress,
  tone = 'cyan',
  variant = 'outline',
  feedback = 'light',
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  style,
  testID,
}: TerminalButtonProps) {
  const [size, onLayout] = useSize();
  const pressed = useSharedValue(0);
  const reducedMotion = useReducedMotion();
  const idle = disabled || loading;
  const color = toneColor[tone];
  const solid = variant === 'solid';

  const tap = useTapGesture({
    enabled: !idle,
    maxDuration: 60_000, // a slow press still counts, as on a native button
    maxDistance: 24,
    onBegin: () => {
      'worklet';
      pressed.value = withSpring(1, motion.press);
      scheduleOnRN(haptic, feedback);
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(onPress);
    },
    onFinalize: () => {
      'worklet';
      pressed.value = withSpring(0, motion.release);
    },
  });

  const bodyStyle = useAnimatedStyle(() => ({
    transform: [{ scale: reducedMotion ? 1 : interpolate(pressed.value, [0, 1], [1, 0.97]) }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: interpolate(pressed.value, [0, 1], [0.35, 1]) }));
  const bracketStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pressed.value, [0, 1], [0.6, 1]),
    transform: [{ scale: reducedMotion ? 1 : interpolate(pressed.value, [0, 1], [1, 0.965]) }],
  }));

  const paths = useMemo(() => {
    if (!size) return null;
    const outer = { width: size.width + GAP * 2, height: size.height + GAP * 2 };
    return {
      outer,
      border: chamferPath(size.width, size.height, CUT, CORNERS, stroke.active / 2),
      brackets: bracketPath(outer.width, outer.height, ARM, CUT, CORNERS, stroke.hairline / 2),
    };
  }, [size]);

  const accessibilityState: AccessibilityState = { disabled: idle, busy: loading };

  return (
    <GestureDetector gesture={tap}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || title}
        accessibilityHint={accessibilityHint}
        accessibilityState={accessibilityState}
        onAccessibilityTap={idle ? undefined : onPress}
        onLayout={onLayout}
        style={[styles.button, idle && styles.idle, style, bodyStyle]}
        testID={testID}
      >
        {size && paths ? (
          <>
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={size.width} height={size.height}>
              <Path d={paths.border} fill={solid ? color : palette.panel} stroke={color} strokeWidth={stroke.active} />
            </Svg>
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, glowStyle]}>
              <Glow d={paths.border} color={color} width={size.width} height={size.height} fillOpacity={0.1} />
            </Animated.View>
            <Animated.View pointerEvents="none" style={[styles.brackets, paths.outer, bracketStyle]}>
              <Svg width={paths.outer.width} height={paths.outer.height}>
                <Path d={paths.brackets} fill="none" stroke={color} strokeWidth={stroke.hairline} />
              </Svg>
            </Animated.View>
          </>
        ) : null}
        <View pointerEvents="none" style={styles.content}>
          {loading ? <ActivityIndicator size="small" color={solid ? palette.baseDeep : color} /> : null}
          <View style={styles.words}>
            {caption ? <Text numberOfLines={1} style={[text.telemetry, { color: solid ? palette.baseDeep : color }]}>{caption}</Text> : null}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[text.button, { color: solid ? palette.baseDeep : palette.text }]}>
              {title}
            </Text>
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

export const TerminalButton = memo(TerminalButtonView);

const styles = StyleSheet.create({
  button: { minHeight: 48, justifyContent: 'center', margin: GAP },
  idle: { opacity: 0.4 },
  brackets: { position: 'absolute', left: -GAP, top: -GAP },
  words: { flexShrink: 1, alignItems: 'center', gap: 2 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18 },
});
