import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { nextRank, rankFor } from '../../server/shared/ranks';
import { haptic, palette, terminalText } from '../ui/terminal';
import useReduceMotion from '../utils/useReduceMotion';
import Avatar from './Avatar';
import { RANK_LOOKS } from './RankRing';

const PICTURE = 50;
const WAIT = 350; // the window has settled
const COUNT = 1700;
const HOLD = 420; // with a full bar, at each new rank

// The XP a duel just earned (`last` in server/shared/xp.js), for the result window: it counts up
// while the bar fills, each part of it lighting up in turn. At a new rank the bar fills to the end,
// the picture's ring changes in a burst, and the bar goes on from there. With Reduce Motion on,
// only the end of it.

// How far along the count is after `ms`, given the ranks it passes on the way: { xp, full: at a new
// rank's start, with the bar held full }.
export function countAt(ms, { before, after }, steps) {
  const total = after - before;
  let left = ms;
  for (const at of steps) {
    // Slows down toward the end, so each rank is reached when the eased count gets there.
    const reach = COUNT * (1 - Math.sqrt(1 - (at - before) / total));
    if (left < reach) break;
    if (left < reach + HOLD) return { xp: at, full: true, done: false };
    left -= HOLD;
  }
  const t = Math.min(1, left / COUNT);
  return { xp: Math.round(before + total * (1 - (1 - t) ** 2)), full: false, done: t >= 1 };
}

function Burst({ color }) {
  const go = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(go, { toValue: 1, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [go]);
  const ring = (to) => ({ opacity: go.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.9, 0] }), transform: [{ scale: go.interpolate({ inputRange: [0, 1], outputRange: [0.9, to] }) }] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.burst, { borderColor: color }, ring(2.1)]} />
      <Animated.View style={[styles.burst, { borderColor: '#FFFFFF' }, ring(1.6)]} />
    </View>
  );
}

export default function XpGain({ gain, imageURL, badges }) {
  const { before, after, total } = gain;
  const reduce = useReduceMotion();
  const [{ xp, full }, setCount] = useState({ xp: before, full: false });
  const pop = useRef(new Animated.Value(1)).current;
  const reached = useRef(rankFor(before));
  // A held full bar still belongs to the rank before; the ring is already the new one.
  const rank = rankFor(xp), from = full ? rankFor(xp - 1) : rank, next = full ? rank : nextRank(xp);
  const start = from ? from.at : 0;

  useEffect(() => {
    if (reduce === null || !total) return undefined;
    if (reduce) { setCount({ xp: after, full: false }); return undefined; }
    const steps = [];
    for (let r = nextRank(before); r && r.at <= after; r = nextRank(r.at)) steps.push(r.at);
    const begun = Date.now() + WAIT;
    let frame;
    const step = () => {
      const now = countAt(Math.max(0, Date.now() - begun), gain, steps);
      setCount((old) => (old.xp === now.xp && old.full === now.full ? old : now));
      if (!now.done) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [gain, before, after, total, reduce]);

  const id = rank && rank.id;
  const isNew = !!rank && rank !== rankFor(before);
  useEffect(() => {
    if (reached.current === rank) return;
    reached.current = rank;
    if (reduce) return;
    haptic('success');
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 4, tension: 90, useNativeDriver: true }).start();
  }, [rank, reduce, pop]);

  const parts = [['Duel', gain.duel], ['Streak', gain.streak], [badges === 1 ? 'Badge' : 'Badges', gain.badges]].filter(([, n]) => n);
  const gained = xp - before;
  let sum = 0;
  const last = rankFor(after), said = `${total.toLocaleString()} XP earned${parts.length > 1 ? `: ${parts.map(([label, n]) => `${label} ${n}`).join(', ')}` : ''}. ${last && last !== rankFor(before) ? `New rank: ${last.name}. ` : ''}You have ${after.toLocaleString()} XP`;
  return (
    <View accessible accessibilityLabel={said}>
      <View style={styles.row}>
        <View style={styles.picture}>
          {isNew && !reduce && <Burst key={id} color={RANK_LOOKS[id].text} />}
          <Animated.View style={{ transform: [{ scale: pop }] }}><Avatar imageURL={imageURL} rank={id} size={PICTURE} moving edge /></Animated.View>
        </View>
        <View style={{ flex: 1 }}>
          <View style={styles.line}>
            <Text style={styles.gained}>+{gained.toLocaleString()} XP</Text>
            <Text style={styles.all}>{xp.toLocaleString()}</Text>
          </View>
          <View style={styles.bar}>
            <View style={{ height: '100%', width: `${full || !next ? 100 : (100 * (xp - start)) / (next.at - start)}%`, backgroundColor: RANK_LOOKS[(next || rank).id].text }} />
          </View>
          <Text style={[styles.note, isNew && { color: RANK_LOOKS[id].text, fontWeight: '800' }]} numberOfLines={1}>
            {isNew ? `You reached ${rank.name}!` : next ? `${(next.at - xp).toLocaleString()} XP to ${next.name}` : 'The highest rank there is'}
          </Text>
          {!total && <Text style={styles.note}>Surrendered too early to count</Text>}
        </View>
      </View>
      {parts.length > 1 && (
        <Text style={styles.note}>
          {parts.map(([label, n], i) => {
            const lit = gained > sum;
            sum += n;
            return <Text key={label} style={lit && { color: palette.text }}>{i ? ' · ' : ''}{label} {n}</Text>;
          })}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingVertical: 6, paddingLeft: 10 },
  picture: { width: PICTURE, height: PICTURE },
  burst: { ...StyleSheet.absoluteFill, borderRadius: PICTURE, borderWidth: 2 },
  line: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  gained: { ...StyleSheet.flatten(terminalText.value), fontSize: 20, lineHeight: 24, color: palette.cyan },
  all: { ...StyleSheet.flatten(terminalText.value), fontSize: 13, lineHeight: 18, color: palette.label },
  bar: { height: 8, marginVertical: 5, backgroundColor: '#1C2947', overflow: 'hidden' },
  note: { fontSize: 14, lineHeight: 18, color: palette.label },
});
