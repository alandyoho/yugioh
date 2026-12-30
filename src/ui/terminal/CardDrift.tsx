import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';
import { driftCards, LOOP_MS } from '../../utils/driftCards';
import { palette } from './tokens';

const SHARP = require('../../../assets/driftCard.png');
const SMALL = require('../../../assets/driftCardSmall.png');
const BLURRED = require('../../../assets/driftCardBlur.png');
const NATIVE = Platform.OS !== 'web';
// The pictures have a clear margin, so a turned card keeps smooth edges.
const MARGIN = { sharp: 1.08, blurred: 1.4 };
const STILL_AT = 0.3;

const dark = (opacity: number) => `rgba(4,8,20,${opacity})`;
const SHADES = {
  middle: { colors: [dark(0), dark(0.55), dark(0.55), dark(0)], at: [0.3, 0.42, 0.58, 0.72] },
  ends: { colors: [dark(0.72), dark(0.72), dark(0.1), dark(0.1), dark(0.66), dark(0.66)], at: [0, 0.15, 0.26, 0.66, 0.76, 1] },
  // Solid at the top, where it meets the sign-in pages' plain top bar.
  form: { colors: [palette.baseDeep, dark(0.68), dark(0.68)], at: [0, 0.14, 1] },
} as const;

type Card = ReturnType<typeof driftCards>[number];

const deg = (n: number) => `${n}deg`;

function DriftingCard({ card, time }: { card: Card; time: Animated.Value }) {
  // The climb is on a flat outer view: iOS would otherwise treat all the cards as one 3D scene and
  // slice them where they cross.
  const { climb, tumble } = useMemo(() => {
    const { turnX, turnY, turnZ } = card;
    const at = Animated.modulo(Animated.add(Animated.multiply(time, card.climbs), card.phase), 1);
    const quarters = [0, 0.25, 0.5, 0.75, 1];
    const sway = (start: number, turns: number, by: number) =>
      time.interpolate({
        inputRange: quarters,
        outputRange: [0, 1, 0, -1, 0].map((s, i) => deg(start + 360 * turns * quarters[i] + s * by)),
      });
    return {
      climb: { transform: [{ translateY: at.interpolate({ inputRange: [0, 1], outputRange: [card.from, card.to] }) }] },
      tumble: { transform: [
        { perspective: 500 },
        { rotateX: sway(turnX.start, turnX.turns, turnX.sway) },
        { rotateY: time.interpolate({ inputRange: [0, 1], outputRange: [deg(turnY.start), deg(turnY.start + 360 * turnY.turns)] }) },
        { rotateZ: sway(turnZ.start, 0, turnZ.sway) },
      ] },
    };
  }, [card, time]);
  const margin = card.blurred ? MARGIN.blurred : MARGIN.sharp;
  const width = card.width * margin;
  const height = card.height + card.width * (margin - 1);
  return (
    <Animated.View style={[styles.card, { left: card.left, width, height, opacity: card.opacity }, climb]}>
      <Animated.Image source={card.blurred ? BLURRED : card.width < 62 ? SMALL : SHARP} fadeDuration={0} style={[{ width, height }, tumble]} />
    </Animated.View>
  );
}

function useReduceMotion() {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setReduce(on), () => live && setReduce(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * Glass cards tumbling slowly upward, behind the home and sign-in screens. It only runs while its
 * screen is in front, and holds still for anyone with Reduce Motion on. `shade` says where the page's
 * text is, so the cards are darkened there: the middle, both ends, or everywhere behind a form.
 */
function CardDriftView({ shade = 'middle' }: { shade?: keyof typeof SHADES }) {
  const { width, height } = useWindowDimensions();
  const focused = useIsFocused();
  const reduce = useReduceMotion();
  const time = useRef(new Animated.Value(STILL_AT)).current;
  const cards = useMemo(() => driftCards({ width, height }), [width, height]);

  useEffect(() => {
    if (!focused || reduce !== false) {
      if (reduce) time.setValue(STILL_AT);
      return undefined;
    }
    // Starts and ends at the same point of the loop; every movement in it repeats once per 1.
    time.setValue(0);
    const loop = Animated.loop(
      Animated.timing(time, { toValue: 1, duration: LOOP_MS, easing: Easing.linear, useNativeDriver: NATIVE, isInteraction: false }),
    );
    loop.start();
    return () => loop.stop();
  }, [focused, reduce, time]);

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LinearGradient colors={[palette.base, palette.baseDeep]} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width={width} height={height}>
        <Defs>
          <RadialGradient id="driftGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={palette.electric} stopOpacity={0.34} />
            <Stop offset="0.4" stopColor={palette.electric} stopOpacity={0.12} />
            <Stop offset="1" stopColor={palette.electric} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height * 0.16} rx={width * 0.95} ry={width * 0.95} fill="url(#driftGlow)" />
        <Ellipse cx={width * 0.25} cy={height * 0.8} rx={width * 0.7} ry={width * 0.7} fill="url(#driftGlow)" opacity={0.6} />
      </Svg>
      {cards.map((card) => <DriftingCard key={card.key} card={card} time={time} />)}
      <LinearGradient colors={SHADES[shade].colors} locations={SHADES[shade].at} style={StyleSheet.absoluteFill} />
    </View>
  );
}

export const CardDrift = memo(CardDriftView);

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  card: { position: 'absolute', top: 0 },
});
