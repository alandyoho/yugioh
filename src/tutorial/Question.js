// A question with its answers, or steps to put in order: in a lesson, and when a lesson's question comes back.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@expo/vector-icons/Feather';
import { colors, type } from '../ui/theme';
import { haptic, palette } from '../ui/terminal';
import { CARD_ASPECT } from '../utils/cardSize';
import { windowSize } from '../utils/screenSize';
import { badgeOf } from './Board';
import { LessonCard } from './Pieces';

// The two monsters a question is about.
function Match({ his, facing, pos }) {
  const height = Math.min(118, windowSize().height * 0.135), size = { width: height * CARD_ASPECT, height };
  const one = (title, k, at) => (
    <View style={styles.matchSide}>
      <Text style={styles.matchTitle}>{title}</Text>
      <LessonCard k={k} {...size} turned={at === 'def'} badge={badgeOf({ k, pos: at }, true)} disabled />
    </View>
  );
  return <View style={styles.match}>{one('His friend’s', his, 'atk')}<Text style={styles.versus}>vs</Text>{one('Facing', facing, pos)}</View>;
}

const SHOWN = Math.min(150, windowSize().height * 0.17);

// A question, or steps to put in order. Calls onRight() once.
export default function Question({ step, onRight, onWrong }) {
  const [tried, setTried] = useState([]);
  const [right, setRight] = useState(false);
  const { ask, order } = step;
  const answer = (i) => {
    if (right || tried.includes(i)) return;
    if (order ? i === tried.length : i === ask.answer) {
      const all = [...tried, i];
      haptic('light');
      if (order) setTried(all);
      if (!order || all.length === order.items.length) { setRight(true); onRight(); }
    } else {
      haptic('warning');
      if (!order) setTried([...tried, i]);
      onWrong();
    }
  };
  const rows = order ? order.shown.map((i) => [i, order.items[i]]) : ask.options.map((text, i) => [i, text]);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.options}>
      {ask && ask.match ? <Match {...ask.match} /> : null}
      {ask && ask.shows ? <View style={styles.match}><LessonCard k={ask.shows} width={SHOWN * CARD_ASPECT} height={SHOWN} disabled /></View> : null}
      {rows.map(([i, text]) => {
        const good = order ? tried.includes(i) : right && i === ask.answer;
        const out = !order && tried.includes(i);
        return (
          <TouchableOpacity key={i} onPress={() => answer(i)} disabled={right || good || out} activeOpacity={0.7}
            style={[styles.option, good && styles.optionRight, out && styles.optionOut]}
            accessibilityRole="button" accessibilityLabel={text} accessibilityState={{ disabled: right || good || out, selected: good }}>
            <Text style={[styles.optionText, good && { color: colors.onAccent }]}>{text}</Text>
            {good ? (order ? <Text style={styles.place}>{i + 1}</Text> : <Icon name="check" size={20} color={colors.onAccent} />) : null}
            {out ? <Icon name="x" size={20} color={colors.danger} /> : null}
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  match: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22, marginBottom: 12 },
  matchSide: { alignItems: 'center', gap: 8, minWidth: 110 },
  matchTitle: { fontSize: 15, fontWeight: '700', color: palette.text },
  versus: { ...StyleSheet.flatten(type.section) },
  options: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.zoneLine, borderRadius: 6 },
  optionRight: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionOut: { borderColor: colors.danger, opacity: 0.7 },
  optionText: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.text },
  place: { fontSize: 19, fontWeight: '900', color: colors.onAccent },
});
