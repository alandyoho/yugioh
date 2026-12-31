// The two windows of a Chain in a lesson: the question whether you want to answer, and the line of
// links while they resolve. They sit at the bottom, so the board stays in view.
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import ChainLine from '../DuelingRoomPageComponents/ChainLine';
import AppButton from '../ui/AppButton';
import { colors } from '../ui/theme';
import { DuelWindow, palette, terminalText } from '../ui/terminal';
import { speedOf } from './chain';
import { CARDS } from './engine';

const linksOf = (chain) => chain.map((l, at) => ({ at, name: CARDS[l.k].name, by: l.by === 'you' ? 'you' : 'Vex' }));
const pendingOf = (chain, more) => { const links = linksOf(chain); return { ...links.at(-1), chain: links.slice(0, -1), ...more }; };

// What answering with it costs you.
const costOf = (k, board) => (k === 'tools' ? 'Pay 1000 Life Points' : k === 'jammer' ? `Discard ${CARDS[board.hand[0]].name}` : undefined);

/** can: links you could add. slow: cards that aren't fast enough. note: what Juno says about your last choice.
 *  what: what you'd be answering, when it isn't a card. about: { k: what it would do }. onPick(k or null) */
export function ReplyPrompt({ state, can, slow, note, what, about, onPick }) {
  const last = state.chain.at(-1);
  return (
    <DuelWindow style={styles.window} accessibilityViewIsModal>
      <View style={styles.top}>
        <Text style={styles.title} accessibilityRole="header">{state.chain.length > 1 ? `Chain Link ${state.chain.length}` : 'Respond?'}</Text>
        <Text style={styles.points} accessibilityLabel={`You have ${state.board.you} Life Points`}>{state.board.you} LP</Text>
      </View>
      <Text style={styles.words}>{last ? `Vex used ${CARDS[last.k].name}.` : what}</Text>
      {state.chain.length > 1 ? <ChainLine pending={pendingOf(state.chain)} me="you" /> : null}
      {note ? <Text style={styles.note} accessibilityLiveRegion="polite">{note}</Text> : null}
      {can.map(({ k }) => <AppButton key={k} title={CARDS[k].name} subtitle={about ? about[k] : costOf(k, state.board)} onPress={() => onPick(k)} style={styles.button} />)}
      {slow.map((k) => (
        <TouchableOpacity key={k} onPress={() => onPick(k)} style={styles.slow} accessibilityRole="button" accessibilityLabel={`${CARDS[k].name}, Speed ${speedOf(k)}`}>
          <Text style={styles.slowText}>{CARDS[k].name}</Text>
          <Text style={styles.speed}>Speed {speedOf(k)}</Text>
        </TouchableOpacity>
      ))}
      <AppButton variant="secondary" title="No Response" onPress={() => onPick(null)} style={styles.button} />
    </DuelWindow>
  );
}

/** now: the link resolving. done, negated: lists of links. words: what's happening. */
export function ChainResolving({ chain, now, done, negated, words }) {
  return (
    <DuelWindow style={[styles.window, styles.low]} pointerEvents="none">
      <Text style={styles.words} accessibilityLiveRegion="polite">{words}</Text>
      <ChainLine pending={pendingOf(chain, { resolving: now, resolved: done, negatedLinks: negated })} me="you" />
    </DuelWindow>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 12, right: 12, bottom: 30, paddingVertical: 12, paddingHorizontal: 16 },
  low: { bottom: 8, paddingVertical: 8 }, // your Life Points stay in view
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  points: { ...terminalText.value, fontSize: 18, lineHeight: 24, color: palette.cyan },
  title: { fontFamily: terminalText.phase.fontFamily, fontSize: 19, fontWeight: '800', color: colors.text },
  words: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text, marginTop: 2 },
  note: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: palette.amber, marginTop: 6 },
  button: { marginTop: 8 },
  slow: { marginTop: 8, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, borderRadius: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.zoneLine },
  slowText: { fontSize: 15, fontWeight: '700', color: colors.textMuted },
  speed: { fontSize: 13, fontWeight: '700', color: palette.amber },
});
