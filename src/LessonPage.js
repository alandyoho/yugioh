import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import AppButton from './ui/AppButton';
import { showMenu } from './components/duelAlert';
import { colors, type } from './ui/theme';
import { DuelWindow, haptic, MazeBackdrop, palette } from './ui/terminal';
import { aimsFor, answerCard, answersTo, atkOf, callsFor, CARDS, during, findsFor, hitsFor, isSpell, judge, play, refuse, targetsFor, tributesFor, tributeZones, tricksFor, vexEvent, nextPhase, paysFor, vexPlay, withTrick, zoneOf } from './tutorial/engine';
import { addLink, askedNow, openChain, repliesOf, resolveChain, speedOf, vexReply } from './tutorial/chain';
import { ChainResolving, ReplyPrompt } from './tutorial/ChainPanel';
import { fusionsFor, isExtra, materialsWrong } from './tutorial/extra';
import MaterialPicker from './tutorial/MaterialPicker';
import { Deal, Trim } from './tutorial/DeckSteps';
import { afterLesson, finishText, lessonOf, unitFinished } from './tutorial/lessons';
import { UnitBadge } from './components/Badge';
import { badgeOf, boardStyles, HitNumber, LifePoints, Reading, UsedCard, useFight } from './tutorial/Board';
import { Arrow, Finger, holds, LessonCard, lessonTile, measure, pictureOf, TapFinger, Zone, DeckPile, PHASE_NAME, PhaseBar } from './tutorial/Pieces';
import { readDone, saveDone } from './tutorial/progress';
import Speech, { TapAnywhere, PORTRAITS } from './tutorial/Speech';
import { cacheImage } from './utils/cardImages';
import { CARD_ASPECT } from './utils/cardSize';
import { shown as nameOf } from './utils/playerNames';
import { windowSize } from './utils/screenSize';
import useReduceMotion from './utils/useReduceMotion';

// A monster in a menu, where its card can't be seen.
const withAtk = (k) => `${CARDS[k].name} · ${CARDS[k].atk} ATK`;

// One lesson, played on a small duel board (tutorial/lessons.js says what happens in it).
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const middle = (box, root) => ({ x: box.x - root.x + box.width / 2, y: box.y - root.y + box.height / 2 });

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

function LessonPage({ navigation, user }) {
  const lesson = lessonOf(navigation.getParam('lesson'));
  const reduce = useReduceMotion();
  const [at, setAt] = useState(0);
  const [board, setBoard] = useState(lesson.steps[0].board);
  const [line, setLine] = useState(lesson.steps[0]);
  const [answered, setAnswered] = useState(false);
  const [picked, setPicked] = useState(null); // { hand: k } or { mine: zone }
  const [lifted, setLifted] = useState(null); // 'hand', 'mine' or 'extra', while a card is dragged
  const [liftedHand, setLiftedHand] = useState(null); // which card, when it's from the hand
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(null);
  const [guide, setGuide] = useState(null);
  const [aiming, setAiming] = useState(null); // { move, targets }: a Spell waiting for its target
  const [shown, setShown] = useState(null); // the Spell or Trap being used
  const [prompt, setPrompt] = useState(null); // you can answer a card: ReplyPrompt's props
  const [resolving, setResolving] = useState(null); // a Chain being carried out: ChainResolving's props
  const [showExtra, setShowExtra] = useState(false); // the Extra Deck's cards, in place of the hand
  const [choosing, setChoosing] = useState(null); // { card, zone, zones, note }: materials being picked
  const [finished, setFinished] = useState(null);
  const said = useMemo(() => ({ ...line, say: line.say.replace('{name}', nameOf(user.username)) }), [line, user.username]);
  const losses = useRef(0), walls = useRef(0), ending = useRef(false), speech = useRef(null);
  const lastTap = useRef({ zone: null, time: 0 });
  const endButton = useRef(null), deck = useRef(null), extraPile = useRef(null);
  const live = useRef(true);
  const root = useRef(null), side = useRef(null);
  const zones = useRef([]), foes = useRef([]), backs = useRef([]), cards = useRef({});
  const { lunge, fighting, fight, hit, showHit } = useFight({ reduce, live, zones, foes });
  const step = lesson.steps[at];
  const asked = step.ask || step.order || step.deal || step.trim;
  const question = !!asked;
  const free = !!step.act && !busy && !reading;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  // Spells and Traps are shown large the moment they're used, so their pictures are fetched first.
  useEffect(() => {
    const used = lesson.steps.flatMap(({ board: b, card }) => (b ? [card, ...(b.extra || []), ...b.mine.map((m) => m?.k), ...b.hand, ...b.deck, ...b.back.map((m) => m?.k), ...b.foeBack.map((m) => m?.k)] : []));
    for (const k of new Set(used)) if (k && (isSpell(k) || isExtra(k) || CARDS[k].trick)) cacheImage(pictureOf(k, '').uri);
    // And what a Spell can add from the Deck.
    for (const { board: b } of lesson.steps) b?.hand.flatMap((h) => findsFor(b, h) || []).forEach((k) => cacheImage(pictureOf(k, '').uri));
  }, [lesson]);

  const go = useCallback((to) => {
    const next = lesson.steps[to];
    setPicked(null);
    setAiming(null);
    setShowExtra(false);
    setChoosing(null);
    setAnswered(false);
    if (next.board) setBoard(next.board);
    setLine(next);
    setAt(to);
  }, [lesson]);

  const finish = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    setBusy(true);
    const firstTry = losses.current === 0;
    const before = await readDone(user.username);
    const done = afterLesson(lesson.id, before, firstTry);
    await saveDone(user.username, done).catch(() => {});
    if (live.current) setFinished({ text: finishText(lesson.id, before, done), unit: unitFinished(before, done) });
  }, [lesson, user.username]);

  // The board as this step began, for starting it again. It can come from an earlier step.
  const begun = useRef(lesson.steps[0].board);
  useEffect(() => { begun.current = board; }, [at]);

  const next = useCallback(() => (at + 1 < lesson.steps.length ? go(at + 1) : finish()), [at, lesson, go, finish]);

  // The finger and arrow, once the board has been drawn.
  const showGuide = useCallback(async () => {
    // Open the Extra Deck, drag the monster out, then tap the rest of its materials.
    if (step.with) {
      const to = step.with.length ? zoneOf(board.mine, step.with[0]) : board.mine.findIndex((m) => !m);
      const left = choosing && step.with.map((k) => zoneOf(board.mine, k)).find((z) => !choosing.zones.includes(z));
      if (choosing && left === undefined) return;
      const drag = showExtra && !choosing;
      const [r, a, b] = await Promise.all([measure(root.current), measure(drag ? cards.current[`extra-${step.card}`] : choosing ? zones.current[left] : extraPile.current), measure(zones.current[to])]);
      if (!live.current || !r || !a || !a.width || !b) return;
      setGuide(drag ? { k: step.card, from: middle(a, r), to: middle(b, r) } : { at: middle(a, r) });
      return;
    }
    if (['turn', 'effect', 'end', 'phase', 'draw'].includes(step.act) && !aiming) {
      const spot = step.act === 'turn' || step.act === 'effect' ? cards.current[`mine-${step.card}`] : step.act === 'draw' ? deck.current : endButton.current;
      const [r, box] = await Promise.all([measure(root.current), measure(spot)]);
      if (live.current && r && box && box.width) setGuide({ at: middle(box, r), twice: step.act === 'turn' });
      return;
    }
    if (aiming) {
      const aim = aiming.targets.find((t) => board[t.side][t.zone].k === step.target);
      const [r, box] = await Promise.all([measure(root.current), measure(aim && (aim.side === 'foe' ? foes : zones).current[aim.zone])]);
      if (live.current && r && box) setGuide({ at: middle(box, r) });
      return;
    }
    const from = step.act === 'attack' ? cards.current[`mine-${step.card}`] : cards.current[`hand-${step.card}`];
    const foe = board.foe.findIndex(Boolean);
    const empty = board.mine.findIndex((m, z) => !m && z === 2) >= 0 ? 2 : board.mine.findIndex((m) => !m);
    const to = step.act === 'attack' ? (foe < 0 ? side.current : foes.current[foe]) : isSpell(step.card) ? backs.current[board.back[2] ? board.back.findIndex((m) => !m) : 2] : zones.current[tributesFor(step.card) ? board.mine.findIndex(Boolean) : empty];
    const [r, a, b] = await Promise.all([measure(root.current), measure(from), measure(to)]);
    if (live.current && r && a && b && a.width) setGuide({ k: step.card, from: middle(a, r), to: middle(b, r) });
  }, [step, board, aiming, showExtra, choosing]);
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

  // A Spell or Trap being used, up close for a moment.
  const show = async (k) => {
    haptic('rigid');
    setShown(k);
    await wait(950);
    if (live.current) setShown(null);
  };

  // Vex's turn, one thing after another. Comes back with your answer to each: the zone of a Set card, or null.
  const vexMoves = async () => {
    const answers = [];
    let now = board, event = vexEvent(now);
    setLine({ who: 'vex', mood: 'smug', say: step.turn || (event && event.flipped ? 'My turn. Let’s see what you’re hiding.' : 'My turn.') });
    await wait(step.turn ? 2200 : 1100);
    while (event && now.you && now.vex && live.current) {
      const answer = await vexMove(now, event);
      if (!live.current) break;
      answers.push(answer);
      now = vexPlay(now, event, answer).board;
      event = vexEvent(now);
      if (event) { setBoard(now); await wait(500); }
    }
    return answers;
  };
  // He Summons, or turns over what he attacks and attacks it.
  const vexMove = async (board, event) => {
    if (event.type === 'cast') {
      setLine({ who: 'vex', mood: 'smug', say: `I activate ${CARDS[event.card].name}!` });
      await show(event.card);
      return null; // the board after it is set in vexMoves
    }
    if (event.type === 'summon' || event.flipped) {
      setBoard(during(board, event));
      if (event.type === 'summon') { haptic('light'); setLine({ who: 'vex', mood: 'smug', say: event.tribute ? `I Tribute ${CARDS[event.tribute].name} for ${CARDS[event.card].name}!` : `I Normal Summon ${CARDS[event.card].name}!` }); }
      await wait(event.type === 'summon' ? 1500 : 800);
    }
    const answers = answersTo(board, event);
    let answer = null;
    while (answers.length && live.current) {
      const what = event.type === 'summon' ? `Vex Summoned ${CARDS[event.card].name}`
        : `Vex attacks ${event.to === null ? 'you' : CARDS[board.mine[event.to].k].name} with ${CARDS[board.foe[event.from].k].name}`;
      const names = answers.map((z) => (z > 4 ? `Detach from ${CARDS[answerCard(board, z)].name}` : `Activate ${CARDS[answerCard(board, z)].name}`));
      const choice = await new Promise((resolve) => showMenu({ title: `${what}. Respond?`, options: [...names, 'Don’t respond'], cancelButtonIndex: names.length }, resolve));
      if (choice < names.length && !step.letIn) { answer = answers[choice]; break; }
      if (choice >= names.length && !step.answer) break;
      setLine({ who: 'juno', mood: 'hint', say: step.wrong });
      await wait(2200);
    }
    if (!live.current) return null;
    if (answer !== null) {
      await show(answerCard(board, answer));
      if (!live.current) return null;
      const after = during(board, event, answer);
      setBoard(after);
      await wait(600);
      if (event.type === 'summon' || answer > 4 || !after.foe[event.from]) return answer; // over, or negated
    }
    if (event.type === 'attack' && live.current) await fight('foe', event.from, zones.current[event.to === null ? 2 : event.to]);
    return answer;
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

  // Your answer to the last link: a link to add, or null. Undefined when you have nothing to answer with.
  const askReply = async (state, wanted) => {
    const { can, slow } = repliesOf(state);
    if (!can.length) return undefined;
    const need = speedOf(state.chain.at(-1).k);
    let note = null, tried = null;
    for (;;) {
      const words = note;
      const k = await new Promise((resolve) => setPrompt({ state, can, slow, note: words, onPick: resolve }));
      if (!live.current) return null;
      if (slow.includes(k)) {
        tried = k;
        note = `Too slow. ${CARDS[k].name} is Speed ${speedOf(k)}, and ${CARDS[state.chain.at(-1).k].name} is Speed ${need}.`;
      } else if (wanted !== undefined && k !== wanted) note = step.wrongReply;
      else if (step.tryFirst && tried !== step.tryFirst) note = `Try ${CARDS[step.tryFirst].name} first, and see what happens.`;
      else {
        setPrompt(null);
        return can.find((l) => l.k === k) || null;
      }
      haptic('warning');
    }
  };
  // A card or an attack that can be answered: the Chain is built, resolves backwards, and then an attack goes on.
  const chainMove = async (move) => {
    const planned = judge(step, board, { ...move, replies: step.respond || [] });
    if (planned.ok === false && !planned.stuck) {
      refusedAt(move.type === 'attack' ? null : `back-${move.zone}`);
      setLine({ who: 'juno', mood: 'hint', say: planned.say });
      return null;
    }
    setBusy(true);
    let state = openChain(board, move);
    const replies = [];
    setBoard(state.board);
    if (state.chain.length) await show(state.chain[0].k);
    while (live.current) {
      let made;
      if (askedNow(state) === 'vex') made = vexReply(state);
      else {
        made = await askReply(state, step.respond?.[replies.length]);
        if (made !== undefined) replies.push(made && made.k);
      }
      if (!made || !live.current) break;
      state = addLink(state, made);
      setBoard(state.board);
      await show(made.k);
    }
    const { chain } = state, done = [], negated = [];
    for (const { at, board: after, status, ...hurt } of resolveChain(state)) {
      if (!live.current) return null;
      const { name } = CARDS[chain[at].k];
      if (chain.length > 1) {
        const words = status === 'negated' ? `${name} was negated.` : status === 'nothing' ? `${name} has nothing to work on.` : `${name} resolves.`;
        setResolving({ chain, now: status === 'negated' ? null : at, done: [...done], negated: [...negated], words });
        await wait(1500);
        if (!live.current) return null;
      }
      setBoard(after);
      showHit(hurt);
      done.push(at);
      if (status === 'done' && chain[at].on !== null) negated.push(chain[at].on);
      await wait(chain.length > 1 || hurt.hurt ? 900 : 300);
    }
    if (!live.current) return null;
    setResolving(null);
    const verdict = judge(step, board, { ...move, replies });
    if (verdict.fought) {
      const foe = move.to === null ? null : verdict.fought.foe[move.to];
      if (foe && foe.pos === 'set') {
        setBoard({ ...verdict.fought, foe: verdict.fought.foe.map((m, z) => (z === move.to ? { ...m, pos: 'def' } : m)) });
        await wait(800);
        if (!live.current) return null;
      }
      await fight('mine', move.from, move.to === null ? side.current : foes.current[move.to]);
      if (!live.current) return null;
      setBoard(verdict.board);
      showHit(verdict);
      await wait(verdict.ok === null ? 500 : 1000);
    }
    return live.current ? verdict : null;
  };
  // Cards used in the middle of your attack, one at a time. Comes back with them, in order.
  const askTricks = async (move) => {
    const used = [];
    let now = board;
    while (live.current && tricksFor(now, move).length) {
      const can = tricksFor(now, move), mine = now.mine[move.from], his = move.to === null ? null : now.foe[move.to];
      const against = his && (his.pos === 'atk' ? atkOf(his) : CARDS[his.k].def);
      const title = `${CARDS[mine.k].name} attacks: ${atkOf(mine)}${his ? ` against ${his.pos === 'set' ? 'a face-down monster' : against}` : ''}. Use a card?`;
      const choice = await new Promise((resolve) => showMenu({ title, options: [...can.map((k) => `Use ${CARDS[k].name}`), used.length ? 'That’s all' : 'No card'], cancelButtonIndex: can.length }, resolve));
      if (!live.current) return null;
      const k = can[choice];
      if (step.use && (k ? !step.use.includes(k) : used.length < step.use.length)) {
        setLine({ who: 'juno', mood: 'hint', say: step.wrongUse });
        await wait(2200);
        continue;
      }
      if (!k) break;
      used.push(k);
      await show(k);
      if (!live.current) return null;
      now = withTrick(now, move, k);
      setBoard(now);
      await wait(700);
    }
    return used;
  };
  // What a step's move led to: the next step, another try, or nothing yet.
  const settle = (verdict, move) => {
    if (verdict.stuck) {
      losses.current += 1;
      const trapped = verdict.trapped !== undefined || (board.chains && verdict.lost);
      const [who, mood, say] = step.short && !trapped ? step.short : step.lose;
      setLine({ who, mood, say, retry: true });
      return; // still busy, until the board is reset
    }
    setBusy(false);
    if (verdict.ok) next();
    else if (move.type === 'end') setLine(vexSays(verdict));
    // It was asking for a target, and now it has one.
    else if (aiming) setLine({ who: 'juno', mood: 'calm', say: `Done. Vex has ${verdict.board.vex} Life Points left.` });
  };

  const tryMove = async (asked) => {
    setPicked(null);
    setAiming(null);
    if (board.chains && ['cast', 'activate', 'attack', 'answer'].includes(asked.type)) {
      const verdict = await chainMove(asked);
      if (verdict) settle(verdict, asked);
      return;
    }
    let move = asked;
    // What Vex does, and your answer to it, is part of ending the turn.
    if (move.type === 'end' && ['end', 'solve', 'survive'].includes(step.act) && !refuse(board, move)) {
      setBusy(true);
      move = { ...move, answers: await vexMoves() };
      if (!live.current) return;
    }
    const trickable = move.type === 'attack' && !refuse(board, move) && tricksFor(board, move).length > 0;
    // Whether the attack itself is right comes first, then the cards used in it.
    if (trickable && (step.act === 'solve' || judge(step, board, { ...move, tricks: step.use || [] }).ok !== false)) {
      setBusy(true);
      const tricks = await askTricks(move);
      if (!tricks || !live.current) return;
      move = { ...move, tricks };
    }
    const verdict = judge(step, board, move);
    if (verdict.ok === false && !verdict.stuck) {
      refusedAt(move.type === 'activate' || move.type === 'cast' ? `back-${move.zone}` : move.zone ?? null);
      setLine({ who: 'juno', mood: 'hint', say: verdict.say });
      return;
    }
    setBusy(true);
    if (verdict.refused) {
      refusedAt(move.type === 'activate' ? `back-${move.zone}` : move.zone ?? null);
      await wait(700);
    } else {
      if (verdict.trapped !== undefined) {
        // His Trap Hole: the monster arrives first.
        if (move.type === 'summon') { setBoard(play({ ...board, foeBack: board.foeBack.map(() => null) }, move).board); await wait(700); }
        if (live.current) await show(board.foeBack[verdict.trapped].k);
      }
      else if (move.type === 'attack' && !verdict.replay) {
        // What he hid is turned over before the fight.
        if (move.to !== null && board.foe[move.to].pos === 'set') {
          setBoard({ ...board, foe: board.foe.map((m, z) => (z === move.to ? { ...m, pos: 'def' } : m)) });
          await wait(800);
          if (!live.current) return;
        }
        await fight('mine', move.from, move.to === null ? side.current : foes.current[move.to]);
      }
      if (move.type === 'cast' || move.type === 'special') await show(move.card);
      if (move.type === 'activate') await show(board.back[move.zone].k);
      if (move.find && live.current) await show(move.find); // it has to be shown
      // Then what Polymerization made.
      const made = verdict.board.mine.find((m) => m && isExtra(m.k) && board.extra?.includes(m.k));
      if (live.current && made && move.type !== 'special') await show(made.k);
      if (!live.current) return;
      if (['turn', 'place', 'draw', 'next', 'discard', 'calloff'].includes(move.type)) haptic('light');
      setBoard(verdict.board);
      showHit(verdict);
      if (move.type === 'attack' || move.type === 'special' || (move.type !== 'end' && verdict.hurt)) await wait(verdict.ok === null ? 500 : 1000);
      if (move.type === 'end') await wait(1000);
    }
    if (live.current) settle(verdict, move);
  };

  // Vex uses a card by himself, once his line has been read.
  useEffect(() => {
    if (step.act !== 'answer') return undefined;
    setBusy(true);
    const timer = setTimeout(() => tryMove({ type: 'answer', card: step.card }), 1300);
    return () => clearTimeout(timer);
  }, [at]);

  const retry = () => {
    walls.current = 0;
    setAiming(null);
    setChoosing(null);
    setShowExtra(false);
    setBoard(begun.current);
    setPicked(null);
    setBusy(false);
    setLine(step.hint ? { who: 'juno', mood: 'hint', say: step.hint } : step);
  };

  const summonAt = async (k, zone) => {
    if (step.act !== 'solve' && step.act !== 'survive' && step.act !== 'summon' && step.act !== 'refused') return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    // Not allowed whichever way it's played: say so without asking how.
    const no = refuse(board, { type: 'summon', card: k, zone, how: 'atk' });
    if (no) {
      if (step.act === 'refused' && step.card !== k) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
      return tryMove({ type: 'summon', card: k, zone, how: 'atk' });
    }
    const tributes = tributeZones(board, k, zone).map((z) => CARDS[board.mine[z].k].name);
    const title = tributes.length ? `${CARDS[k].name}: Tribute ${tributes.join(' and ')}` : CARDS[k].name;
    return showMenu({ title, options: [tributes.length ? 'Tribute Summon' : 'Normal Summon', 'Set', 'Cancel'], cancelButtonIndex: 2 }, (i) => {
      if (i > 1 || !live.current) return undefined;
      const hits = i || refuse(board, { type: 'summon', card: k, zone, how: 'atk' }) ? [] : hitsFor(board, k, zone);
      if (hits.length > 1) {
        const names = hits.map(({ side, zone: z }) => { const m = board[side][z] || { k }; return m.pos === 'set' ? 'Face-down monster' : withAtk(m.k); });
        return showMenu({ title: `${CARDS[k].name}: destroy which monster?`, options: [...names, 'Cancel'], cancelButtonIndex: names.length }, (n) => {
          if (hits[n] && live.current) tryMove({ type: 'summon', card: k, zone, how: 'atk', hit: hits[n] });
        });
      }
      const calls = i ? [] : callsFor(board, k);
      if (!calls.length) return tryMove({ type: 'summon', card: k, zone, how: i ? 'set' : 'atk' });
      return showMenu({ title: `${CARDS[k].name}: Special Summon which monster?`, options: [...calls.map(withAtk), 'Nobody'], cancelButtonIndex: calls.length }, (n) => {
        if (live.current) tryMove({ type: 'summon', card: k, zone, how: 'atk', ...(calls[n] && { call: calls[n] }) });
      });
    });
  };
  // An Extra Deck monster dropped on one of your zones. An Xyz Monster goes on top of its first material.
  const specialAt = (k, zone) => {
    const here = board.mine[zone];
    if (!['special', 'solve', 'refused'].includes(step.act) || (step.card && k !== step.card)) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    if (CARDS[k].from === 'fusion' || (CARDS[k].from === 'xyz' && !here)) return tryMove({ type: 'special', card: k, zones: [], zone });
    return setChoosing({ card: k, zone, zones: here ? [zone] : [] });
  };
  const toggleMaterial = (z) => {
    haptic('light');
    setChoosing({ ...choosing, note: null, zones: choosing.zones.includes(z) ? choosing.zones.filter((at_) => at_ !== z) : [...choosing.zones, z] });
  };
  const summonChosen = () => {
    const { card, zone, zones: used } = choosing;
    const wrong = materialsWrong(board, card, used);
    // A step can ask for a Summon that doesn't work; otherwise the window says what's missing.
    if (wrong && !(step.act === 'refused' && used.length === step.with.length)) { haptic('warning'); setChoosing({ ...choosing, note: wrong }); return; }
    setChoosing(null);
    setShowExtra(false);
    tryMove({ type: 'special', card, zones: used, zone: board.mine[zone] && !used.includes(zone) ? used[0] : zone });
  };
  // Uses a Spell. When it could go on more than one card, that's asked first.
  const useSpell = (k, move) => {
    if (step.act === 'cast' && k !== step.card) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    if (k === 'poly' && !refuse(board, move)) {
      const made = fusionsFor(board);
      return showMenu({ title: 'Fusion Summon which monster?', options: [...made.map((m) => CARDS[m].name), 'Cancel'], cancelButtonIndex: made.length }, (i) => {
        if (i < made.length && live.current) tryMove({ ...move, target: null, fuse: made[i] });
      });
    }
    if (paysFor(board, k) && !refuse(board, move)) {
      const pays = paysFor(board, k);
      return showMenu({ title: `${CARDS[k].name}: discard which card?`, options: [...pays.map((c) => CARDS[c].name), 'Cancel'], cancelButtonIndex: pays.length }, (i) => {
        if (i < pays.length && live.current) tryMove({ ...move, target: null, pay: pays[i] });
      });
    }
    if (findsFor(board, k) && !refuse(board, move)) {
      const finds = findsFor(board, k);
      return showMenu({ title: `${CARDS[k].name}: add which card?`, options: [...finds.map(withAtk), 'Cancel'], cancelButtonIndex: finds.length }, (i) => {
        if (i < finds.length && live.current) tryMove({ ...move, target: null, find: finds[i] });
      });
    }
    const targets = aimsFor(board, k);
    if (refuse(board, move) || !targets || targets.length < 2) return tryMove({ ...move, target: targets ? targets[0] : null });
    setPicked(null);
    setAiming({ move, targets });
    return setLine({ who: 'juno', mood: 'hint', say: targets[0].side === 'foe' ? `Now tap the monster ${CARDS[k].name} should ${k === 'shrink' ? 'weaken' : 'destroy'}.` : `Now tap the monster ${CARDS[k].name} should go on.` });
  };
  // Uses a monster's effect. A Tribute is chosen first, and it can be the monster itself.
  const useMonster = (z) => {
    const { k } = board.mine[z], move = { type: 'effect', zone: z };
    if (step.act === 'effect' && k !== step.card) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    if (CARDS[k].use !== 'tribute' || refuse(board, move)) return tryMove(move);
    setPicked(null);
    setAiming({ move, targets: board.mine.map((m, zone) => (m ? { side: 'mine', zone } : null)).filter(Boolean) });
    return setLine({ who: 'juno', mood: 'hint', say: `Now tap the monster to Tribute. It can even be ${CARDS[k].name}.` });
  };
  const castAt = (k, zone) => {
    if (!['cast', 'place', 'solve', 'survive', 'refused'].includes(step.act)) return setLine({ who: 'juno', mood: 'hint', say: step.wrong });
    if (board.back[zone]) return tryMove({ type: 'place', card: k, zone });
    const choices = CARDS[k].sort === 'Trap' ? ['Set'] : ['Activate', 'Set'];
    return showMenu({ title: CARDS[k].name, options: [...choices, 'Cancel'], cancelButtonIndex: choices.length }, (i) => {
      if (!live.current || i >= choices.length) return;
      if (choices[i] === 'Set') tryMove({ type: 'place', card: k, zone });
      else useSpell(k, { type: 'cast', card: k, zone });
    });
  };
  const tapBack = (z) => {
    const m = board.back[z];
    if (aiming) return setAiming(null);
    if (m.on !== undefined) return setReading(m.k);
    return useSpell(m.k, { type: 'activate', zone: z });
  };
  // While a Spell waits for its target, a tap on a monster is the answer.
  const aimAt = (side_, zone) => {
    const target = aiming.targets.find((t) => t.side === side_ && t.zone === zone);
    if (target) tryMove({ ...aiming.move, target });
  };
  const isTarget = (side_, zone) => !!aiming && aiming.targets.some((t) => t.side === side_ && t.zone === zone);
  // at: the monster it was pointed at. Anywhere else on his side means the first one.
  const attackFrom = (from, at_ = -1) => {
    const foe = board.foe[at_] ? at_ : board.foe.findIndex(Boolean);
    return tryMove({ type: 'attack', from, to: foe < 0 ? null : foe });
  };

  // An attack that has to be chosen again.
  const askReplay = (z) => {
    const foe = board.foe.findIndex(Boolean);
    return showMenu({ title: `${CARDS[board.mine[z].k].name}: choose again`, options: [`Attack ${CARDS[board.foe[foe].k].name}`, 'Call off the attack'], cancelButtonIndex: 2 }, (i) => {
      if (live.current && i < 2) tryMove(i ? { type: 'calloff' } : { type: 'attack', from: z, to: foe });
    });
  };

  // Two quick taps turn a monster; one picks it to attack with.
  const tapMine = (z) => {
    if (step.act === 'read') return setReading(board.mine[z].k);
    if (choosing) return toggleMaterial(z);
    if (aiming) return aimAt('mine', z);
    if (board.replay === z) return askReplay(z);
    if (picked && picked.hand && !isSpell(picked.hand) && tributesFor(picked.hand)) return summonAt(picked.hand, z);
    const now = Date.now(), again = board.positions && lastTap.current.zone === z && now - lastTap.current.time < 450;
    lastTap.current = { zone: again ? null : z, time: now };
    if (again) return tryMove({ type: 'turn', zone: z });
    const { k, pos } = board.mine[z];
    if (CARDS[k].use && pos !== 'set' && ['effect', 'solve', 'refused'].includes(step.act)) {
      return showMenu({ title: CARDS[k].name, options: ['Use Effect', 'Attack', 'Cancel'], cancelButtonIndex: 2 }, (i) => {
        if (!live.current || i > 1) return;
        if (i) setPicked({ mine: z });
        else useMonster(z);
      });
    }
    return setPicked(picked && picked.mine === z ? null : { mine: z });
  };

  const dropHand = async (k, x, y) => {
    if (isSpell(k)) {
      const rows = await Promise.all(backs.current.map(measure));
      const to = rows.findIndex((box) => holds(box, x, y));
      if (to >= 0) castAt(k, to);
      else setLine({ who: 'juno', mood: 'hint', say: 'Drop it on one of your Spell & Trap Zones, the row behind your monsters.' });
      return;
    }
    const boxes = await Promise.all(zones.current.map(measure));
    const zone = boxes.findIndex((box) => holds(box, x, y));
    if (zone >= 0) summonAt(k, zone);
    else setLine({ who: 'juno', mood: 'hint', say: 'Drop it on one of your Monster Zones.' });
  };
  const dropExtra = async (k, x, y) => {
    const boxes = await Promise.all(zones.current.map(measure));
    const zone = boxes.findIndex((box) => holds(box, x, y));
    if (zone >= 0) specialAt(k, zone);
    else setLine({ who: 'juno', mood: 'hint', say: 'Drop it on one of your Monster Zones.' });
  };
  const dropMine = async (from, x, y) => {
    if (choosing) return;
    const [his, ...boxes] = await Promise.all([side.current, ...foes.current].map(measure));
    if (holds(his, x, y, 24)) attackFrom(from, boxes.findIndex((box) => holds(box, x, y)));
    else setLine({ who: 'juno', mood: 'hint', say: 'Drag it up to Vex’s side to attack.' });
  };
  const tapHand = (k) => {
    if (step.act === 'pick') {
      if (k !== step.card) { haptic('warning'); return setLine({ who: 'juno', mood: 'hint', say: step.wrong }); }
      haptic('light');
      return next();
    }
    if (step.act === 'discard') return tryMove({ type: 'discard', card: k });
    if (step.act === 'read') return setReading(k); // a tap reads it too: the point is to look
    setAiming(null);
    return setPicked(picked && picked.hand === k ? null : { hand: k });
  };
  const closeReading = () => {
    const k = reading;
    setReading(null);
    if (step.act !== 'read') return;
    if (k === step.card) next();
    else setLine({ who: 'juno', mood: 'hint', say: step.wrong });
  };
  const answer = () => { setAnswered(true); setLine({ who: step.who, mood: step.who === 'vex' ? 'shock' : 'joy', say: asked.why }); };

  const { height } = windowSize();
  const small = board.spells;
  const tile = lessonTile(small);
  const cardHeight = tile.height - 6;
  const onField = { width: cardHeight * CARD_ASPECT, height: cardHeight };
  const handHeight = Math.min(118, height * 0.135);
  // A big hand gets smaller cards.
  const handGap = board.hand.length > 4 ? 6 : 12;
  const handWidth = Math.min(handHeight * CARD_ASPECT, (windowSize().width - 24) / Math.max(1, board.hand.length) - handGap);
  const inHand = { width: handWidth, height: handWidth / CARD_ASPECT };
  // The button goes to the next phase, then ends the turn.
  const following = board.phase && nextPhase(board);
  // The hand card being played, and whether it goes on top of a monster it Tributes.
  const playing = liftedHand || (picked && picked.hand) || (step.guide && !aiming && (['summon', 'cast', 'place'].includes(step.act) || (step.act === 'refused' && board.hand.includes(step.card))) && step.card);
  const spell = !!playing && isSpell(playing);
  const tributing = !!playing && !spell && tributesFor(playing) > 0 && tributesFor(playing) <= board.mine.filter(Boolean).length;
  const handRow = !!step.act && !busy && (lifted === 'hand' || (picked && picked.hand) || (step.guide && !aiming && ['summon', 'refused', 'cast', 'place'].includes(step.act)));
  // Where the Extra Deck card being dragged can go: an Xyz Monster only on top of a monster.
  const extraTo = (m) => lifted === 'extra' && (CARDS[liftedHand]?.from !== 'xyz' || !!m);
  const pile = board.extra || [];
  const extraWidth = Math.min((handHeight - 14) * CARD_ASPECT, (windowSize().width - 48) / Math.max(1, pile.length) - 10);
  const sideOpen = !!step.act && !busy && (lifted === 'mine' || (picked && board.mine[picked.mine]?.pos === 'atk') || (step.guide && step.act === 'attack'));
  const dim = (part) => (step.lit && step.lit !== part ? { opacity: 0.35 } : null);
  const progress = finished ? 1 : at / lesson.steps.length;
  const onNext = line.retry ? retry : !step.act && (!question || answered) ? next : null;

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
          {(step.act === 'solve' || step.act === 'survive') && !finished ? (
            <TouchableOpacity onPress={() => { losses.current += 1; retry(); }} disabled={busy} style={styles.close} accessibilityRole="button" accessibilityLabel="Start the board again">
              <Icon name="rotate-ccw" size={22} color={colors.text} />
            </TouchableOpacity>
          ) : <View style={{ width: 16 }} />}
        </View>

        {onNext && !finished ? <TapAnywhere speech={speech} /> : null}
        {question ? (
          <>
            <Text style={styles.lessonTitle}>{lesson.title}</Text>
            <View style={styles.talkTop}><Speech ref={speech} line={said} onNext={onNext} reduce={reduce} /></View>
            {step.deal ? <Deal key={at} deal={step.deal} onRight={answer} onWrong={(say) => setLine({ who: 'juno', mood: 'hint', say })} /> : null}
            {step.trim ? <Trim key={at} trim={step.trim} onRight={answer} onSay={(mood, say) => setLine({ who: 'juno', mood, say })} onRead={setReading} /> : null}
            {step.ask || step.order ? <Question key={at} step={step} onRight={answer} onWrong={() => setLine({ who: 'juno', mood: 'hint', say: step.order ? 'Not that one yet. What has to come first?' : 'Not quite. Have another look.' })} /> : null}
          </>
        ) : (
          <>
            <View style={dim('vex')}><LifePoints name="Vex" points={board.vex} foe extra={board.foeHand ? `${board.foeHand} card${board.foeHand > 1 ? 's' : ''} in hand` : undefined} /></View>
            <View ref={side} collapsable={false} style={[styles.side, small && styles.sideSmall, sideOpen && styles.sideOpen, { zIndex: fighting && fighting.startsWith('foe') ? 5 : 1 }, dim('foe')]}
              onStartShouldSetResponder={() => free && !!picked && picked.mine !== undefined} onResponderRelease={() => attackFrom(picked.mine)}>
              {sideOpen ? <Text style={styles.drop}>Drop to attack</Text> : null}
              {small ? (
                <View style={styles.row}>
                  {board.foeBack.map((m, z) => (
                    <Zone key={z} small>
                      {m ? <View style={styles.onZone}><LessonCard k={m.k} {...onField} faceDown={!m.up} label={m.up ? `Vex’s ${CARDS[m.k].name}` : m.seen ? `Vex’s face-down ${CARDS[m.k].name}` : 'Vex’s face-down card'} badge={m.up ? undefined : m.seen ? 'Seen' : 'Set'} onTap={() => (free && picked && picked.mine !== undefined ? attackFrom(picked.mine) : (m.up || m.seen) && setReading(m.k))} onDrop={() => {}} /></View> : null}
                    </Zone>
                  ))}
                </View>
              ) : null}
              <View style={styles.row}>
                {board.foe.map((m, z) => (
                  <Zone key={z} small={small} ref={(r) => { foes.current[z] = r; }} open={isTarget('foe', z)} label={m ? (m.pos === 'set' ? 'Vex’s face-down monster' : `Vex’s ${CARDS[m.k].name}`) : undefined}>
                    {m ? <View style={styles.onZone}><LessonCard k={m.k} {...onField} faceDown={m.pos === 'set'} label={m.pos === 'set' ? 'Vex’s face-down monster' : undefined} atk={m.pos === 'set' ? undefined : atkOf(m)} turned={m.pos !== 'atk'} badge={badgeOf(m, board.positions)} move={fighting === `foe-${z}` ? lunge : null} onHold={() => m.pos !== 'set' && setReading(m.k)}
                      onTap={() => (free && aiming ? aimAt('foe', z) : free && picked && picked.mine !== undefined ? attackFrom(picked.mine, z) : m.pos !== 'set' && setReading(m.k))} onDrop={() => {}} /></View> : null}
                  </Zone>
                ))}
              </View>
            </View>
            {/* Under the words. */}
            {guide && guide.to ? <Arrow {...guide} /> : null}
            <View style={styles.talk}><Speech ref={speech} line={said} onNext={onNext} reduce={reduce} compact={small || height < 740} /></View>
            <View style={[styles.row, { zIndex: lifted === 'mine' || (fighting && fighting.startsWith('mine')) ? 5 : 1 }, dim('mine')]}>
              {board.mine.map((m, z) => (
                <View key={z} style={{ zIndex: lifted === 'mine' || fighting === `mine-${z}` ? 5 : 1 }}>
                  <Zone small={small} ref={(r) => { zones.current[z] = r; }} open={isTarget('mine', z) || extraTo(m) || (!!choosing && !!m) || (!!handRow && !spell && (tributing ? !!m : !m))} bad={bad === z} label={`Monster Zone ${z + 1}`}
                    onPress={!m && free && picked && picked.hand && !isSpell(picked.hand) ? () => summonAt(picked.hand, z) : undefined}>
                    {m ? (
                      <View style={styles.onZone}>
                        <LessonCard ref={(r) => { cards.current[`mine-${m.k}`] = r; }} k={m.k} {...onField} faceDown={m.pos === 'set'} atk={m.pos === 'set' ? undefined : atkOf(m)} turned={m.pos !== 'atk'} badge={choosing && choosing.zones.includes(z) ? 'Chosen' : badgeOf(m, board.positions)}
                          move={fighting === `mine-${z}` ? lunge : null} picked={choosing ? choosing.zones.includes(z) : !!picked && picked.mine === z} under={m.under?.length} disabled={!free}
                          onLift={(up) => setLifted(up ? 'mine' : null)} onDrop={(x, y) => dropMine(z, x, y)} onHold={() => setReading(m.k)}
                          onTurn={board.positions ? () => tryMove({ type: 'turn', zone: z }) : undefined} onTap={() => tapMine(z)} />
                      </View>
                    ) : null}
                  </Zone>
                </View>
              ))}
            </View>
            {small ? (
              <View style={[styles.row, dim('back')]}>
                {board.back.map((m, z) => (
                  <Zone key={z} small ref={(r) => { backs.current[z] = r; }} open={!!handRow && spell && !m} bad={bad === `back-${z}`} label={`Spell and Trap Zone ${z + 1}`}
                    onPress={!m && free && picked && picked.hand && isSpell(picked.hand) ? () => castAt(picked.hand, z) : undefined}>
                    {m ? (
                      <View style={styles.onZone}>
                        <LessonCard k={m.k} {...onField} faceDown={m.on === undefined && !m.up} badge={m.up ? undefined : m.on === undefined ? 'Set' : 'Equipped'} disabled={!free} onTap={() => tapBack(z)} onHold={() => setReading(m.k)} onDrop={() => {}} />
                      </View>
                    ) : null}
                  </Zone>
                ))}
                {board.extra && board.extra.length ? (
                  <View style={[styles.deck, { right: undefined, left: 8, top: tile.inset }]}>
                    <DeckPile ref={extraPile} name="Extra Deck" count={board.extra.length} open={showExtra} width={tile.width - 4} height={tile.height - 4} disabled={!free || !!choosing} onPress={() => { haptic('light'); setPicked(null); setShowExtra(!showExtra); }} />
                  </View>
                ) : null}
                {board.phase ? (
                  <View style={[styles.deck, { top: tile.inset }]}>
                    {board.deck.length ? <DeckPile ref={deck} count={board.deck.length} width={tile.width - 4} height={tile.height - 4} disabled={!free} onPress={() => tryMove({ type: 'draw' })} /> : null}
                  </View>
                ) : null}
              </View>
            ) : null}
            <View style={[styles.you, small && { marginTop: 6 }, dim('you')]}>
              <View style={{ flex: 1 }}><LifePoints name={step.act === 'solve' && board.turns ? `Turn ${Math.min(board.turn, board.turns)} of ${board.turns}` : 'You'} points={board.you} /></View>
              {following || board.turns ? (
                <TouchableOpacity ref={endButton} onPress={() => tryMove({ type: following ? 'next' : 'end' })} disabled={!free} style={[styles.end, board.phase && { width: 134, paddingHorizontal: 4 }, !free && styles.endOff]} accessibilityRole="button" accessibilityLabel={following ? `Go to ${PHASE_NAME[following]}` : 'End turn'} accessibilityState={{ disabled: !free }}>
                  <Text style={styles.endText}>{following ? PHASE_NAME[following] : 'End turn'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {board.phase ? <View style={dim('you')}><PhaseBar phase={board.phase} first={board.first && board.turn === 1} off={busy && board.phase === 'end'} /></View> : null}
            <View style={[styles.hand, { height: handHeight + 16, gap: handGap, zIndex: lifted === 'hand' || lifted === 'extra' ? 6 : 1 }, dim('hand')]}>
              {showExtra ? (
                <View style={styles.extraRow}>
                  <Text style={styles.extraTitle}>Extra Deck</Text>
                  {pile.map((k) => (
                    <LessonCard key={k} ref={(r) => { cards.current[`extra-${k}`] = r; }} k={k} width={extraWidth} height={extraWidth / CARD_ASPECT} disabled={!free || !!choosing}
                      onLift={(up) => { setLifted(up ? 'extra' : null); setLiftedHand(up ? k : null); }} onDrop={(x, y) => dropExtra(k, x, y)} onTap={() => setReading(k)} onHold={() => setReading(k)} />
                  ))}
                </View>
              ) : board.hand.map((k) => (
                <LessonCard key={k} ref={(r) => { cards.current[`hand-${k}`] = r; }} k={k} {...inHand} picked={!!picked && picked.hand === k} disabled={!free}
                  onLift={(up) => { setLifted(up ? 'hand' : null); setLiftedHand(up ? k : null); }} onDrop={(x, y) => dropHand(k, x, y)} onTap={() => tapHand(k)} onHold={() => setReading(k)} />
              ))}
            </View>
          </>
        )}
      </SafeAreaView>
      {guide && !question ? (guide.to ? <Finger {...guide} reduce={reduce} /> : <TapFinger {...guide} reduce={reduce} />) : null}
      <HitNumber hit={hit} />
      {choosing ? <MaterialPicker card={choosing.card} chosen={choosing.zones.map((z) => board.mine[z].k)} note={choosing.note} onSummon={summonChosen} onCancel={() => setChoosing(null)} /> : null}
      {resolving ? <ChainResolving {...resolving} /> : null}
      {prompt ? <ReplyPrompt {...prompt} /> : null}
      <UsedCard k={shown} />
      {reading ? <Reading k={reading} onClose={closeReading} /> : null}
      {finished ? (
        <View style={styles.cover} accessibilityViewIsModal>
          <DuelWindow style={styles.window}>
            <Image source={lesson.final ? PORTRAITS.vex.respect : PORTRAITS.juno.joy} style={styles.finishPicture} />
            <Text style={type.heading}>{lesson.final ? lesson.title : 'Lesson complete'}</Text>
            <Text style={styles.finishText}>{finished.text}</Text>
            <UnitBadge unit={finished.unit} />
            {/* Back to the tree, which shows what this unlocked. */}
            <AppButton title="Continue" onPress={() => navigation.goBack()} style={styles.finishButton} />
          </DuelWindow>
        </View>
      ) : null}
    </View>
  );
}

export default connect(({ user }) => ({ user }))(LessonPage);

const styles = { ...boardStyles, ...StyleSheet.create({
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: palette.base, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: palette.cyan },
  lessonTitle: { ...StyleSheet.flatten(type.heading), marginTop: 10 },
  talkTop: { marginTop: 18, marginBottom: 14 },
  match: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 22, marginBottom: 12 },
  matchSide: { alignItems: 'center', gap: 8, minWidth: 110 },
  matchTitle: { fontSize: 15, fontWeight: '700', color: palette.text },
  versus: { ...StyleSheet.flatten(type.section) },
  options: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.zoneLine, borderRadius: 6 },
  optionRight: { backgroundColor: colors.accent, borderColor: colors.accent },
  optionOut: { borderColor: colors.danger, opacity: 0.7 },
  optionText: { flex: 1, fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.text },
  extraRow: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 12, paddingTop: 20, paddingBottom: 6, borderWidth: 1.5, borderColor: palette.cyan, borderRadius: 8, backgroundColor: 'rgba(4, 8, 20, 0.6)' },
  extraTitle: { position: 'absolute', left: 0, right: 0, top: 2, textAlign: 'center', fontSize: 13, fontWeight: '800', color: palette.text },
  place: { fontSize: 19, fontWeight: '900', color: colors.onAccent },
}) };
