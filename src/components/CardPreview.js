import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { FadeScaleImage } from '../ComplexComponents';
import { statusOf, limitOf } from '../../server/shared/banlist';
import { CARD_ASPECT } from '../utils/cardSize';
import { colors } from '../ui/theme';
import AppButton from '../ui/AppButton';

const ACCENT = colors.accent;

// "Spellcaster / Effect · DARK · Level 7 · ATK 2500 / DEF 2100", or "Equip Spell".
export function cardFacts(card) {
  if (card.type === 'Spell Card' || card.type === 'Trap Card') return `${card.race} ${card.type.replace(' Card', '')}`;
  const kind = card.type.replace(' Monster', '');
  const stars = card.frameType === 'xyz' ? `Rank ${card.level}` : `Level ${card.level}`;
  const stat = (v) => (v === -1 ? '?' : v);
  return [`${card.race} / ${kind}`, card.attribute, card.level != null ? stars : null, card.atk != null ? `ATK ${stat(card.atk)} / DEF ${stat(card.def)}` : null].filter(Boolean).join(' · ');
}

// A search result read up close: picture, facts, card text, and Add.
// copies: how many the deck already has.
export default function CardPreview({ card, copies, onAdd, onClose }) {
  const image = card.card_images && card.card_images[0];
  const status = statusOf(card);
  const limit = limitOf(card);
  const full = copies >= limit;
  return (
    <View style={styles.wrap} accessibilityViewIsModal>
      <ScrollView contentContainerStyle={{ alignItems: 'center', paddingBottom: 12 }}>
        <FadeScaleImage source={{ uri: image ? image.image_url : undefined }} resizeMode="contain" style={{ width: 200, height: 200 / CARD_ASPECT }} />
        <Text style={styles.name}>{card.name}</Text>
        <Text style={styles.facts}>{cardFacts(card)}</Text>
        {status && <Text style={styles.status}>{limit === 0 ? 'Forbidden: it can’t go in a deck' : `${status}: at most ${limit}`}</Text>}
        <Text style={styles.desc}>{card.desc}</Text>
      </ScrollView>
      <View style={styles.buttons}>
        <AppButton variant="secondary" title="Close" style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <AppButton title={full ? `${copies} in deck (max)` : copies ? `Add (${copies} in deck)` : 'Add to deck'} style={{ flex: 1 }} disabled={full}
          onPress={() => onAdd(card)} accessibilityLabel={`Add ${card.name} to the deck`} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  name: { fontSize: 20, fontWeight: '800', marginTop: 10, textAlign: 'center', paddingHorizontal: 16 },
  facts: { fontSize: 13, color: colors.textMuted, marginTop: 4, textAlign: 'center', paddingHorizontal: 16 },
  status: { fontSize: 14, fontWeight: '700', color: colors.danger, marginTop: 6 },
  desc: { fontSize: 14, lineHeight: 20, color: colors.text, marginTop: 10, paddingHorizontal: 18 },
  buttons: { flexDirection: 'row', gap: 10, paddingVertical: 8 },
  button: { flex: 1, maxWidth: 170, marginHorizontal: 6, paddingVertical: 10, borderRadius: 20, backgroundColor: ACCENT, alignItems: 'center' },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: ACCENT },
  buttonText: { color: colors.white, fontWeight: '800' },
});
