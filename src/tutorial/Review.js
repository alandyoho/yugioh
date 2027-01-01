// At the top of the Tutorial: a question about a lesson finished some days ago (reviews.js), and the window
// it opens in. The first answer counts: a wrong one brings the question back the next day.
import React, { useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather';
import { answerReview } from '../../backend/client';
import AppButton from '../ui/AppButton';
import { colors, type } from '../ui/theme';
import { haptic, palette } from '../ui/terminal';
import useReduceMotion from '../utils/useReduceMotion';
import Question from './Question';
import { reviewOf } from './reviews';
import Speech, { NAMES, PORTRAITS } from './Speech';

/** review: { lesson, n, more } from the server. */
export function ReviewCard({ review, onPress }) {
  const asked = reviewOf(review.lesson, review.n);
  if (!asked) return null;
  const { title, coach = 'juno' } = asked.lesson;
  return (
    <TouchableOpacity onPress={() => { haptic('light'); onPress(); }} style={styles.card} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${NAMES[coach]} has a question about ${title}`}>
      <Image source={PORTRAITS[coach].hint} style={styles.face} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>Remember this one?</Text>
        <Text style={styles.about} numberOfLines={1}>{title}{review.more ? ` · ${review.more} more after it` : ''}</Text>
      </View>
      <Icon name="chevron-right" size={24} color={palette.cyan} />
    </TouchableOpacity>
  );
}

/** Covers the page. onNext(review or null): answered, and the one after it. onClose: left without an answer. */
export function ReviewWindow({ review, username, onNext, onClose }) {
  const reduce = useReduceMotion();
  const { lesson, step } = useMemo(() => reviewOf(review.lesson, review.n), [review]);
  const [line, setLine] = useState(step);
  const [next, setNext] = useState(null); // answered right: the promise of the one after it
  const missed = useRef(false);
  const right = () => {
    setLine({ who: step.who, mood: step.who === 'vex' ? 'shock' : 'joy', say: step.ask.why });
    // Without a connection it isn't counted, and is asked again.
    setNext(answerReview(username, review.lesson, !missed.current).then((answer) => answer.review, () => null));
  };
  const close = async () => (next ? onNext((await next) || null) : onClose());
  return (
    <View style={styles.cover} accessibilityViewIsModal>
      <SafeAreaView style={{ flex: 1 }}>
        <View style={styles.header}>
          <Text style={styles.heading} accessibilityRole="header" numberOfLines={1}>{lesson.title}</Text>
          <TouchableOpacity onPress={close} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
            <Icon name="x" size={26} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.talk}><Speech line={line} onNext={null} reduce={reduce} /></View>
        <Question step={step} onRight={right}
          onWrong={() => { missed.current = true; setLine({ who: lesson.coach || 'juno', mood: 'hint', say: 'Not quite. Try another. I’ll ask you again tomorrow.' }); }} />
        {next ? <AppButton title={review.more ? 'Next' : 'Done'} onPress={close} style={styles.done} /> : null}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 10, paddingVertical: 8, paddingLeft: 8, paddingRight: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.amber, borderRadius: 6 },
  face: { width: 48, height: 48 },
  title: { ...StyleSheet.flatten(type.rowTitle) },
  about: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  cover: { ...StyleSheet.absoluteFill, zIndex: 20, backgroundColor: palette.gridDeep },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingLeft: 18 },
  heading: { ...StyleSheet.flatten(type.heading), flex: 1, textAlign: 'left', fontSize: 22 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  talk: { marginTop: 10, marginBottom: 14 },
  done: { marginHorizontal: 16, marginBottom: 12 },
});
