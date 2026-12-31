import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from '@expo/vector-icons/Feather';
import { duelMoves } from '../backend/client';
import { unpackMoves } from '../server/shared/duel-moves';
import { DuelText, PlayerName } from './components/NameText';
import CardPreview from './DuelingRoomPageComponents/CardPreview';
import MiniBoard from './DuelingRoomPageComponents/MiniBoard';
import AppButton from './ui/AppButton';
import { colors, type } from './ui/theme';
import { palette, terminalText } from './ui/terminal';
import { setDuelPlayers } from './utils/playerNames';

// One of your finished duels, move by move, from your side of the table (server duelHistory.js).
// Parameters: id, username (yours).
const PHASE = { draw: 'Draw Phase', standby: 'Standby Phase', main1: 'Main Phase 1', battle: 'Battle Phase', main2: 'Main Phase 2', end: 'End Phase' };
const OUTCOME = { won: 'You won', lost: 'You lost', draw: 'A draw' };
const STEP_MS = 1600, TURN_MS = 5000; // a turn of an older duel is one step, with all its lines
const OTHER = { hostBoard: 'guestBoard', guestBoard: 'hostBoard' };

export default function DuelHistoryPage({ navigation }) {
  const id = navigation.getParam('id');
  const me = navigation.getParam('username');
  const [duel, setDuel] = useState(null);
  const [problem, setProblem] = useState(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [card, setCard] = useState(null);
  const strip = useRef(null);
  const chips = useRef({});
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const got = await duelMoves(me, id);
      setDuel({ ...got, frames: unpackMoves(got) });
    } catch (err) {
      setProblem(err.message);
    }
  }, [me, id]);
  useEffect(() => { load(); }, [load]);
  const opponent = duel && duel.opponent;
  useEffect(() => {
    if (!opponent) return undefined;
    const owner = {};
    setDuelPlayers(owner, [me, opponent]);
    return () => setDuelPlayers(owner, null);
  }, [me, opponent]);

  const last = duel ? duel.frames.length - 1 : 0;
  const wholeTurn = !!(duel && duel.frames[index].wholeTurn);
  useEffect(() => {
    if (!playing) return undefined;
    if (index >= last) { setPlaying(false); return undefined; }
    const timer = setTimeout(() => setIndex(index + 1), wholeTurn ? TURN_MS : STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, index, last, wholeTurn]);

  const frame = duel && duel.frames[index];
  const turn = frame ? frame.turn : null;
  // The turn being shown stays in sight in the row of turns.
  useEffect(() => {
    const x = chips.current[turn];
    if (strip.current && x !== undefined) strip.current.scrollTo({ x: Math.max(0, x - window.width / 2 + 22), animated: true });
  }, [turn, window.width]);

  const go = (to) => { setPlaying(false); setIndex(Math.max(0, Math.min(last, to))); };
  const togglePlay = () => {
    if (!playing && index >= last) setIndex(0);
    setPlaying(!playing);
  };
  // As wide as the screen allows, and never so tall that the buttons drop off a small phone.
  const wide = Math.floor((window.width - 32 - 74) / 5.3);
  const tall = Math.floor((window.height - insets.top - insets.bottom - (wholeTurn ? 500 : 400)) / 4);
  const h = Math.min(Math.floor(wide * 1.45), Math.max(44, tall));
  const size = { w: Math.floor(h / 1.45), h };
  const turns = duel ? [...new Set(duel.frames.map((f) => f.turn))] : [];
  const mine = frame && frame.boards[duel.mine];
  const look = (c) => { if (c && c.name) { setPlaying(false); setCard(c); } };

  return (
    <LinearGradient colors={[palette.gridDeep, colors.backdrop]} end={{ x: 0.5, y: 0.6 }} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="chevron-left" size={28} color={colors.accent} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>{duel ? <>Against <PlayerName username={duel.opponent} /></> : 'Duel'}</Text>
            {duel && <Text style={styles.note} numberOfLines={1}>{OUTCOME[duel.outcome]} on turn {duel.turns}{duel.deck ? ` with ${duel.deck}` : ''}</Text>}
          </View>
        </View>
        {!duel && !problem && <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 60 }} />}
        {problem && (
          <View style={styles.problem}>
            <Text style={styles.text}>{"Couldn't load this duel."} {problem}</Text>
            <AppButton title="Try again" onPress={load} style={{ marginTop: 14 }} />
          </View>
        )}
        {frame && (
          <View style={styles.page}>
            <ScrollView horizontal ref={strip} showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.stripIn}>
              <Text style={styles.turnLabel}>Turn</Text>
              {turns.map((t) => (
                <TouchableOpacity key={t} style={[styles.chip, t === turn && styles.chipOn]} onLayout={(e) => { chips.current[t] = e.nativeEvent.layout.x; }}
                  onPress={() => go(duel.frames.findIndex((f) => f.turn === t))} accessibilityRole="button" accessibilityState={{ selected: t === turn }} accessibilityLabel={`Turn ${t}`}>
                  <Text style={[styles.chipText, t === turn && { color: colors.onAccent }]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <MiniBoard board={frame.boards[OTHER[duel.mine]]} name={duel.opponent} top size={size} onCard={look} />
            <View style={styles.middle}>
              <Text style={styles.step} numberOfLines={1}>
                <Text style={{ color: colors.accent }}>{frame.turnPlayer === me ? 'Your turn' : <><PlayerName username={frame.turnPlayer} />{"'s turn"}</>}</Text>
                {PHASE[frame.phase] ? ` · ${PHASE[frame.phase]}` : ''} · {index + 1} of {last + 1}
              </Text>
              <ScrollView key={index} style={{ flex: 1 }} contentContainerStyle={styles.lines} indicatorStyle="white">
                {frame.lines.map((line, i) => <DuelText key={i} style={[styles.line, i === 0 && !frame.wholeTurn && styles.first]}>{line}</DuelText>)}
              </ScrollView>
            </View>
            <MiniBoard board={mine} name={me} size={size} onCard={look} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.hand} contentContainerStyle={styles.handIn}>
              {(mine.cards || []).map((c, i) => (
                <TouchableOpacity key={i} onPress={() => look(c)} accessibilityRole="button" accessibilityLabel={`In your hand: ${c.name}`}>
                  {c.image ? <Image source={{ uri: c.image }} style={styles.handCard} resizeMode="contain" /> : <View style={styles.handCard}><Text style={styles.handName}>{c.name}</Text></View>}
                </TouchableOpacity>
              ))}
              {!(mine.cards || []).length && <Text style={styles.note}>No cards in your hand</Text>}
            </ScrollView>
            <View style={styles.controls}>
              <AppButton variant="secondary" size="small" title="Back" disabled={index === 0} onPress={() => go(index - 1)} style={{ flex: 1 }} />
              <AppButton size="small" icon={playing ? 'pause' : 'play'} title={playing ? 'Pause' : index >= last ? 'Replay' : 'Play'} onPress={togglePlay} style={{ flex: 1.3 }} />
              <AppButton variant="secondary" size="small" title="Next" disabled={index >= last} onPress={() => go(index + 1)} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </SafeAreaView>
      <CardPreview card={card} onClose={() => setCard(null)} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, minHeight: 56 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { ...StyleSheet.flatten(type.heading), textAlign: 'left', fontSize: 21 },
  note: { fontSize: 14, color: colors.textMuted },
  problem: { padding: 16 },
  text: { fontSize: 16, lineHeight: 22, color: colors.text },
  page: { flex: 1, paddingHorizontal: 12, paddingBottom: 8 },
  strip: { flexGrow: 0, marginBottom: 8 },
  stripIn: { gap: 6, alignItems: 'center' },
  turnLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted, paddingHorizontal: 4 },
  chip: { minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 4 },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { ...terminalText.value, fontSize: 16, lineHeight: 20, color: colors.textMuted },
  middle: { flex: 1, minHeight: 70, paddingVertical: 8, paddingHorizontal: 4 },
  step: { fontSize: 14, fontWeight: '600', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  lines: { flexGrow: 1, justifyContent: 'center', paddingVertical: 4 },
  line: { fontSize: 14, lineHeight: 19, color: colors.text },
  first: { fontSize: 16, lineHeight: 21, fontWeight: '700' },
  hand: { flexGrow: 0, height: 66, marginTop: 8 },
  handIn: { gap: 4, alignItems: 'center' },
  handCard: { width: 45, height: 66, backgroundColor: colors.surface, overflow: 'hidden' },
  handName: { fontSize: 9, color: colors.text, padding: 2 },
  controls: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
