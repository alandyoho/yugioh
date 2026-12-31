import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import AppButton from './ui/AppButton';
import { showMenu } from './components/duelAlert';
import { colors, type } from './ui/theme';
import { DuelWindow, haptic, MazeBackdrop, palette, terminalText } from './ui/terminal';
import { badgeOf, boardStyles, HitNumber, LifePoints, Reading, UsedCard, useFight } from './tutorial/Board';
import { answersFor, hintFor, newDuel, START_POINTS, take, vexAnswer, vexMove, VEX_DECK, viewOf, YOUR_DECK } from './tutorial/duel';
import { atkOf, CARDS, HAND_LIMIT, isSpell, nextPhase, reasonFor, refuse, targetsFor, tributesFor, tributeZones } from './tutorial/engine';
import { afterLesson, finishText, unitFinished } from './tutorial/lessons';
import { UnitBadge } from './components/Badge';
import { DeckPile, holds, LessonCard, lessonTile, measure, PHASE_NAME, PhaseBar, pictureOf, Zone } from './tutorial/Pieces';
import { readDone, saveDone } from './tutorial/progress';
import Speech, { TapAnywhere, PORTRAITS } from './tutorial/Speech';
import { cacheImage } from './utils/cardImages';
import { CARD_ASPECT } from './utils/cardSize';
import { shown as nameOf } from './utils/playerNames';
import { windowSize } from './utils/screenSize';
import useReduceMotion from './utils/useReduceMotion';

// The tutorial's full duel against Vex. tutorial/duel.js has the turns, his decisions and the hints.
const ID = 'first-duel';
const HINTS = 3;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const any = (lines) => lines[Math.floor(Math.random() * lines.length)];
const vex = (mood, say) => ({ who: 'vex', mood, say });
const juno = (mood, say) => ({ who: 'juno', mood, say });
const cards = (n) => `${n} ${n === 1 ? 'card' : 'cards'}`;

const START = [
  vex('smug', 'No puzzle this time. No answer. Just you and me.'),
  juno('calm', `You each have a 40-card Deck and ${START_POINTS} Life Points. Most duels start at 8000, so this one’s quicker.`),
  juno('hint', `I’ll stay quiet unless you ask. You can tap Hint ${HINTS} times.`),
];
const SAYS = {
  hurt: ['Ow!', 'That one was free.', 'Lucky.', 'I felt that.'],
  trap: ['Where did THAT come from?', 'Nobody told me about that card!', 'A Trap? Again?'],
  lostOne: ['I liked that one.', 'Plenty more where that came from.', 'Hey!'],
  hits: ['Right through!', 'That’s got to sting.', 'Too easy.'],
  bounced: ['...it was hiding THAT?', 'Ow! My own attack!'],
  sets: ['One face-down. Don’t think about it too hard.', 'This one’s a surprise.'],
};

const fresh = () => newDuel();

function TutorialDuelPage({ navigation, user }) {
  const reduce = useReduceMotion();
  const [duel, setDuel] = useState(fresh);
  const now = useRef(duel); // the duel as it is, for the moves that take a while to play out
  const [intro, setIntro] = useState(0); // which opening line, or null once the duel is on
  const [line, setLine] = useState(START[0]);
  const [picked, setPicked] = useState(null); // { hand: k, at: place in the hand } or { mine: zone }
  const [lifted, setLifted] = useState(null); // 'hand' or 'mine', while a card is dragged
  const [liftedHand, setLiftedHand] = useState(null);
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(null);
  const [aiming, setAiming] = useState(null); // { move, targets }: a Spell waiting for its target
  const [shown, setShown] = useState(null);
  const [hints, setHints] = useState(HINTS);
  const [finished, setFinished] = useState(null);
  const lastTap = useRef({ zone: null, time: 0 });
  const live = useRef(true);
  const side = useRef(null), zones = useRef([]), foes = useRef([]), backs = useRef([]);
  const { lunge, fighting, fight, hit, showHit } = useFight({ reduce, live, zones, foes });
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  // Spells and Traps are shown large the moment they're used, so their pictures are fetched first.
  useEffect(() => { for (const k of new Set([...YOUR_DECK, ...VEX_DECK])) if (isSpell(k)) cacheImage(pictureOf(k, '').uri); }, []);

  const yours = duel.who === 'you' && !duel.over && intro === null;
  const free = yours && !busy && !reading;
  const put = (next) => { now.current = next; setDuel(next); };
  const show = async (k) => {
    haptic('rigid');
    setShown(k);
    await wait(950);
    if (live.current) setShown(null);
  };
  // A face-down monster is turned over before it's fought.
  const reveal = async (d, row, zone) => {
    if (zone === null || d[row][zone].pos !== 'set') return;
    setDuel({ ...d, [row]: d[row].map((m, z) => (z === zone ? { ...m, pos: 'def' } : m)) });
    await wait(800);
  };

  const finish = async ({ won, why }) => {
    setBusy(true);
    await wait(900);
    let unit = null;
    let text = why === 'deck' ? 'You had to draw, and your Deck was empty.' : 'Your Life Points reached 0.';
    if (won) {
      const before = await readDone(user.username);
      const done = afterLesson(ID, before, false);
      await saveDone(user.username, done).catch(() => {});
      unit = unitFinished(before, done);
      text = `${finishText(ID, before, done)}${why === 'deck' ? ' His Deck ran out.' : ''}`;
    }
    if (live.current) { haptic(won ? 'rigid' : 'warning'); setFinished({ won, text, unit }); }
  };

  const yourTurn = () => {
    let d = now.current;
    if (d.turn === 1) {
      // No draw and no attack for whoever goes first.
      while (d.phase !== 'main1') d = take(d, { type: 'next' }).duel;
      put(d);
      setLine(juno('calm', 'You go first, so you don’t draw, and you can’t attack yet.'));
    } else setLine(juno('calm', 'Your turn. Tap your Deck to draw.'));
    setBusy(false);
  };

  // What you answer Vex's move with: the zone of a Set card, or null.
  const ask = async (d, move) => {
    const answers = answersFor(d, move);
    if (!answers.length) return null;
    const what = move.type !== 'attack' ? `Vex Summoned ${CARDS[move.card || d.foe[move.zone].k].name}`
      : `Vex attacks ${move.to === null ? 'you' : CARDS[d.mine[move.to].k].name} with ${CARDS[d.foe[move.from].k].name}`;
    const names = answers.map((z) => `Activate ${CARDS[d.back[z].k].name}`);
    const choice = await new Promise((resolve) => showMenu({ title: `${what}. Respond?`, options: [...names, 'Don’t respond'], cancelButtonIndex: names.length }, resolve));
    return choice < names.length ? answers[choice] : null;
  };

  const vexTurn = async () => {
    setBusy(true);
    setPicked(null);
    setAiming(null);
    setLine(vex('smug', 'My turn.'));
    await wait(900);
    while (live.current && now.current.who === 'vex' && !now.current.over) {
      const d = now.current, move = vexMove(viewOf(d, 'vex'));
      const calm = take(d, move).duel; // the board if you don't answer
      if (['draw', 'next', 'end'].includes(move.type)) {
        put(calm);
        await wait(move.type === 'draw' ? 500 : 120);
        continue;
      }
      if (move.type === 'attack') {
        const me = CARDS[d.foe[move.from].k].name, it = move.to === null ? null : d.mine[move.to];
        setLine(vex('smug', !it ? `${me}, attack directly!` : it.pos === 'set' ? 'Let’s see what you’re hiding.' : `${me} attacks ${CARDS[it.k].name}!`));
        await wait(800);
        if (live.current) await reveal(d, 'mine', move.to);
      } else if (move.type === 'cast') {
        setLine(vex('smug', `I activate ${CARDS[move.card].name}!`));
        await show(move.card);
        put(calm);
      } else {
        const tributes = move.type === 'summon' ? tributeZones({ mine: d.foe }, move.card, move.zone).map((z) => CARDS[d.foe[z].k].name) : [];
        put(calm);
        haptic('light');
        setLine(vex('smug', move.type === 'discard' ? 'Too many cards. What a problem to have.'
          : move.type === 'place' ? any(SAYS.sets)
            : move.type === 'turn' ? `${CARDS[calm.foe[move.zone].k].name}, time to attack.`
              : move.how === 'set' ? 'I Set a monster.'
                : tributes.length ? `I Tribute ${tributes.join(' and ')} for ${CARDS[move.card].name}!` : `I Normal Summon ${CARDS[move.card].name}!`));
        await wait(tributes.length ? 1700 : 1200);
      }
      if (!live.current) return;
      const answer = await ask(d, move);
      if (!live.current) return;
      const result = answer === null ? take(d, move) : take(d, move, answer);
      if (result.used) await show(result.used);
      if (live.current && move.type === 'attack' && result.used !== 'armor') await fight('foe', move.from, zones.current[move.to ?? 2]);
      if (!live.current) return;
      put(result.duel);
      showHit(result);
      if (result.used && result.used !== 'rush') setLine(vex('shock', any(SAYS.trap)));
      else if (result.hurt === 'vex') setLine(vex('shock', any(move.type === 'attack' ? SAYS.bounced : SAYS.hurt)));
      else if (result.hurt === 'you') setLine(vex('smug', any(SAYS.hits)));
      if (result.used || move.type !== 'place') await wait(result.hurt || result.used ? 1300 : 500);
    }
    if (!live.current) return;
    if (now.current.over) finish(now.current.over);
    else yourTurn();
  };

  const refusedAt = (zone) => {
    haptic('warning');
    setBad(zone);
    setTimeout(() => live.current && setBad(null), 700);
  };

  const endTurn = () => {
    let d = now.current;
    if (d.phase !== 'end') d = take(d, { type: 'next' }).duel;
    put(take(d, { type: 'end' }).duel);
    haptic('light');
    if (now.current.over) finish(now.current.over);
    else vexTurn();
  };

  const tryMove = async (move) => {
    const d = now.current;
    setPicked(null);
    setAiming(null);
    const no = refuse(d, move);
    if (no) {
      refusedAt(['activate', 'cast', 'place'].includes(move.type) ? `back-${move.zone}` : move.zone ?? move.from ?? null);
      setLine(juno('hint', reasonFor(d, move, no)));
      return;
    }
    setBusy(true);
    const answer = vexAnswer(d, move), result = take(d, move, answer);
    if (move.type === 'attack') await reveal(d, 'foe', move.to);
    if (move.type === 'cast') await show(move.card);
    if (move.type === 'activate') await show(d.back[move.zone].k);
    if (!live.current) return;
    if (result.used) {
      // His Trap answers a Summon that's already on the field.
      if (move.type !== 'attack') { put(take(d, move).duel); await wait(700); }
      if (live.current) setLine(vex('smug', `Not so fast. ${CARDS[result.used].name}!`));
      await show(result.used);
    }
    if (live.current && move.type === 'attack' && result.used !== 'armor') await fight('mine', move.from, move.to === null ? side.current : foes.current[move.to]);
    if (!live.current) return;
    if (!['attack', 'cast', 'activate'].includes(move.type)) haptic('light');
    put(result.duel);
    showHit(result);
    if (result.hurt === 'vex') setLine(vex('shock', any(SAYS.hurt)));
    else if (result.hurt === 'you' && !result.used) setLine(vex('smug', any(SAYS.hits)));
    else if (result.beat) setLine(vex('shock', any(SAYS.lostOne)));
    if (move.type === 'attack' || result.hurt) await wait(600);
    if (!live.current) return;
    if (result.duel.over) { finish(result.duel.over); return; }
    if (move.type === 'draw') {
      await wait(450);
      if (!live.current) return;
      let next = now.current;
      while (next.phase !== 'main1') next = take(next, { type: 'next' }).duel;
      put(next);
      setLine(juno('calm', `You drew ${CARDS[result.duel.hand[result.duel.hand.length - 1]].name}.`));
    }
    const { phase, hand } = now.current;
    if (phase === 'end') {
      if (hand.length <= HAND_LIMIT) { endTurn(); return; }
      setLine(juno('calm', `You have ${cards(hand.length)}, and you can only keep ${HAND_LIMIT}. Tap one to discard it.`));
    }
    setBusy(false);
  };

  const following = nextPhase(duel);
  const ends = duel.phase === 'end' || (following === 'end' && duel.hand.length <= HAND_LIMIT);
  const press = () => (ends && !refuse(duel, duel.phase === 'end' ? { type: 'end' } : { type: 'next' }) ? endTurn() : tryMove({ type: duel.phase === 'end' ? 'end' : 'next' }));

  const speech = useRef(null);
  const onNext = intro === null ? null : () => {
    if (intro + 1 < START.length) { setLine(START[intro + 1]); setIntro(intro + 1); return; }
    setIntro(null);
    if (now.current.who === 'you') yourTurn();
    else vexTurn();
  };
  const hint = () => {
    const { say } = hintFor(now.current);
    haptic('light');
    setHints(hints - 1);
    setLine(juno('hint', say));
  };
  const again = () => {
    put(fresh());
    setFinished(null);
    setHints(HINTS);
    setPicked(null);
    setAiming(null);
    setBusy(false);
    setIntro(START.length - 1);
    setLine(vex('smug', 'Shuffle up.'));
  };
  const leave = () => {
    if (finished || intro !== null) { navigation.goBack(); return; }
    showMenu({ title: 'Leave this duel?', message: 'It won’t be saved.', options: ['Leave', 'Keep playing'], cancelButtonIndex: 1, destructiveButtonIndex: 0 }, (i) => { if (!i && live.current) navigation.goBack(); });
  };

  const summonAt = (k, zone) => {
    if (refuse(duel, { type: 'summon', card: k, zone, how: 'atk' })) return tryMove({ type: 'summon', card: k, zone, how: 'atk' });
    const tributes = tributeZones(duel, k, zone).map((z) => CARDS[duel.mine[z].k].name);
    const title = tributes.length ? `${CARDS[k].name}: Tribute ${tributes.join(' and ')}` : CARDS[k].name;
    return showMenu({ title, options: [tributes.length ? 'Tribute Summon' : 'Normal Summon', 'Set', 'Cancel'], cancelButtonIndex: 2 }, (i) => {
      if (i < 2 && live.current) tryMove({ type: 'summon', card: k, zone, how: i ? 'set' : 'atk' });
    });
  };
  // Uses a Spell. When it could go on more than one card, that's asked first.
  const useSpell = (k, move) => {
    const targets = targetsFor(duel, k);
    if (refuse(duel, move) || !targets || targets.length < 2) return tryMove({ ...move, target: targets ? targets[0] : null });
    setPicked(null);
    setAiming({ move, targets });
    return setLine(juno('hint', `Tap the card ${CARDS[k].name} should be used on.`));
  };
  const castAt = (k, zone) => {
    if (duel.back[zone]) return tryMove({ type: 'place', card: k, zone });
    const choices = CARDS[k].sort === 'Trap' ? ['Set'] : ['Activate', 'Set'];
    return showMenu({ title: CARDS[k].name, options: [...choices, 'Cancel'], cancelButtonIndex: choices.length }, (i) => {
      if (!live.current || i >= choices.length) return;
      if (choices[i] === 'Set') tryMove({ type: 'place', card: k, zone });
      else useSpell(k, { type: 'cast', card: k, zone });
    });
  };
  const isTarget = (row, zone) => !!aiming && aiming.targets.some((t) => t.side === row && t.zone === zone);
  const aimAt = (row, zone) => {
    const target = aiming.targets.find((t) => t.side === row && t.zone === zone);
    if (target) tryMove({ ...aiming.move, target });
    else setAiming(null);
  };
  // to: the monster it was dropped on, if any. With only one, anywhere on his side will do.
  const attackWith = (from, to = -1) => {
    const there = duel.foe.map((m, z) => (m ? z : -1)).filter((z) => z >= 0);
    if (to < 0 && there.length > 1) { setLine(juno('hint', 'He has more than one monster. Choose which one to attack.')); return; }
    tryMove({ type: 'attack', from, to: to >= 0 ? to : there.length ? there[0] : null });
  };
  // Two quick taps turn a monster; one picks it to attack with.
  const tapMine = (z) => {
    if (aiming) return aimAt('mine', z);
    if (picked && picked.hand && !isSpell(picked.hand) && tributesFor(picked.hand)) return summonAt(picked.hand, z);
    const time = Date.now(), twice = lastTap.current.zone === z && time - lastTap.current.time < 450;
    lastTap.current = { zone: twice ? null : z, time };
    if (twice) return tryMove({ type: 'turn', zone: z });
    return setPicked(picked && picked.mine === z ? null : { mine: z });
  };
  const tapFoe = (row, z) => {
    if (aiming) return aimAt(row, z);
    if (free && picked && picked.mine !== undefined) return attackWith(picked.mine, row === 'foe' ? z : -1);
    if (row === 'foe' && duel.foe[z].pos !== 'set') setReading(duel.foe[z].k);
    return undefined;
  };
  const dropHand = async (k, x, y) => {
    const spell = isSpell(k);
    const boxes = await Promise.all((spell ? backs : zones).current.map(measure));
    const zone = boxes.findIndex((box) => holds(box, x, y));
    if (zone < 0) setLine(juno('hint', spell ? 'Drop it on one of your Spell & Trap Zones, the row behind your monsters.' : 'Drop it on one of your Monster Zones.'));
    else if (spell) castAt(k, zone);
    else summonAt(k, zone);
  };
  const dropMine = async (from, x, y) => {
    const [all, ...boxes] = await Promise.all([measure(side.current), ...foes.current.map(measure)]);
    if (holds(all, x, y, 24)) attackWith(from, boxes.findIndex((box, z) => duel.foe[z] && holds(box, x, y)));
    else setLine(juno('hint', 'Drag it up to Vex’s side to attack.'));
  };
  const tapHand = (k, at) => {
    if (duel.phase === 'end') return tryMove({ type: 'discard', card: k });
    setAiming(null);
    return setPicked(picked && picked.hand && picked.at === at ? null : { hand: k, at });
  };

  const { width, height } = windowSize();
  const tile = lessonTile(true);
  const cardHeight = tile.height - 6;
  const onField = { width: cardHeight * CARD_ASPECT, height: cardHeight };
  const handHeight = Math.min(118, height * 0.135);
  const handGap = duel.hand.length > 4 ? 6 : 12;
  const handWidth = Math.min(handHeight * CARD_ASPECT, (width - 24) / Math.max(1, duel.hand.length) - handGap);
  const inHand = { width: handWidth, height: handWidth / CARD_ASPECT };
  const playing = liftedHand || (picked && picked.hand);
  const spell = !!playing && isSpell(playing);
  const tributing = !!playing && !spell && tributesFor(playing) > 0 && tributesFor(playing) <= duel.mine.filter(Boolean).length;
  const handRow = free && !!playing;
  const sideOpen = free && (lifted === 'mine' || (!!picked && duel.mine[picked.mine]?.pos === 'atk'));

  return (
    <View style={styles.page}>
      <MazeBackdrop />
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={leave} style={styles.close} accessibilityRole="button" accessibilityLabel="Leave the duel">
            <Icon name="x" size={26} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.turn} numberOfLines={1}>{intro !== null ? 'Your First Duel' : `Turn ${duel.turn}: ${duel.who === 'you' ? 'You' : 'Vex'}`}</Text>
          <TouchableOpacity onPress={hint} disabled={!free || !hints} style={[styles.hint, (!free || !hints) && styles.endOff]} accessibilityRole="button" accessibilityLabel={`Ask Juno for a hint, ${hints} left`} accessibilityState={{ disabled: !free || !hints }}>
            <Text style={styles.hintText}>Hint ({hints})</Text>
          </TouchableOpacity>
        </View>

        {onNext ? <TapAnywhere speech={speech} /> : null}
        <LifePoints name="Vex" points={duel.vex} foe extra={`Hand ${duel.foeHand.length}, Deck ${duel.foeDeck.length}`} />
        <View ref={side} collapsable={false} style={[styles.side, styles.sideSmall, sideOpen && styles.sideOpen, { zIndex: fighting && fighting.startsWith('foe') ? 5 : 1 }]}
          onStartShouldSetResponder={() => free && !!picked && picked.mine !== undefined} onResponderRelease={() => attackWith(picked.mine)}>
          {sideOpen ? <Text style={styles.drop}>{duel.foe.filter(Boolean).length > 1 ? 'Drop on a monster to attack it' : 'Drop to attack'}</Text> : null}
          <View style={styles.row}>
            {duel.foeBack.map((m, z) => (
              <Zone key={z} small open={isTarget('foeBack', z)}>
                {m ? <View style={styles.onZone}><LessonCard k={m.k} {...onField} faceDown label="Vex’s face-down card" badge="Set" disabled={!free} onTap={() => tapFoe('foeBack', z)} onDrop={() => {}} /></View> : null}
              </Zone>
            ))}
          </View>
          <View style={styles.row}>
            {duel.foe.map((m, z) => (
              <Zone key={z} small ref={(r) => { foes.current[z] = r; }} open={isTarget('foe', z)}>
                {m ? (
                  <View style={styles.onZone}>
                    <LessonCard k={m.k} {...onField} faceDown={m.pos === 'set'} label={m.pos === 'set' ? 'Vex’s face-down monster' : undefined} atk={m.pos === 'set' ? undefined : atkOf(m)} turned={m.pos !== 'atk'} badge={badgeOf(m, true)}
                      move={fighting === `foe-${z}` ? lunge : null} disabled={!free} onTap={() => tapFoe('foe', z)} onHold={() => m.pos !== 'set' && setReading(m.k)} onDrop={() => {}} />
                  </View>
                ) : null}
              </Zone>
            ))}
          </View>
        </View>

        <View style={styles.talk}><Speech ref={speech} line={line} onNext={onNext} reduce={reduce} compact /></View>

        <View style={[styles.row, { zIndex: lifted === 'mine' || (fighting && fighting.startsWith('mine')) ? 5 : 1 }]}>
          {duel.mine.map((m, z) => (
            <View key={z} style={{ zIndex: lifted === 'mine' || fighting === `mine-${z}` ? 5 : 1 }}>
              <Zone small ref={(r) => { zones.current[z] = r; }} open={isTarget('mine', z) || (handRow && !spell && (tributing ? !!m : !m))} bad={bad === z} label={`Monster Zone ${z + 1}`}
                onPress={!m && free && picked && picked.hand && !isSpell(picked.hand) ? () => summonAt(picked.hand, z) : undefined}>
                {m ? (
                  <View style={styles.onZone}>
                    <LessonCard k={m.k} {...onField} faceDown={m.pos === 'set'} atk={m.pos === 'set' ? undefined : atkOf(m)} turned={m.pos !== 'atk'} badge={badgeOf(m, true)}
                      move={fighting === `mine-${z}` ? lunge : null} picked={!!picked && picked.mine === z} disabled={!free}
                      onLift={(up) => setLifted(up ? 'mine' : null)} onDrop={(x, y) => dropMine(z, x, y)} onHold={() => setReading(m.k)} onTurn={() => tryMove({ type: 'turn', zone: z })} onTap={() => tapMine(z)} />
                  </View>
                ) : null}
              </Zone>
            </View>
          ))}
        </View>
        <View style={styles.row}>
          {duel.back.map((m, z) => (
            <Zone key={z} small ref={(r) => { backs.current[z] = r; }} open={handRow && spell && !m} bad={bad === `back-${z}`} label={`Spell and Trap Zone ${z + 1}`}
              onPress={!m && free && picked && picked.hand && isSpell(picked.hand) ? () => castAt(picked.hand, z) : undefined}>
              {m ? (
                <View style={styles.onZone}>
                  <LessonCard k={m.k} {...onField} faceDown badge="Set" disabled={!free} onTap={() => (aiming ? setAiming(null) : useSpell(m.k, { type: 'activate', zone: z }))} onHold={() => setReading(m.k)} onDrop={() => {}} />
                </View>
              ) : null}
            </Zone>
          ))}
          <View style={[styles.deck, { top: tile.inset }]}>
            {duel.deck.length ? <DeckPile count={duel.deck.length} width={tile.width - 4} height={tile.height - 4} disabled={!free} onPress={() => tryMove({ type: 'draw' })} /> : null}
          </View>
        </View>

        <View style={[styles.you, { marginTop: 6 }]}>
          <View style={{ flex: 1 }}><LifePoints name="You" points={duel.you} /></View>
          <TouchableOpacity onPress={press} disabled={!free} style={[styles.end, { width: 134, paddingHorizontal: 4 }, !free && styles.endOff]} accessibilityRole="button" accessibilityLabel={ends ? 'End turn' : `Go to ${PHASE_NAME[following]}`} accessibilityState={{ disabled: !free }}>
            <Text style={styles.endText}>{ends ? 'End turn' : PHASE_NAME[following]}</Text>
          </TouchableOpacity>
        </View>
        <PhaseBar phase={duel.phase} first={duel.turn === 1} off={duel.who === 'vex'} />
        <View style={[styles.hand, { height: handHeight + 16, gap: handGap, zIndex: lifted === 'hand' ? 6 : 1 }]}>
          {duel.hand.map((k, at) => {
            // A Deck has up to three of a card.
            const copy = duel.hand.slice(0, at).filter((other) => other === k).length;
            return (
              <LessonCard key={`${k}-${copy}`} k={k} {...inHand} picked={!!picked && !!picked.hand && picked.at === at} disabled={!free}
                onLift={(up) => { setLifted(up ? 'hand' : null); setLiftedHand(up ? k : null); }} onDrop={(x, y) => dropHand(k, x, y)} onTap={() => tapHand(k, at)} onHold={() => setReading(k)} />
            );
          })}
        </View>
      </SafeAreaView>
      <HitNumber hit={hit} />
      <UsedCard k={shown} />
      {reading ? <Reading k={reading} onClose={() => setReading(null)} /> : null}
      {finished ? (
        <View style={styles.cover} accessibilityViewIsModal>
          <DuelWindow style={styles.window}>
            <Image source={finished.won ? PORTRAITS.vex.respect : PORTRAITS.vex.smug} style={styles.finishPicture} />
            <Text style={type.heading}>{finished.won ? 'You won' : 'You lost'}</Text>
            <Text style={styles.finishText}>{finished.text}</Text>
            <UnitBadge unit={finished.unit} />
            <Text style={styles.quote}>{finished.won ? `“Good duel, ${nameOf(user.username)}.”` : '“Good duel. Don’t quote me. Again?”'}</Text>
            {finished.won ? <AppButton title="Continue" onPress={() => navigation.goBack()} style={styles.finishButton} /> : (
              <>
                <AppButton title="Duel again" onPress={again} style={styles.finishButton} />
                <AppButton title="Leave" variant="secondary" onPress={() => navigation.goBack()} style={styles.finishButton} />
              </>
            )}
          </DuelWindow>
        </View>
      ) : null}
    </View>
  );
}

export default connect(({ user }) => ({ user }))(TutorialDuelPage);

const styles = { ...boardStyles, ...StyleSheet.create({
  turn: { flex: 1, fontFamily: terminalText.phase.fontFamily, fontSize: 18, fontWeight: '800', color: palette.text },
  hint: { height: 44, justifyContent: 'center', paddingHorizontal: 14, marginRight: 12, borderRadius: 4, borderWidth: 1.5, borderColor: palette.cyan, backgroundColor: palette.base },
  hintText: { fontSize: 15, fontWeight: '800', color: palette.cyan },
  quote: { fontSize: 17, lineHeight: 23, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: 6 },
}) };
