import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Path } from 'react-native-svg';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import { colors, type } from './ui/theme';
import { ALL_CORNERS, chamferPath, haptic, MazeBackdrop, palette, terminalText } from './ui/terminal';
import { lessonOf, LESSONS, lessonStatus, unlockedBy, UNITS } from './tutorial/lessons';
import { readDone, syncTutorial } from './tutorial/progress';
import { ReviewCard, ReviewWindow } from './tutorial/Review';
import { reviewOf } from './tutorial/reviews';
import useReduceMotion from './utils/useReduceMotion';

// The tutorial's skill tree: a circuit that lights up lesson by lesson (tutorial/lessons.js).
const NODE = 78;
const STEP = 128; // from one node to the next
const LEAN = [0, 1, 0, -1]; // how far each node sits from the middle
const FACE = chamferPath(NODE, NODE, 16, ALL_CORNERS, 1);

const SPARKS = Array.from({ length: 10 }, (_, i) => ({ x: Math.cos((i / 10) * 2 * Math.PI), y: Math.sin((i / 10) * 2 * Math.PI) }));

// The lock breaking: a flash, a ring and sparks, once.
function Burst() {
  const time = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(time, { toValue: 1, duration: 850, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [time]);
  const go = (from, to) => time.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: time.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }) }]}>
        <Svg width={NODE} height={NODE}><Path d={FACE} fill="#FFFFFF" /></Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: go(1, 0), transform: [{ scale: go(1, 2.1) }] }]}>
        <Svg width={NODE} height={NODE}><Path d={FACE} fill="none" stroke={palette.cyan} strokeWidth={3} /></Svg>
      </Animated.View>
      {SPARKS.map((spark, i) => (
        <Animated.View key={i} style={[styles.spark, i % 2 ? null : styles.sparkAmber, { opacity: time.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 1, 0] }), transform: [{ translateX: go(spark.x * 26, spark.x * 82) }, { translateY: go(spark.y * 26, spark.y * 82) }, { rotate: '45deg' }, { scale: go(1.2, 0.3) }] }]} />
      ))}
    </View>
  );
}

function Node({ lesson, status, current, fresh, unlocked, x, y, width, onPress, reduce }) {
  // Finished or unlocked just now: it jumps.
  const jump = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!fresh && !unlocked) return;
    jump.setValue(unlocked ? 0.6 : 0.8);
    Animated.spring(jump, { toValue: 1, speed: 10, bounciness: 18, useNativeDriver: true }).start();
  }, [fresh, unlocked, jump]);
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    if (!current || reduce !== false) return undefined;
    const run = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }));
    run.start();
    return () => run.stop();
  }, [current, reduce, pulse]);
  const done = status === 'done', locked = status === 'locked';
  // The words go on the side with more room.
  const left = x > width / 2;
  const room = (left ? x : width - x) - NODE / 2 - 26;
  const ink = done ? colors.onAccent : locked ? '#7C93C4' : palette.cyan;
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={locked}
      activeOpacity={0.75}
      style={[styles.node, { top: y - 60, height: 120, left: left ? x - NODE / 2 - 12 - room : x - NODE / 2, width: NODE + 12 + room, flexDirection: left ? 'row-reverse' : 'row' }]}
      accessibilityRole="button"
      accessibilityLabel={`${lesson.title}. ${lesson.about}. ${done ? 'Finished' : locked ? 'Locked' : 'Ready to play'}`}
      accessibilityState={{ disabled: locked }}
    >
      <Animated.View style={{ width: NODE, height: NODE, transform: [{ scale: jump }] }}>
        {current && reduce === false ? (
          <Animated.View style={[StyleSheet.absoluteFill, { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.42] }) }] }]}>
            <Svg width={NODE} height={NODE}><Path d={FACE} fill="none" stroke={palette.cyan} strokeWidth={2} /></Svg>
          </Animated.View>
        ) : null}
        <Svg width={NODE} height={NODE + 12} style={{ position: 'absolute' }}>
          <Path d={FACE} translateY={10} fill={palette.baseDeep} fillOpacity={0.4} />
          <Path d={FACE} translateY={5} fill={done ? '#008C9A' : locked ? '#23508F' : palette.tileSide} />
          <Path d={FACE} fill={done ? palette.cyan : locked ? palette.tile : '#0A4A63'} stroke={done || !locked ? palette.cyan : palette.zoneLine} strokeOpacity={locked ? 0.45 : 1} strokeWidth={2} />
        </Svg>
        <View style={styles.icon}><Icon name={done ? 'check' : locked ? 'lock' : lesson.icon} size={30} color={ink} /></View>
        {unlocked ? <Burst /> : null}
      </Animated.View>
      <View style={[styles.words, { alignItems: left ? 'flex-end' : 'flex-start' }]}>
        <Text style={[styles.title, locked && styles.dim, left && styles.end]}>{lesson.title}</Text>
        <Text style={[styles.about, left && styles.end]}>{lesson.final && !lesson.duel && !lesson.after && !done ? 'Already play? Start here. Win first try to skip the unit.' : lesson.about}</Text>
      </View>
    </TouchableOpacity>
  );
}

// Down, across and down again, like a trace on a circuit board.
const trace = (a, b) => {
  const mid = (a.y + b.y) / 2, turn = Math.sign(b.x - a.x) * 10;
  return a.x === b.x ? `M${a.x} ${a.y}V${b.y}` : `M${a.x} ${a.y}V${mid - 10}L${a.x + turn} ${mid}H${b.x - turn}L${b.x} ${mid + 10}V${b.y}`;
};

const lengthOf = (a, b) => (a.x === b.x ? b.y - a.y : b.y - a.y - 20 + Math.abs(b.x - a.x) - 20 + 20 * Math.SQRT2);
const AnimatedPath = Animated.createAnimatedComponent(Path);

function TutorialPage({ navigation, user }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [done, setDone] = useState(null);
  const [review, setReview] = useState(null); // a question about an earlier lesson
  const [asking, setAsking] = useState(false);
  // Back from a lesson: what it finished and unlocked. The path runs to the next lesson ('path'),
  // then its lock breaks ('open').
  const [news, setNews] = useState(null);
  const run = useRef(new Animated.Value(0)).current;
  // Opened from Juno's greeting it starts behind Lesson 1, so what that unlocks is still news.
  const known = useRef(navigation.getParam('fromLesson') ? [] : null);
  const scroll = useRef(null), unitTops = useRef({});
  const first = useRef(null); // the lesson to open at, once the tree has been laid out
  const showLesson = useCallback((id, animated) => {
    const unit = UNITS.find((u) => u.lessons.some((lesson) => lesson.id === id));
    const at = unit.lessons.findIndex((lesson) => lesson.id === id);
    scroll.current?.scrollTo({ y: Math.max(0, (unitTops.current[unit.id] || 0) + at * STEP - 190), animated });
  }, []);
  // The size and the units' places come in any order: go once both are known.
  const sized = useRef(false);
  const openAtFirst = () => {
    const unit = first.current && UNITS.find((u) => u.lessons.some((lesson) => lesson.id === first.current));
    if (!unit || !sized.current || unitTops.current[unit.id] === undefined) return;
    showLesson(first.current, false);
    first.current = null;
  };
  useFocusEffect(useCallback(() => {
    let live = true;
    const timers = [];
    const later = (ms, then) => timers.push(setTimeout(() => live && then(), ms));
    readDone(user.username).then((found) => {
      if (!live) return;
      const before = known.current;
      known.current = found;
      const { finished, opened } = unlockedBy(before || found, found);
      setDone(found);
      const target = opened[0] || finished[finished.length - 1] || (before ? null : LESSONS.find((lesson) => lessonStatus(lesson.id, found) === 'open')?.id);
      if (!before) first.current = target;
      else if (target) later(350, () => showLesson(target, reduce === false));
      if (!finished.length) return;
      if (opened.length) AccessibilityInfo.announceForAccessibility(`Unlocked: ${opened.map((id) => lessonOf(id).title).join(', ')}`);
      if (reduce !== false) return;
      run.setValue(0);
      setNews({ finished, opened, stage: 'path' });
      // Once the lesson has slid away.
      later(700, () => {
        haptic('light');
        Animated.timing(run, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: false }).start();
      });
      later(1500, () => { if (opened.length) haptic('rigid'); setNews({ finished, opened, stage: 'open' }); });
      later(2700, () => setNews(null));
    }).then(() => syncTutorial(user.username)).then(({ done: all, review: waits }) => {
      if (live) setReview(waits);
      // Lessons finished on another phone: they're just there, without the unlocking.
      if (!live || !all || all.length <= (known.current || []).length) return;
      known.current = all;
      setDone(all);
      const next = LESSONS.find((lesson) => lessonStatus(lesson.id, all) === 'open');
      if (next) later(100, () => showLesson(next.id, false));
    });
    return () => { live = false; timers.forEach(clearTimeout); run.stopAnimation(); setNews(null); };
  }, [user.username, reduce, run, showLesson]));

  const statuses = done || [];
  const waiting = news && news.stage === 'path' ? news.opened : [];
  const statusOf = (id) => (waiting.includes(id) ? 'locked' : lessonStatus(id, statuses));
  const current = waiting.length ? null : LESSONS.find((lesson) => statusOf(lesson.id) === 'open');
  const lean = Math.min(96, width * 0.24);
  return (
    <View style={styles.page}>
      <MazeBackdrop />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="chevron-left" size={28} color={colors.accent} />
          </TouchableOpacity>
          <Text style={styles.heading}>Duel-lingo</Text>
          <Text style={styles.count}>{done ? `${done.filter((id) => LESSONS.some((l) => l.id === id)).length} of ${LESSONS.length}` : ''}</Text>
        </View>
        {done && review ? <ReviewCard review={review} onPress={() => setAsking(true)} /> : null}
        {done ? (
          <ScrollView ref={scroll} contentContainerStyle={{ paddingBottom: 60 }}
            onContentSizeChange={() => { sized.current = true; openAtFirst(); }}>
            {UNITS.map((unit, u) => {
              const points = unit.lessons.map((_, i) => ({ x: width / 2 + LEAN[i % LEAN.length] * lean, y: 66 + i * STEP }));
              const height = points.length ? points[points.length - 1].y + 86 : 0;
              return (
                <View key={unit.id} onLayout={(e) => { unitTops.current[unit.id] = e.nativeEvent.layout.y; openAtFirst(); }}>
                  <View style={[styles.unit, unit.soon && styles.soon]} accessible accessibilityRole="header">
                    <View style={{ flex: 1 }}>
                      <Text style={styles.unitTitle}>Unit {u + 1}: {unit.title}</Text>
                      <Text style={styles.unitAbout}>{unit.about}</Text>
                    </View>
                    {unit.soon ? <><Icon name="lock" size={16} color={colors.textMuted} /><Text style={styles.soonText}>Coming soon</Text></> : null}
                  </View>
                  {points.length ? (
                    <View style={{ height }}>
                      <Svg style={StyleSheet.absoluteFill} width={width} height={height} pointerEvents="none">
                        {points.slice(1).map((p, i) => {
                          const lit = statuses.includes(unit.lessons[i].id);
                          const d = trace(points[i], p);
                          const long = lengthOf(points[i], p);
                          const grow = lit && news && news.finished.includes(unit.lessons[i].id)
                            ? { strokeDasharray: [long, long], strokeDashoffset: run.interpolate({ inputRange: [0, 1], outputRange: [long, 0] }) } : null;
                          return (
                            <React.Fragment key={unit.lessons[i].id}>
                              <Path d={d} fill="none" stroke={palette.baseDeep} strokeOpacity={0.6} strokeWidth={11} />
                              <Path d={d} fill="none" stroke={palette.tileSide} strokeWidth={5} />
                              {lit ? <AnimatedPath d={d} fill="none" stroke={palette.cyan} strokeOpacity={0.25} strokeWidth={14} {...grow} /> : null}
                              {lit ? <AnimatedPath d={d} fill="none" stroke={palette.cyan} strokeWidth={5} {...grow} /> : null}
                            </React.Fragment>
                          );
                        })}
                      </Svg>
                      {unit.lessons.map((lesson, i) => (
                        <Node key={lesson.id} lesson={lesson} status={statusOf(lesson.id)} current={current === lesson}
                          fresh={!!news && news.finished.includes(lesson.id)} unlocked={!!news && news.stage === 'open' && news.opened.includes(lesson.id)} {...points[i]} width={width} reduce={reduce}
                          onPress={() => { haptic('light'); navigation.navigate(lesson.duel ? 'TutorialDuelPage' : 'LessonPage', { lesson: lesson.id }); }} />
                      ))}
                    </View>
                  ) : null}
                  {unit.next ? <View style={styles.next}><Icon name="lock" size={15} color={colors.textMuted} /><Text style={styles.nextText}>Coming soon: {unit.next}</Text></View> : null}
                </View>
              );
            })}
          </ScrollView>
        ) : null}
      </SafeAreaView>
      {asking && review && reviewOf(review.lesson) ? (
        <ReviewWindow key={`${review.lesson}-${review.n}`} review={review} username={user.username} onClose={() => setAsking(false)}
          onNext={(waits) => { setReview(waits); if (!waits) setAsking(false); }} />
      ) : null}
    </View>
  );
}

export default connect(({ user }) => ({ user }))(TutorialPage);

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.gridDeep },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingRight: 18 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  heading: { ...StyleSheet.flatten(type.heading), flex: 1, textAlign: 'left', fontSize: 24 },
  count: { ...terminalText.value, fontSize: 15, lineHeight: 20 },
  unit: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.cyan, borderRadius: 6 },
  soon: { borderColor: palette.telemetry, marginTop: 14 },
  unitTitle: { ...StyleSheet.flatten(type.section) },
  unitAbout: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  next: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginHorizontal: 16, marginTop: 4 },
  nextText: { flexShrink: 1, fontSize: 14, color: colors.textMuted },
  soonText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  node: { position: 'absolute', alignItems: 'center', gap: 8 },
  icon: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  spark: { position: 'absolute', left: NODE / 2 - 4, top: NODE / 2 - 4, width: 8, height: 8, backgroundColor: palette.cyan },
  sparkAmber: { backgroundColor: palette.amber },
  // A plate, so the grid's lines don't run through the words.
  words: { flexShrink: 1, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, backgroundColor: 'rgba(13, 42, 88, 0.86)' },
  title: { fontFamily: terminalText.phase.fontFamily, fontSize: 18, lineHeight: 22, fontWeight: '800', color: colors.text, textShadowColor: palette.gridDeep, textShadowRadius: 6 },
  about: { fontSize: 14, lineHeight: 18, color: '#C6D6F2', marginTop: 2, textShadowColor: palette.gridDeep, textShadowRadius: 6 },
  end: { textAlign: 'right' },
  dim: { color: '#B4C4E4' },
});
