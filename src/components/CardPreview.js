import React from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { FadeScaleImage } from '../ComplexComponents';
import { statusOf, limitOf } from '../../server/shared/banlist';
import { CARD_ASPECT } from '../utils/cardSize';

const ACCENT = 'rgb(130, 69, 91)';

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
        <TouchableOpacity onPress={onClose} style={[styles.button, styles.secondary]} accessibilityRole="button" accessibilityLabel="Close">
          <Text style={[styles.buttonText, { color: ACCENT }]}>Close</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onAdd(card)} disabled={full} style={[styles.button, full && { opacity: 0.4 }]} accessibilityRole="button" accessibilityLabel={`Add ${card.name} to the deck`}>
          <Text style={styles.buttonText}>{full ? `${copies} in deck (max)` : copies ? `Add (${copies} in deck)` : 'Add to deck'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  name: { fontSize: 20, fontWeight: '800', marginTop: 10, textAlign: 'center', paddingHorizontal: 16 },
  facts: { fontSize: 13, color: '#555', marginTop: 4, textAlign: 'center', paddingHorizontal: 16 },
  status: { fontSize: 14, fontWeight: '700', color: '#8B0000', marginTop: 6 },
  desc: { fontSize: 14, lineHeight: 20, color: '#222', marginTop: 10, paddingHorizontal: 18 },
  buttons: { flexDirection: 'row', justifyContent: 'center', paddingVertical: 8 },
  button: { flex: 1, maxWidth: 170, marginHorizontal: 6, paddingVertical: 10, borderRadius: 20, backgroundColor: ACCENT, alignItems: 'center' },
  secondary: { backgroundColor: '#FFF', borderWidth: 1, borderColor: ACCENT },
  buttonText: { color: '#FFF', fontWeight: '800' },
});
