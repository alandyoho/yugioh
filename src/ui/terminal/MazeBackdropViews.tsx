import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { mazeGrid, mazeLoops } from '../../utils/mazeGrid';
import { boardLayout, HAND_SPACE } from '../../utils/screenSize';
import useReduceMotion from '../../utils/useReduceMotion';
import { BoardFloor } from './BoardFloor';
import { PULSES, SPACING, SPEED, TRAIL } from './mazeLook';
import { palette, stroke } from './tokens';

const NATIVE = Platform.OS !== 'web';

type Loop = ReturnType<typeof mazeLoops>[number];

function Pulse({ loop }: { loop: Loop }) {
  const time = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    time.setValue(0);
    const run = Animated.loop(
      Animated.timing(time, { toValue: 1, duration: (loop.length / SPEED) * 1000, easing: Easing.linear, useNativeDriver: NATIVE, isInteraction: false }),
    );
    run.start();
    return () => run.stop();
  }, [loop, time]);
  const dots = useMemo(
    () =>
      Array.from({ length: TRAIL + 1 }, (_, i) => {
        const back = TRAIL - i; // 0 is the head, drawn last
        const at = Animated.modulo(Animated.add(time, 1 - (back * SPACING) / loop.length), 1);
        const along = (axis: 'x' | 'y') => at.interpolate({ inputRange: loop.at, outputRange: loop.points.map((p) => p[axis]) });
        return { back, transform: [{ translateX: along('x') }, { translateY: along('y') }] };
      }),
    [loop, time],
  );
  return (
    <>
      {dots.map(({ back, transform }) => (
        <Animated.View key={back} style={[styles.dot, { transform }]}>
          {back ? (
            <View style={[styles.tail, { opacity: 0.85 * (1 - back / (TRAIL + 1)), transform: [{ scale: 1 - (0.5 * back) / TRAIL }] }]} />
          ) : (
            <>
              <View style={[styles.halo, styles.wide]} />
              <View style={[styles.halo, styles.close]} />
              <View style={styles.head} />
            </>
          )}
        </Animated.View>
      ))}
    </>
  );
}

/** The grid (MazeBackdrop.tsx) on a phone without Skia: an SVG, and an animated view for each dot. */
function MazeBackdropView({ tiles = false }: { tiles?: boolean }) {
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const reduce = useReduceMotion();
  const { grid, loops, lines } = useMemo(() => {
    const { zone, opponentBottom } = boardLayout();
    const g = mazeGrid({ width, height, zone, opponentBottom, myBottom: height - HAND_SPACE });
    const d = [...g.xs.map((x) => `M${x} 0 V${height}`), ...g.ys.map((y) => `M0 ${y} H${width}`)].join(' ');
    return { grid: g, loops: mazeLoops(g, PULSES), lines: d };
  }, [width, height]);
  return (
    <>
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LinearGradient colors={[palette.grid, palette.gridDeep]} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Path d={lines} stroke={palette.cyan} strokeOpacity={0.07} strokeWidth={5} />
        <Path d={lines} stroke={palette.cyan} strokeOpacity={0.3} strokeWidth={stroke.hairline} />
        {grid.xs.flatMap((x) => grid.ys.map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.8} fill={palette.cyan} fillOpacity={0.55} />))}
      </Svg>
      {focused && reduce === false ? loops.map((loop, i) => <Pulse key={i} loop={loop} />) : null}
    </View>
    {tiles ? <BoardFloor /> : null}
    </>
  );
}

export const MazeBackdrop = memo(MazeBackdropView);

const centered = (size: number) => ({ position: 'absolute' as const, left: -size / 2, top: -size / 2, width: size, height: size, borderRadius: size / 2 });

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  dot: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  tail: { ...centered(5), backgroundColor: palette.cyan },
  halo: { backgroundColor: palette.cyan },
  wide: { ...centered(22), opacity: 0.16 },
  close: { ...centered(13), opacity: 0.4 },
  head: { ...centered(7), backgroundColor: '#FFFFFF' },
});
