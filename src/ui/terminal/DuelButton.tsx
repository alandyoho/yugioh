import Icon from '@expo/vector-icons/Feather';
import { ComponentProps, memo, useMemo } from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { chamferPath, Corner } from './geometry';
import { haptic } from './haptics';
import { palette, stroke, text } from './tokens';
import { useSize } from './useSize';
import { useNames } from '../../components/NameText';
import { duelText } from '../../utils/playerNames';

const CORNERS: readonly Corner[] = ['topLeft', 'bottomRight'];

// The same names as ui/AppButton's variants. "primary" is the window's one main action.
const VARIANTS = {
  primary: { fill: palette.cyan, line: palette.cyan, color: palette.baseDeep },
  secondary: { fill: 'rgba(0, 243, 255, 0.06)', line: palette.cyan, color: palette.text },
  text: { fill: 'none', line: 'none', color: palette.cyan },
  danger: { fill: 'rgba(255, 59, 48, 0.16)', line: palette.critical, color: palette.text },
} as const;

export type DuelButtonProps = {
  title: string;
  onPress: () => void;
  variant?: keyof typeof VARIANTS;
  size?: 'large' | 'small';
  icon?: ComponentProps<typeof Icon>['name'];
  subtitle?: string;
  // For answers written as sentences: normal letters, on as many lines as they need.
  sentence?: boolean;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/**
 * The button for windows over the board. It looks like TerminalButton, but uses React Native's own
 * touch handling, so it also works inside a <Modal> without a GestureHandlerRootView.
 */
function DuelButtonView({ title, onPress, variant = 'primary', size = 'large', icon, subtitle, sentence, disabled, loading, accessibilityLabel, style, testID }: DuelButtonProps) {
  useNames();
  const [box, onLayout] = useSize();
  const look = VARIANTS[variant];
  const idle = !!(disabled || loading);
  const small = size === 'small';
  const border = useMemo(() => box && chamferPath(box.width, box.height, small ? 7 : 10, CORNERS, stroke.active / 2), [box, small]);
  return (
    <TouchableOpacity
      onPress={onPress}
      onPressIn={() => haptic('light')}
      disabled={idle}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={duelText(accessibilityLabel ?? title)}
      accessibilityState={{ disabled: idle, busy: !!loading }}
      onLayout={onLayout}
      style={[styles.button, small && styles.small, idle && styles.idle, style]}
      testID={testID}
    >
      {box && border && variant !== 'text' ? (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width={box.width} height={box.height}>
          <Path d={border} fill={look.fill} stroke={look.line} strokeWidth={stroke.active} />
        </Svg>
      ) : null}
      {loading ? (
        <ActivityIndicator color={look.color} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={small ? 14 : 16} color={look.color} /> : null}
          <View style={styles.words}>
            <Text
              numberOfLines={sentence ? undefined : 1}
              adjustsFontSizeToFit={!sentence}
              minimumFontScale={0.75}
              style={[text.button, small && styles.smallText, sentence && styles.sentence, { color: look.color }]}
            >
              {duelText(title)}
            </Text>
            {subtitle ? <Text numberOfLines={1} style={[styles.subtitle, { color: look.color }]}>{duelText(subtitle)}</Text> : null}
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
}

export const DuelButton = memo(DuelButtonView);

const styles = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 16, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  small: { minHeight: 44, paddingHorizontal: 12 },
  idle: { opacity: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  words: { flexShrink: 1, alignItems: 'center' },
  smallText: { fontSize: 13, letterSpacing: 1 },
  sentence: { fontSize: 15, lineHeight: 20, letterSpacing: 0, textTransform: 'none', textAlign: 'center' },
  subtitle: { fontSize: 12, lineHeight: 15 },
});
