import React, { Component } from 'react';
import { View, Text, FlatList, SectionList, TouchableOpacity, ActivityIndicator, Alert, Dimensions, StyleSheet } from 'react-native';
import Dialog, { DialogContent, SlideAnimation } from '../components/Dialog';
import { FadeScaleImage } from '../ComplexComponents';
import { listStarterDecks, getStarterDeck, copyStarterDeck } from '../../backend/client';
import { CARD_ASPECT } from '../utils/cardSize';
import { colors } from '../ui/theme';
import AppButton from '../ui/AppButton';

const ACCENT = colors.accent;
const year = (date) => (date ? date.slice(0, 4) : '');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Starter and Structure Decks from 2009 to 2014: pick one to see its cards, then add a copy
// to your decks. Props: visible, onDismiss, onAdded(deckName).
export default class StarterDecksPopup extends Component {
  state = { decks: null, error: false, preview: null, loadingPreview: null, adding: false };

  componentDidUpdate(prev) {
    if (this.props.visible && !prev.visible && !this.state.decks) this.load();
  }
  componentDidMount() {
    if (this.props.visible) this.load();
  }
  load = async () => {
    this.setState({ error: false });
    try {
      this.setState({ decks: await listStarterDecks() });
    } catch (err) {
      this.setState({ error: true });
    }
  };
  open = async (deck) => {
    if (this.state.loadingPreview) return;
    this.setState({ loadingPreview: deck.id });
    try {
      this.setState({ preview: await getStarterDeck(deck.id) });
    } catch (err) {
      Alert.alert("Couldn't open the deck", 'Check your connection and try again.');
    } finally {
      this.setState({ loadingPreview: null });
    }
  };
  add = async () => {
    if (this.adding) return;
    this.adding = true;
    this.setState({ adding: true });
    try {
      const name = await copyStarterDeck(this.state.preview.id);
      this.setState({ preview: null });
      this.props.onAdded && this.props.onAdded(name);
      Alert.alert('Deck added', `"${name}" is in your decks. Open it to change any card.`);
    } catch (err) {
      Alert.alert("Couldn't add the deck", 'Check your connection and try again.');
    } finally {
      this.adding = false;
      this.setState({ adding: false });
    }
  };
  close = () => {
    if (this.state.preview) return this.setState({ preview: null });
    this.props.onDismiss();
  };

  renderDeck = ({ item: deck }) => (
    <TouchableOpacity style={styles.row} onPress={() => this.open(deck)} accessibilityRole="button"
      accessibilityLabel={`${deck.title}, ${deck.kind} ${year(deck.released)}, ${deck.mainCount} cards${deck.extraCount ? ` and ${deck.extraCount} in the Extra Deck` : ''}`}>
      <FadeScaleImage source={{ uri: deck.cover.image_url_small }} resizeMode="contain" style={styles.cover} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{deck.title}</Text>
        <Text style={styles.sub}>{deck.kind} · {year(deck.released)}</Text>
        <Text style={styles.sub}>{plural(deck.mainCount, 'card')}{deck.extraCount ? ` + ${deck.extraCount} Extra` : ''}</Text>
      </View>
      {this.state.loadingPreview === deck.id ? <ActivityIndicator color={ACCENT} /> : <Text style={styles.chevron}>›</Text>}
    </TouchableOpacity>
  );

  renderPreview() {
    const deck = this.state.preview;
    const width = (Dimensions.get('window').width * 0.9) / 4 - 8;
    const group = (extra) => deck.cards.filter((c) => c.extra === extra);
    const sections = [
      { title: `Main Deck · ${deck.mainCount}`, data: chunk(group(false), 4) },
      ...(deck.extraCount ? [{ title: `Extra Deck · ${deck.extraCount}`, data: chunk(group(true), 4) }] : []),
    ];
    return (
      <View style={{ flex: 1 }}>
        <TouchableOpacity onPress={() => this.setState({ preview: null })} accessibilityRole="button" accessibilityLabel="Back to starter decks">
          <Text style={styles.back}>‹ Starter Decks</Text>
        </TouchableOpacity>
        <Text style={[styles.heading, { textAlign: 'left' }]}>{deck.title}</Text>
        <Text style={styles.sub}>{deck.product} · {deck.released}</Text>
        {deck.swaps.length > 0 && (
          <Text style={styles.swaps}>
            Forbidden on the April 2014 list, so swapped: {deck.swaps.map((s) => `${s.out} → ${s.in}`).join('; ')}
          </Text>
        )}
        <SectionList
          style={{ flex: 1, marginTop: 6 }}
          sections={sections}
          keyExtractor={(row, i) => row.map((c) => c.name).join('|') + i}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => <Text style={styles.section}>{section.title}</Text>}
          renderItem={({ item: row }) => (
            <View style={{ flexDirection: 'row' }}>
              {row.map((card) => (
                <View key={card.name} style={{ margin: 4 }} accessibilityLabel={`${card.name}${card.qty > 1 ? `, ${card.qty} copies` : ''}`}>
                  <FadeScaleImage source={{ uri: card.image_url_small }} resizeMode="contain" style={{ width, height: width / CARD_ASPECT }} />
                  {card.qty > 1 && <View style={styles.qty} pointerEvents="none"><Text style={styles.qtyText}>×{card.qty}</Text></View>}
                </View>
              ))}
            </View>
          )}
        />
        <AppButton title="Add to my decks" icon="plus" loading={this.state.adding} onPress={this.add} accessibilityLabel="Add to my decks" style={{ marginTop: 10 }} />
      </View>
    );
  }

  render() {
    const { decks, error, preview } = this.state;
    return (
      <Dialog visible={this.props.visible} width={1.0} height={0.85} onTouchOutside={this.close}
        dialogAnimation={new SlideAnimation({ slideFrom: 'bottom', useNativeDriver: true })} dialogStyle={{ position: 'absolute', bottom: 0 }}>
        <DialogContent style={{ flex: 1, paddingTop: 16 }}>
          {preview ? this.renderPreview() : (
            <View style={{ flex: 1 }}>
              <Text style={styles.heading}>Starter Decks</Text>
              <Text style={[styles.sub, { textAlign: 'center' }]}>Ready-to-play decks from 2009 to 2014. Add one, then change any card you like.</Text>
              {error ? (
                <TouchableOpacity onPress={this.load} style={{ marginTop: 30 }} accessibilityRole="button">
                  <Text style={[styles.sub, { textAlign: 'center' }]}>Couldn't load the decks. Tap to try again.</Text>
                </TouchableOpacity>
              ) : !decks ? <ActivityIndicator color={ACCENT} size="large" style={{ marginTop: 40 }} /> : (
                <FlatList style={{ flex: 1, marginTop: 8 }} data={decks} keyExtractor={(d) => d.id} renderItem={this.renderDeck}
                  ItemSeparatorComponent={() => <View style={styles.separator} />} />
              )}
            </View>
          )}
        </DialogContent>
      </Dialog>
    );
  }
}

const chunk = (list, n) => {
  const rows = [];
  for (let i = 0; i < list.length; i += n) rows.push(list.slice(i, i + n));
  return rows;
};

const styles = StyleSheet.create({
  heading: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  cover: { width: 48, height: 48 / CARD_ASPECT, marginRight: 12 },
  title: { fontSize: 16, fontWeight: '700' },
  chevron: { fontSize: 28, color: colors.border, paddingHorizontal: 6 },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  back: { color: ACCENT, fontWeight: '700', fontSize: 15, marginBottom: 6 },
  swaps: { fontSize: 13, color: colors.danger, marginTop: 6 },
  section: { fontSize: 15, fontWeight: '800', marginTop: 10, marginBottom: 2 },
  qty: { position: 'absolute', right: 2, bottom: 2, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 10, backgroundColor: ACCENT, borderWidth: 1, borderColor: colors.white },
  qtyText: { color: colors.white, fontWeight: '900', fontSize: 11 },
  add: { marginTop: 8, marginBottom: 4, height: 48, borderRadius: 10, backgroundColor: ACCENT, alignItems: 'center', justifyContent: 'center' },
  addText: { color: colors.white, fontWeight: '800', fontSize: 17 },
});
