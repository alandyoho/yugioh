import React, { useState } from 'react';
import { FlatList, View, Text, TouchableOpacity, Dimensions, StyleSheet, ActivityIndicator } from 'react-native';
import { FadeScaleImage } from '../ComplexComponents';
import { StatusBadge } from '../DeckRulesNote';
import { CARD_ASPECT } from '../utils/cardSize';
import { colors } from '../ui/theme';

const COLUMNS = 3;

// Search results as a scrolling grid: tap a card to add it. Each card shows its Forbidden or
// Limited badge and how many copies the deck already has. cards: an array, best match first.
// inDeck: { [card name]: copies }. Holding a card calls onLongPress, to read it. total: how many
// cards match in all; scrolling near the end calls onEndReached, to load the next ones.
const GAP = 8; // space between cards (4 on each side)

export default function SearchResultsGrid({ cards, inDeck, onPress, onLongPress, emptyText, total, loadingMore, onEndReached }) {
  // Cards are sized from the space the grid really has, which is narrower than the window
  // (the popup has padding), so the outer columns are never cut off.
  const [gridWidth, setGridWidth] = useState(Dimensions.get('window').width * 0.9);
  const width = Math.floor(gridWidth / COLUMNS - GAP);
  if (!cards.length) return <View style={styles.empty}><Text style={styles.emptyText}>{emptyText}</Text></View>;
  return (
    <FlatList
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0 && Math.abs(w - gridWidth) > 1) setGridWidth(w);
      }}
      style={{ alignSelf: 'stretch' }}
      data={cards}
      keyExtractor={(card) => String(card.id)}
      numColumns={COLUMNS}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.6}
      ListFooterComponent={total > 0 ? (
        <View style={styles.footer}>
          {loadingMore ? <ActivityIndicator color={colors.accent} /> : null}
          <Text style={styles.footerText}>{cards.length < total ? `Showing ${cards.length} of ${total} cards` : `${total} card${total === 1 ? '' : 's'}`}</Text>
        </View>
      ) : null}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingVertical: 6, alignItems: 'center' }}
      renderItem={({ item: card }) => {
        const copies = inDeck[card.name] || 0;
        const image = card.card_images && card.card_images[0];
        return (
          <TouchableOpacity onPress={() => onPress(card)} onLongPress={onLongPress && (() => onLongPress(card))} delayLongPress={350} style={{ margin: GAP / 2 }} accessibilityRole="button"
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
  emptyText: { color: colors.textMuted, fontSize: 15, textAlign: 'center' },
  copies: { position: 'absolute', right: 4, bottom: 22, minWidth: 26, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 12, backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.white, alignItems: 'center' },
  copiesText: { color: colors.white, fontWeight: '900', fontSize: 12 },
  name: { fontSize: 11, color: colors.text, marginTop: 2, textAlign: 'center' },
  footer: { paddingVertical: 14, alignItems: 'center', gap: 6 },
  footerText: { color: colors.textMuted, fontSize: 13 },
});
