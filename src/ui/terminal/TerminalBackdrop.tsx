import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { palette, stroke } from './tokens';

const STEP = 24;

/** The duel screen's background, with grid ticks down both edges (every fourth one longer). */
function TerminalBackdropView() {
  const { width, height } = useWindowDimensions();
  const ticks = useMemo(() => {
    const parts: string[] = [];
    for (let i = 0, y = 0.5; y < height; i += 1, y += STEP) {
      const long = i % 4 === 0 ? 7 : 3;
      parts.push(`M0 ${y} H${long}`, `M${width - long} ${y} H${width}`);
    }
    return parts.join(' ');
  }, [width, height]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LinearGradient colors={[palette.base, palette.baseDeep]} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Path d={ticks} stroke={palette.telemetry} strokeWidth={stroke.hairline} />
      </Svg>
    </View>
  );
}

export const TerminalBackdrop = memo(TerminalBackdropView);
