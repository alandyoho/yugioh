import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import AppButton from './ui/AppButton';
import { showMenu } from './components/duelAlert';
import { FadeScaleImage } from './ComplexComponents';
import { colors, type } from './ui/theme';
import { DuelWindow, haptic, MazeBackdrop, palette, terminalText } from './ui/terminal';
import { CARDS, judge, refuse, tributesFor, tributeZones } from './tutorial/engine';
import { afterLesson, finishText, lessonOf } from './tutorial/lessons';
import { Arrow, Finger, holds, LessonCard, lessonTile, measure, pictureOf, TapFinger, Zone } from './tutorial/Pieces';
import { readDone, saveDone } from './tutorial/progress';
import Speech, { PORTRAITS } from './tutorial/Speech';
import { CARD_ASPECT } from './utils/cardSize';
import { windowSize } from './utils/screenSize';
import useReduceMotion from './utils/useReduceMotion';

// One lesson, played on a small duel board (tutorial/lessons.js says what happens in it).
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const middle = (box, root) => ({ x: box.x - root.x + box.width / 2, y: box.y - root.y + box.height / 2 });

// What's written under a monster on the field. Which number counts matters once positions do.
const badgeOf = (m, positions) => (m.pos === 'set' ? 'Set' : m.pos === 'def' ? `DEF ${CARDS[m.k].def}` : `${positions ? 'ATK ' : ''}${CARDS[m.k].atk}`);

function LifePoints({ name, points, foe }) {
  return (
    <View style={styles.life} accessible accessibilityLabel={`${name}: ${points} Life Points`}>
      <Text style={styles.lifeName}>{name}</Text>
      <Text style={[styles.lifePoints, { color: foe ? '#FF6B81' : palette.cyan }]}>{points} <Text style={styles.lp}>LP</Text></Text>
    </View>
  );
}

// A card read up close.
function Reading({ k, onClose }) {
  const card = CARDS[k];
  const width = Math.min(230, windowSize().height * 0.27);
  return (
    <TouchableOpacity activeOpacity={1} style={styles.cover} onPress={onClose} accessibilityViewIsModal accessibilityLabel={`${card.name}. Level ${card.level}. ${card.atk} attack. ${card.def} defense. ${card.desc}`} accessibilityHint="Closes the card">
      <DuelWindow style={styles.window}>
        <FadeScaleImage source={pictureOf(k, '')} resizeMode="contain" style={{ width, height: width / CARD_ASPECT }} />
        <Text style={styles.cardName}>{card.name}</Text>
        <Text style={styles.faint}>Level {card.level} · {card.kind}</Text>
        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{card.atk}</Text><Text style={styles.faint}>ATK, for attacking</Text></View>
          <View style={styles.stat}><Text style={styles.statValue}>{card.def}</Text><Text style={styles.faint}>DEF, for defending</Text></View>
        </View>
        <Text style={[styles.faint, { marginTop: 10 }]}>Tap to close</Text>
      </DuelWindow>
    </TouchableOpacity>
  );
}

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

// A question, or steps to put in order. Calls onRight() once.
function Question({ step, onRight, onWrong }) {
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

function LessonPage({ navigation, user }) {
  const lesson = lessonOf(navigation.getParam('lesson'));
  const reduce = useReduceMotion();
  const [at, setAt] = useState(0);
  const [board, setBoard] = useState(lesson.steps[0].board);
  const [line, setLine] = useState(lesson.steps[0]);
  const [answered, setAnswered] = useState(false);
  const [picked, setPicked] = useState(null); // { hand: k } or { mine: zone }
  const [lifted, setLifted] = useState(null); // 'hand' or 'mine', while a card is dragged
  const [liftedHand, setLiftedHand] = useState(null); // which card, when it's from the hand
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(null);
  const [guide, setGuide] = useState(null);
  const [hit, setHit] = useState(null);
  const [finished, setFinished] = useState(null);
  const losses = useRef(0), walls = useRef(0);
  const lastTap = useRef({ zone: null, time: 0 });
  const endButton = useRef(null);
  const live = useRef(true);
  const root = useRef(null), side = useRef(null);
  const zones = useRef([]), foes = useRef([]), cards = useRef({});
  const lunge = useRef(new Animated.ValueXY()).current;
  const [fighting, setFighting] = useState(null); // 'mine-2' or 'foe-2', the one attacking
  const float = useRef(new Animated.Value(0)).current;
  const step = lesson.steps[at];
  const question = !!(step.ask || step.order);
  const free = !!step.act && !busy && !reading;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const go = useCallback((to) => {
    const next = lesson.steps[to];
    setPicked(null);
    setAnswered(false);
    if (next.board) setBoard(next.board);
    setLine(next);
    setAt(to);
  }, [lesson]);

  const finish = useCallback(async () => {
    setBusy(true);
    const firstTry = losses.current === 0;
    const before = await readDone(user.username);
    const done = afterLesson(lesson.id, before, firstTry);
    await saveDone(user.username, done).catch(() => {});
    if (live.current) setFinished({ text: finishText(lesson.id, before, done) });
  }, [lesson, user.username]);

  const next = useCallback(() => (at + 1 < lesson.steps.length ? go(at + 1) : finish()), [at, lesson, go, finish]);

  // The finger and arrow, once the board has been drawn.
  const showGuide = useCallback(async () => {
    if (step.act === 'turn' || step.act === 'end') {
      const [r, box] = await Promise.all([measure(root.current), measure(step.act === 'end' ? endButton.current : cards.current[`mine-${step.card}`])]);
      if (live.current && r && box && box.width) setGuide({ at: middle(box, r), twice: step.act === 'turn' });
      return;
    }
    const from = step.act === 'attack' ? cards.current[`mine-${step.card}`] : cards.current[`hand-${step.card}`];
    const foe = board.foe.findIndex(Boolean);
    const empty = board.mine.findIndex((m, z) => !m && z === 2) >= 0 ? 2 : board.mine.findIndex((m) => !m);
    const to = step.act === 'attack' ? (foe < 0 ? side.current : foes.current[foe]) : zones.current[tributesFor(step.card) ? board.mine.findIndex(Boolean) : empty];
    const [r, a, b] = await Promise.all([measure(root.current), measure(from), measure(to)]);
    if (live.current && r && a && b && a.width) setGuide({ k: step.card, from: middle(a, r), to: middle(b, r) });
  }, [step, board]);
  useEffect(() => {
    setGuide(null);
    if (!step.guide || busy || lifted || reading) return undefined;
    const timer = setTimeout(showGuide, 350);
    return () => clearTimeout(timer);
  }, [step, busy, lifted, reading, showGuide]);

  const refusedAt = (zone) => {
    haptic('warning');
    setBad(zone);
    setTimeout(() => live.current && setBad(null), 700);
  };

  // The attacker runs at its target and comes back; then the numbers change.
  const fight = async (who, from, target) => {
    const [a, b] = await Promise.all([measure((who === 'mine' ? zones : foes).current[from]), measure(target)]);
    if (!a || !b || reduce !== false) return;
    const x = b.x + b.width / 2 - a.x - a.width / 2, y = b.y + b.height / 2 - a.y - a.height / 2;
    setFighting(`${who}-${from}`);
    const to = (value, duration, easing) => Animated.timing(lunge, { toValue: value, duration, easing, useNativeDriver: false });
    await new Promise((resolve) => Animated.sequence([to({ x: 0, y: who === 'mine' ? 14 : -14 }, 160, Easing.out(Easing.quad)), to({ x: x * 0.85, y: y * 0.85 }, 220, Easing.in(Easing.quad))]).start(resolve));
    haptic('rigid');
    await new Promise((resolve) => to({ x: 0, y: 0 }, 240, Easing.out(Easing.quad)).start(resolve));
    if (live.current) setFighting(null);
  };
  const showHit = (result) => {
    if (!result.hurt) return;
    setHit(result);
    float.setValue(0);
    Animated.timing(float, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => live.current && setHit(null));
  };

  // Vex's turn: he turns over what he attacks, then attacks it.
  const vexAttacks = async ({ attack }) => {
    setLine({ who: 'vex', mood: 'smug', say: attack && attack.flipped ? 'My turn. Let’s see what you’re hiding.' : 'My turn.' });
    await wait(1100);
    if (!live.current || !attack) return;
    if (attack.flipped) {
      setBoard({ ...board, mine: board.mine.map((m, z) => (z === attack.to ? { ...m, pos: 'def' } : m)) });
      await wait(800);
      if (!live.current) return;
    }
    await fight('foe', attack.from, zones.current[attack.to === null ? 2 : attack.to]);
  };
  const vexSays = (verdict) => {
    if (verdict.hurt === 'vex') {
      const [mood, say] = step.held ? step.held[Math.min(walls.current, step.held.length - 1)] : ['shock', 'Ow!'];
      walls.current += 1;
      return { who: 'vex', mood, say };
    }
    const [mood, say] = step.broke || ['smug', 'Your turn.'];
    return { who: 'vex', mood, say };
  };

  const tryMove = async (move) => {
    setPicked(null);
    const verdict = judge(step, board, move);
    if (verdict.ok === false && !verdict.stuck) {
      refusedAt(move.zone ?? null);
      setLine({ who: 'juno', mood: 'hint', say: verdict.say });
      return;
    }
    setBusy(true);
    if (verdict.refused) {
      refusedAt(move.zone ?? null);
      await wait(700);
    } else {
      if (move.type === 'attack') await fight('mine', move.from, move.to === null ? side.current : foes.current[move.to]);
      if (move.type === 'end') await vexAttacks(verdict);
      if (!live.current) return;
      if (move.type === 'turn') haptic('light');
      setBoard(verdict.board);
      showHit(verdict);
      if (move.type === 'attack') await wait(verdict.ok === null ? 500 : 1000);
      if (move.type === 'end') await wait(1000);
    }
    if (!live.current) return;
    if (verdict.stuck) {
      losses.current += 1;
      const [who, mood, say] = step.lose;
      setLine({ who, mood, say, retry: true });
      return; // still busy, until the board is reset
    }
    setBusy(false);
    if (verdict.ok) next();
    else if (move.type === 'end') setLine(vexSays(verdict));
  };

  const retry = () => {
    walls.current = 0;
    setBoard(step.board);
    setPicked(null);
    setBusy(false);
    setLine(step.hint ? { who: 'juno', mood: 'hint', say: step.hint } : step);
  };

  const summonAt = async (k, zone) => {
    if (step.act !== 'solve' && step.act !== 'summon' && step.act !== 'refused') return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    // Not allowed whichever way it's played: say so without asking how.
    const no = refuse(board, { type: 'summon', card: k, zone, how: 'atk' });
    if (no) {
      if (step.act === 'refused' && step.card !== k) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
      return tryMove({ type: 'summon', card: k, zone, how: 'atk' });
    }
    const tributes = tributeZones(board, k, zone).map((z) => CARDS[board.mine[z].k].name);
    const title = tributes.length ? `${CARDS[k].name}: Tribute ${tributes.join(' and ')}` : CARDS[k].name;
    return showMenu({ title, options: [tributes.length ? 'Tribute Summon' : 'Normal Summon', 'Set', 'Cancel'], cancelButtonIndex: 2 }, (i) => {
      if (i < 2 && live.current) tryMove({ type: 'summon', card: k, zone, how: i ? 'set' : 'atk' });
    });
  };
  const attackFrom = (from) => {
    const foe = board.foe.findIndex(Boolean);
    return tryMove({ type: 'attack', from, to: foe < 0 ? null : foe });
  };

  // Two quick taps turn a monster; one picks it to attack with.
  const tapMine = (z) => {
    if (picked && picked.hand && tributesFor(picked.hand)) return summonAt(picked.hand, z);
    const now = Date.now(), again = board.positions && lastTap.current.zone === z && now - lastTap.current.time < 450;
    lastTap.current = { zone: again ? null : z, time: now };
    if (again) return tryMove({ type: 'turn', zone: z });
    return setPicked(picked && picked.mine === z ? null : { mine: z });
  };

  const dropHand = async (k, x, y) => {
    const boxes = await Promise.all(zones.current.map(measure));
    const zone = boxes.findIndex((box) => holds(box, x, y));
    if (zone >= 0) summonAt(k, zone);
    else setLine({ who: 'juno', mood: 'hint', say: 'Drop it on one of your Monster Zones.' });
  };
  const dropMine = async (from, x, y) => {
    if (holds(await measure(side.current), x, y, 24)) attackFrom(from);
    else setLine({ who: 'juno', mood: 'hint', say: 'Drag it up to Vex’s side to attack.' });
  };
  const tapHand = (k) => {
    if (step.act === 'pick') {
      if (k !== step.card) { haptic('warning'); return setLine({ who: 'juno', mood: 'hint', say: step.wrong }); }
      haptic('light');
      return next();
    }
    if (step.act === 'read') return setReading(k); // a tap reads it too: the point is to look
    return setPicked(picked && picked.hand === k ? null : { hand: k });
  };
  const closeReading = () => {
    const k = reading;
    setReading(null);
    if (step.act !== 'read') return;
    if (k === step.card) next();
    else setLine({ who: 'juno', mood: 'hint', say: step.wrong });
  };
  const answer = () => { setAnswered(true); setLine({ who: step.who, mood: step.who === 'vex' ? 'shock' : 'joy', say: (step.ask || step.order).why }); };

  const { height } = windowSize();
  const tile = lessonTile();
  const cardHeight = tile.height - 6;
  const onField = { width: cardHeight * CARD_ASPECT, height: cardHeight };
  const handHeight = Math.min(118, height * 0.135);
  const inHand = { width: handHeight * CARD_ASPECT, height: handHeight };
  // The hand card being played, and whether it goes on top of a monster it Tributes.
  const playing = liftedHand || (picked && picked.hand) || (step.guide && step.act === 'summon' && step.card);
  const tributing = !!playing && tributesFor(playing) > 0 && tributesFor(playing) <= board.mine.filter(Boolean).length;
  const handRow = !!step.act && !busy && (lifted === 'hand' || (picked && picked.hand) || (step.guide && (step.act === 'summon' || step.act === 'refused')));
  const sideOpen = !!step.act && !busy && (lifted === 'mine' || (picked && board.mine[picked.mine]?.pos === 'atk') || (step.guide && step.act === 'attack'));
  const dim = (part) => (step.lit && step.lit !== part ? { opacity: 0.35 } : null);
  const progress = finished ? 1 : at / lesson.steps.length;
  const onNext = line.retry ? retry : !step.act && (!question || answered) ? next : null;
  const floatStyle = useMemo(() => ({ opacity: float.interpolate({ inputRange: [0, 0.12, 0.7, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [8, -26] }) }] }), [float]);

  return (
    <View ref={root} collapsable={false} style={styles.page}>
      <MazeBackdrop />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.close} accessibilityRole="button" accessibilityLabel="Leave the lesson">
            <Icon name="x" size={26} color={colors.text} />
          </TouchableOpacity>
          <View style={styles.track} accessible accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
            <View style={[styles.fill, { width: `${progress * 100}%` }]} />
          </View>
          {step.act === 'solve' && !finished ? (
            <TouchableOpacity onPress={() => { losses.current += 1; retry(); }} disabled={busy} style={styles.close} accessibilityRole="button" accessibilityLabel="Start the board again">
              <Icon name="rotate-ccw" size={22} color={colors.text} />
            </TouchableOpacity>
          ) : <View style={{ width: 16 }} />}
        </View>

        {question ? (
          <>
            <Text style={styles.lessonTitle}>{lesson.title}</Text>
            <View style={styles.talkTop}><Speech line={line} onNext={onNext} reduce={reduce} /></View>
            <Question key={at} step={step} onRight={answer} onWrong={() => setLine({ who: 'juno', mood: 'hint', say: step.order ? 'Not that one yet. What has to come first?' : 'Not quite. Have another look.' })} />
          </>
        ) : (
          <>
            <View style={dim('vex')}><LifePoints name="Vex" points={board.vex} foe /></View>
            <View ref={side} collapsable={false} style={[styles.side, sideOpen && styles.sideOpen, { zIndex: fighting && fighting.startsWith('foe') ? 5 : 1 }, dim('foe')]}
              onStartShouldSetResponder={() => free && !!picked && picked.mine !== undefined} onResponderRelease={() => attackFrom(picked.mine)}>
              {sideOpen ? <Text style={styles.drop}>Drop to attack</Text> : null}
              <View style={styles.row}>
                {board.foe.map((m, z) => (
                  <Zone key={z} ref={(r) => { foes.current[z] = r; }} label={m ? `Vex’s ${CARDS[m.k].name}` : undefined}>
                    {m ? <View style={styles.onZone}><LessonCard k={m.k} {...onField} badge={badgeOf(m, board.positions)} move={fighting === `foe-${z}` ? lunge : null} onHold={() => setReading(m.k)}
                      onTap={() => (free && picked && picked.mine !== undefined ? attackFrom(picked.mine) : setReading(m.k))} onDrop={() => {}} /></View> : null}
                  </Zone>
                ))}
              </View>
            </View>
            {/* Under the words. */}
            {guide && guide.to ? <Arrow {...guide} /> : null}
            <View style={styles.talk}><Speech line={line} onNext={onNext} reduce={reduce} compact={height < 740} /></View>
            <View style={[styles.row, { zIndex: lifted === 'mine' || (fighting && fighting.startsWith('mine')) ? 5 : 1 }, dim('mine')]}>
              {board.mine.map((m, z) => (
                <View key={z} style={{ zIndex: lifted === 'mine' || fighting === `mine-${z}` ? 5 : 1 }}>
                  <Zone ref={(r) => { zones.current[z] = r; }} open={!!handRow && (tributing ? !!m : !m)} bad={bad === z} label={`Monster Zone ${z + 1}`}
                    onPress={!m && free && picked && picked.hand ? () => summonAt(picked.hand, z) : undefined}>
                    {m ? (
                      <View style={styles.onZone}>
                        <LessonCard ref={(r) => { cards.current[`mine-${m.k}`] = r; }} k={m.k} {...onField} faceDown={m.pos === 'set'} turned={m.pos !== 'atk'} badge={badgeOf(m, board.positions)}
                          move={fighting === `mine-${z}` ? lunge : null} picked={!!picked && picked.mine === z} disabled={!free}
                          onLift={(up) => setLifted(up ? 'mine' : null)} onDrop={(x, y) => dropMine(z, x, y)} onHold={() => setReading(m.k)}
                          onTurn={board.positions ? () => tryMove({ type: 'turn', zone: z }) : undefined} onTap={() => tapMine(z)} />
                      </View>
                    ) : null}
                  </Zone>
                </View>
              ))}
            </View>
            <View style={[styles.you, dim('you')]}>
              <View style={{ flex: 1 }}><LifePoints name={step.act === 'solve' && board.turns ? `Turn ${Math.min(board.turn, board.turns)} of ${board.turns}` : 'You'} points={board.you} /></View>
              {board.turns ? (
                <TouchableOpacity ref={endButton} onPress={() => tryMove({ type: 'end' })} disabled={!free} style={[styles.end, !free && styles.endOff]} accessibilityRole="button" accessibilityLabel="End turn" accessibilityState={{ disabled: !free }}>
                  <Text style={styles.endText}>End turn</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={[styles.hand, { height: handHeight + 16, zIndex: lifted === 'hand' ? 6 : 1 }, dim('hand')]}>
              {board.hand.map((k) => (
                <LessonCard key={k} ref={(r) => { cards.current[`hand-${k}`] = r; }} k={k} {...inHand} picked={!!picked && picked.hand === k} disabled={!free}
                  onLift={(up) => { setLifted(up ? 'hand' : null); setLiftedHand(up ? k : null); }} onDrop={(x, y) => dropHand(k, x, y)} onTap={() => tapHand(k)} onHold={() => setReading(k)} />
              ))}
            </View>
          </>
        )}
      </SafeAreaView>
      {guide && !question ? (guide.to ? <Finger {...guide} reduce={reduce} /> : <TapFinger {...guide} reduce={reduce} />) : null}
      {hit ? <Animated.Text pointerEvents="none" style={[styles.hit, hit.hurt === 'vex' ? styles.hitVex : styles.hitYou, floatStyle]}>−{hit.damage}</Animated.Text> : null}
      {reading ? <Reading k={reading} onClose={closeReading} /> : null}
      {finished ? (
        <View style={styles.cover} accessibilityViewIsModal>
          <DuelWindow style={styles.window}>
            <Image source={lesson.final ? PORTRAITS.vex.respect : PORTRAITS.juno.joy} style={styles.finishPicture} />
            <Text style={type.heading}>{lesson.final ? lesson.title : 'Lesson complete'}</Text>
            <Text style={styles.finishText}>{finished.text}</Text>
            {/* Back to the tree, which shows what this unlocked. */}
            <AppButton title="Continue" onPress={() => navigation.goBack()} style={styles.finishButton} />
          </DuelWindow>
        </View>
      ) : null}
    </View>
  );
}

export default connect(({ user }) => ({ user }))(LessonPage);

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.gridDeep },
  header: { flexDirection: 'row', alignItems: 'center', height: 50 },
  close: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: palette.base, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: palette.cyan },
  lessonTitle: { ...StyleSheet.flatten(type.heading), marginTop: 10 },
  talkTop: { marginTop: 18, marginBottom: 14 },
  life: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 38, marginHorizontal: 12, paddingHorizontal: 12, backgroundColor: palette.base, borderWidth: 1, borderColor: palette.tileSide, borderRadius: 4 },
  lifeName: { fontFamily: terminalText.phase.fontFamily, fontSize: 16, fontWeight: '800', color: palette.text },
  lifePoints: { ...terminalText.value, fontSize: 21, lineHeight: 26 },
  lp: { fontSize: 13 },
  side: { marginTop: 8, marginHorizontal: 8, paddingTop: 24, paddingBottom: 12, borderRadius: 10, borderWidth: 1.5, borderColor: 'transparent' },
  sideOpen: { borderColor: palette.cyan, backgroundColor: 'rgba(0, 243, 255, 0.12)' },
  drop: { position: 'absolute', left: 0, right: 0, top: 3, textAlign: 'center', fontSize: 14, fontWeight: '800', color: palette.text },
  row: { flexDirection: 'row', justifyContent: 'center' },
  onZone: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  talk: { flex: 1, justifyContent: 'center', zIndex: 3 },
  you: { marginTop: 14, flexDirection: 'row', alignItems: 'center' },
  end: { height: 44, paddingHorizontal: 16, marginRight: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: palette.cyan },
  endOff: { opacity: 0.4 },
  endText: { fontSize: 15, fontWeight: '800', color: colors.onAccent },
  match: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22, marginBottom: 12 },
  matchSide: { alignItems: 'center', gap: 8, minWidth: 110 },
  matchTitle: { fontSize: 15, fontWeight: '700', color: palette.text },
  versus: { ...StyleSheet.flatten(type.section) },
  hand: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 4 },
  options: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.zoneLine, borderRadius: 6 },
  optionRight: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionOut: { borderColor: colors.danger, opacity: 0.7 },
  optionText: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.text },
  place: { fontSize: 19, fontWeight: '900', color: colors.onAccent },
  hit: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 40, fontWeight: '900', color: '#FFFFFF', textShadowColor: palette.baseDeep, textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  hitVex: { top: '19%' },
  hitYou: { top: '66%' },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay },
  window: { width: '86%', maxWidth: 380, alignItems: 'center', padding: 20 },
  cardName: { ...StyleSheet.flatten(type.heading), marginTop: 12 },
  faint: { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  stats: { flexDirection: 'row', marginTop: 12 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { ...terminalText.value },
  finishPicture: { width: 132, height: 132, borderRadius: 8, marginBottom: 14 },
  finishText: { fontSize: 16, lineHeight: 22, color: colors.text, textAlign: 'center', marginTop: 8, marginBottom: 8 },
  finishButton: { alignSelf: 'stretch', marginTop: 10 },
});
