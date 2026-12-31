// Choosing the materials of an Xyz or Synchro Summon in a lesson: a window at the bottom, while the
// monsters are tapped on the board above it.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import AppButton from '../ui/AppButton';
import { colors } from '../ui/theme';
import { DuelWindow, palette, terminalText } from '../ui/terminal';
import { CARDS } from './engine';
import { needsOf } from './extra';

/** chosen: the keys of the monsters picked so far. note: why they don't work. */
export default function MaterialPicker({ card, chosen, note, onSummon, onCancel }) {
  const { name, from, level } = CARDS[card];
  const levels = chosen.map((k) => CARDS[k].level || 0), sum = levels.reduce((a, b) => a + b, 0);
  const count = from === 'xyz' ? `${chosen.length} of 2` : `${levels.join(' + ') || '0'}${levels.length > 1 ? ` = ${sum}` : ''}`;
  return (
    <DuelWindow style={styles.window}>
      <View style={styles.top}>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{name}</Text>
        <Text style={styles.count} accessibilityLiveRegion="polite" accessibilityLabel={from === 'xyz' ? `${count} chosen` : `Levels ${count}, needs ${level}`}>{count}</Text>
      </View>
      <Text style={styles.words}>{needsOf(card)}. Tap your monsters to choose them.</Text>
      {note ? <Text style={styles.note} accessibilityLiveRegion="polite">{note}</Text> : null}
      <View style={styles.buttons}>
        <AppButton variant="secondary" title="Cancel" onPress={onCancel} style={{ flex: 1 }} />
        <AppButton title={from === 'xyz' ? 'Xyz Summon' : 'Synchro Summon'} onPress={onSummon} style={{ flex: 1.6 }} />
      </View>
    </DuelWindow>
  );
}

const styles = StyleSheet.create({
  window: { position: 'absolute', left: 12, right: 12, bottom: 24, paddingVertical: 12, paddingHorizontal: 16, zIndex: 10 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  title: { flex: 1, fontFamily: terminalText.phase.fontFamily, fontSize: 18, fontWeight: '800', color: colors.text },
  count: { ...terminalText.value, fontSize: 18, lineHeight: 24, color: palette.cyan },
  words: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.text, marginTop: 2 },
  note: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: palette.amber, marginTop: 6 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 10 },
});
