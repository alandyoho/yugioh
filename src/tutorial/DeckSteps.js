// The Deck Building exercises: dealing hands from different Decks, and taking cards out of one.
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@expo/vector-icons/Feather';
import AppButton from '../ui/AppButton';
import { colors } from '../ui/theme';
import { haptic, palette } from '../ui/terminal';
import { CARD_ASPECT } from '../utils/cardSize';
import { windowSize } from '../utils/screenSize';
import { dealHand, mixOdds } from './deck';
import { CARDS } from './engine';
import { LessonCard } from './Pieces';

const wide = (count, most) => { const width = Math.min(most, (windowSize().width - 32) / count - 8); return { width, height: width / CARD_ASPECT }; };

// Tap a Deck to deal a hand from it. Once all of them were tried, one can be chosen. onWrong(what to say)
export function Deal({ deal, onRight, onWrong }) {
  const [hands, setHands] = useState({});
  const [at, setAt] = useState(null);
  const [right, setRight] = useState(false);
  const card = wide(5, 78);
  const tap = (i) => { haptic('light'); setAt(i); setHands({ ...hands, [i]: dealHand(deal.decks[i].monsters) }); };
  const pick = () => {
    if (at === deal.answer) { setRight(true); onRight(); } else { haptic('warning'); onWrong(deal.decks[at].wrong); }
  };
  const all = Object.keys(hands).length === deal.decks.length;
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.page}>
      <View style={[styles.hand, { minHeight: card.height }]}>
        {at === null ? <Text style={styles.hint}>Tap a Deck to deal a hand of 5.</Text> : hands[at].map((k) => <LessonCard key={k} k={k} {...card} disabled />)}
      </View>
      {deal.decks.map(({ monsters }, i) => {
        const odds = Math.round(mixOdds(monsters) * 100);
        const words = `${monsters} monsters, ${40 - monsters} Spells and Traps`;
        return (
          <TouchableOpacity key={monsters} onPress={() => tap(i)} disabled={right} activeOpacity={0.7} style={[styles.deck, at === i && styles.deckOn]}
            accessibilityRole="button" accessibilityState={{ selected: at === i, disabled: right }} accessibilityLabel={hands[i] ? `${words}. ${odds}% of hands have some of each` : words} accessibilityHint="Deals a hand">
            <Text style={styles.deckText}>{words}</Text>
            {hands[i] ? <View style={styles.track}><View style={[styles.fill, { width: `${odds}%` }]} /></View> : null}
            {hands[i] ? <Text style={styles.odds}>{`${odds}% of hands have some of each`}</Text> : null}
          </TouchableOpacity>
        );
      })}
      {all && !right ? <AppButton title={`Play the one with ${deal.decks[at].monsters} monsters`} onPress={pick} /> : null}
    </ScrollView>
  );
}

// Tap the cards that don't belong. onSay(mood, what to say); a card can be held to read it.
export function Trim({ trim, onRight, onSay, onRead }) {
  const [out, setOut] = useState([]);
  const card = wide(4, 92), need = Object.keys(trim.out).length;
  const tap = (k) => {
    if (!trim.out[k]) { haptic('warning'); onSay('hint', trim.keep[k] || trim.keepAny); return; }
    const now = [...out, k];
    haptic('light');
    setOut(now);
    if (now.length === need) onRight(); else onSay('joy', trim.out[k]);
  };
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.page}>
      <Text style={styles.hint}>{`${out.length} of ${need} taken out. Hold a card to read it.`}</Text>
      <View style={styles.grid}>
        {trim.cards.map((k) => {
          const gone = out.includes(k);
          return (
            <TouchableOpacity key={k} onPress={() => tap(k)} onLongPress={() => onRead(k)} disabled={gone || out.length === need} activeOpacity={0.7}
              accessibilityRole="button" accessibilityLabel={`${CARDS[k].name}${gone ? ', taken out' : ''}`} accessibilityState={{ disabled: gone }}>
              <View pointerEvents="none" style={gone && { opacity: 0.25 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><LessonCard k={k} {...card} disabled /></View>
              {gone ? <View pointerEvents="none" style={styles.gone}><Icon name="x" size={44} color={colors.danger} /></View> : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  hand: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  hint: { textAlign: 'center', fontSize: 16, fontWeight: '600', color: palette.text },
  deck: { minHeight: 56, justifyContent: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: palette.base, borderWidth: 1.5, borderColor: palette.zoneLine, borderRadius: 6 },
  deckOn: { borderColor: palette.cyan, borderWidth: 2.5 },
  deckText: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: colors.text },
  track: { height: 8, borderRadius: 4, backgroundColor: palette.baseDeep, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: palette.cyan },
  odds: { fontSize: 15, color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  gone: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
