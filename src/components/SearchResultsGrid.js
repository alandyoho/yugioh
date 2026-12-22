import React from 'react';
import { FlatList, View, Text, TouchableOpacity, Dimensions, StyleSheet } from 'react-native';
import { FadeScaleImage } from '../ComplexComponents';
import { StatusBadge } from '../DeckRulesNote';
import { CARD_ASPECT } from '../utils/cardSize';

const COLUMNS = 3;

// Search results as a scrolling grid: tap a card to add it. Each card shows its Forbidden or
// Limited badge and how many copies the deck already has. cards: an array, best match first.
// inDeck: { [card name]: copies }. Holding a card calls onLongPress, to read it.
export default function SearchResultsGrid({ cards, inDeck, onPress, onLongPress, emptyText }) {
  const width = (Dimensions.get('window').width * 0.95) / COLUMNS - 8;
  if (!cards.length) return <View style={styles.empty}><Text style={styles.emptyText}>{emptyText}</Text></View>;
  return (
    <FlatList
      data={cards}
      keyExtractor={(card) => String(card.id)}
      numColumns={COLUMNS}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingVertical: 6, alignItems: 'center' }}
      renderItem={({ item: card }) => {
        const copies = inDeck[card.name] || 0;
        const image = card.card_images && card.card_images[0];
        return (
          <TouchableOpacity onPress={() => onPress(card)} onLongPress={onLongPress && (() => onLongPress(card))} delayLongPress={350} style={{ margin: 4 }} accessibilityRole="button"
            accessibilityLabel={`Add ${card.name}${copies ? `, ${copies} in deck` : ''}`} accessibilityHint="Hold to read the card">
            <FadeScaleImage source={{ uri: image ? image.image_url_small || image.image_url : undefined }} resizeMode="contain" style={{ width, height: width / CARD_ASPECT }} />
            <StatusBadge card={card} compact />
            {copies > 0 && (
              <View pointerEvents="none" style={styles.copies}>
                <Text style={styles.copiesText}>×{copies}</Text>
              </View>
            )}
            <Text numberOfLines={1} style={[styles.name, { width }]}>{card.name}</Text>
          </TouchableOpacity>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30 },
  emptyText: { color: '#666', fontSize: 15, textAlign: 'center' },
  copies: { position: 'absolute', right: 4, bottom: 22, minWidth: 26, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 12, backgroundColor: 'rgb(130, 69, 91)', borderWidth: 1, borderColor: '#FFF', alignItems: 'center' },
  copiesText: { color: '#FFF', fontWeight: '900', fontSize: 12 },
  name: { fontSize: 11, color: '#333', marginTop: 2, textAlign: 'center' },
});
