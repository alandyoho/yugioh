import { memo, ReactNode, useMemo } from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Glow } from './Glow';
import { chamferPath, Corner } from './geometry';
import { palette, stroke, Tone, toneColor } from './tokens';
import { useSize } from './useSize';

const CORNERS: readonly Corner[] = ['topLeft', 'bottomRight'];

export type DuelWindowProps = ViewProps & { children?: ReactNode; tone?: Tone; cut?: number; corners?: readonly Corner[] };

/**
 * The frame of a window that opens over the board or a screen. Use it in place of a View: it only draws a
 * solid panel with cut corners behind its children, so their layout doesn't change. Unlike
 * TerminalPanel the board doesn't show through, because these windows are read.
 */
function DuelWindowView({ children, tone = 'cyan', cut = 14, corners = CORNERS, onLayout: _ignored, ...rest }: DuelWindowProps) {
  const [size, onLayout] = useSize();
  const border = useMemo(() => size && chamferPath(size.width, size.height, cut, corners, stroke.hairline / 2), [size, cut, corners]);
  const color = toneColor[tone];
  return (
    <View {...rest} onLayout={onLayout}>
      {size && border ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Svg style={StyleSheet.absoluteFill} width={size.width} height={size.height}>
            <Path d={border} fill={palette.base} stroke={color} strokeOpacity={0.8} strokeWidth={stroke.hairline} />
          </Svg>
          <View style={[StyleSheet.absoluteFill, styles.glow]}>
            <Glow d={border} color={color} width={size.width} height={size.height} />
          </View>
        </View>
      ) : null}
      {children}
    </View>
  );
}

export const DuelWindow = memo(DuelWindowView);

const styles = StyleSheet.create({ glow: { opacity: 0.35 } });
