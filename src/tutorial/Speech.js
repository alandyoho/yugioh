import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { palette, terminalText } from '../ui/terminal';
import { windowSize } from '../utils/screenSize';

export const PORTRAITS = {
  vex: { smug: require('../../assets/tutorial/vex-smug.png'), shock: require('../../assets/tutorial/vex-shock.png'), respect: require('../../assets/tutorial/vex-respect.png') },
  juno: { calm: require('../../assets/tutorial/juno-calm.png'), hint: require('../../assets/tutorial/juno-hint.png'), joy: require('../../assets/tutorial/juno-joy.png') },
  han: { calm: require('../../assets/tutorial/han-calm.png'), hint: require('../../assets/tutorial/han-hint.png'), joy: require('../../assets/tutorial/han-joy.png'), stern: require('../../assets/tutorial/han-stern.png') },
};
export const NAMES = { vex: 'Vex', juno: 'Juno', han: 'Han' };
const COLORS = { vex: { frame: '#F26A1B', name: '#A83F06' }, juno: { frame: '#18B2BE', name: '#00677A' }, han: { frame: '#FAC81C', name: '#7A5600' } };
const LETTER = 18; // ms

/**
 * Who's talking, and what they say, typed out. The first tap finishes the line; the next one calls
 * onNext, when there is one. ref.press() does the same as a tap, for TapAnywhere. large: a big
 * portrait above the words, for a screen that's only talk.
 */
export default function Speech({ line, onNext, reduce, compact, large, ref }) {
  const [count, setCount] = useState(0);
  const pop = useRef(new Animated.Value(1)).current;
  const { who, mood, say } = line;
  const typing = count < say.length;

  useEffect(() => {
    if (reduce !== false) { setCount(say.length); return undefined; }
    setCount(0);
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, speed: 22, bounciness: 8, useNativeDriver: true }).start();
    const timer = setInterval(() => setCount((n) => {
      if (n + 1 >= say.length) clearInterval(timer);
      return n + 1;
    }), LETTER);
    return () => clearInterval(timer);
  }, [line, reduce, pop, say]);

  const press = () => { if (typing) setCount(say.length); else if (onNext) onNext(); };
  useImperativeHandle(ref, () => ({ press }));

  const size = large ? 192 : compact ? 96 : 116;
  const vex = who === 'vex';
  // A short phone has less room between the two sides of the board.
  const words = [styles.words, windowSize().height < 740 && { fontSize: 15, lineHeight: 19 }];
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      disabled={!typing && !onNext}
      onPress={press}
      style={[styles.row, vex && styles.right, large && styles.column]}
      accessibilityRole={onNext ? 'button' : 'text'}
      accessibilityLabel={`${NAMES[who]}: ${say}`}
      accessibilityHint={onNext ? 'Continues' : undefined}
      accessibilityLiveRegion="polite"
    >
      <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }] }}>
        <Image source={PORTRAITS[who][mood]} style={[styles.portrait, { width: size, height: size, borderColor: COLORS[who].frame }]} />
      </Animated.View>
      <View style={large ? styles.tailUp : [styles.tail, vex ? styles.tailRight : styles.tailLeft]} />
      <View style={[styles.bubble, large && styles.bubbleBelow]}>
        <Text style={[styles.name, { color: COLORS[who].name }]}>{NAMES[who]}</Text>
        {/* The whole line is always laid out, so the bubble doesn't grow while it's typed. */}
        <Text style={words}>{say.slice(0, count)}<Text style={styles.unsaid}>{say.slice(count)}</Text></Text>
        {onNext ? <Text style={[styles.next, typing && styles.unsaid]}>Tap to continue</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

/**
 * Covers the screen, under the header (which has a higher zIndex), while a line waits for a tap, so a tap anywhere moves it on.
 * Screen readers skip it: they have the line itself.
 */
export function TapAnywhere({ speech }) {
  return <Pressable onPress={() => speech.current?.press()} style={styles.anywhere} accessible={false} importantForAccessibility="no" />;
}

const styles = StyleSheet.create({
  anywhere: { position: 'absolute', top: 0, left: 0, right: 0, bottom: -40, zIndex: 20 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
  right: { flexDirection: 'row-reverse' },
  portrait: { borderWidth: 2, borderRadius: 8 },
  tail: { width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  tailLeft: { marginLeft: 6, borderRightWidth: 11, borderRightColor: '#FFFFFF' },
  tailRight: { marginRight: 6, borderLeftWidth: 11, borderLeftColor: '#FFFFFF' },
  column: { flexDirection: 'column', paddingHorizontal: 0 },
  tailUp: { marginTop: 6, width: 0, height: 0, borderLeftWidth: 11, borderRightWidth: 11, borderBottomWidth: 12, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#FFFFFF' },
  bubble: { flex: 1, minHeight: 92, backgroundColor: '#FFFFFF', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9 },
  bubbleBelow: { flex: 0, alignSelf: 'stretch', minHeight: 104 },
  name: { fontFamily: terminalText.phase.fontFamily, fontSize: 14, fontWeight: '800' },
  words: { flexGrow: 1, fontSize: 16, lineHeight: 21, fontWeight: '600', color: palette.base },
  unsaid: { color: 'transparent' },
  next: { alignSelf: 'flex-end', marginTop: 2, fontSize: 13, fontWeight: '700', color: '#44536F' },
});
