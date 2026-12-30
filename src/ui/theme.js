// The app's one theme: every screen and popup outside a duel takes its colours, text styles,
// corner rounding and button shapes from here. The colours are the duel screen's own
// (duelTheme.js, terminal/tokens.ts), so the whole app looks like one place.
//
// Cyan is what you can act on. Red is for warnings and destructive actions, amber for Limited
// cards. There is no `white` on purpose: use `surface` for backgrounds, `text` for words, and
// `onAccent` for words on a filled button or badge.
import { StyleSheet } from 'react-native';
import { colors as duel, radius as duelRadius } from './duelTheme';
import { palette, text as terminalText } from './terminal/tokens';

export const colors = {
  ...duel,
  backdrop: palette.baseDeep, // behind whole screens
  textFaint: '#7486AD', // placeholders: 5:1 on the surface
  accentDisabled: 'rgba(0, 243, 255, 0.45)',
  dangerBorder: 'rgba(255, 59, 48, 0.45)',
};

export const radius = {
  ...duelRadius, // control: buttons, inputs, grouped rows; card: popups
  pill: 16,
};

export const type = StyleSheet.create({
  // Window titles, the same as the duel windows'.
  heading: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.6, fontSize: 21, fontWeight: '800', color: colors.text, textAlign: 'center' },
  // Section headings inside a screen ("Monsters: 20 cards").
  section: { fontFamily: terminalText.phase.fontFamily, letterSpacing: 0.4, fontSize: 18, fontWeight: '800', color: colors.text },
  rowTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
});

export const shapes = StyleSheet.create({
  // A small round count, like "×3". Dark, so a page of cards doesn't outshine its buttons.
  countBadge: { minWidth: 26, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.accent, alignItems: 'center' },
  countBadgeText: { color: colors.text, fontWeight: '900', fontSize: 12 },
});

// Switch colours (React Native's Switch).
export const switchColors = {
  trackColor: { false: '#2A3652', true: '#00A9B8' },
  thumbColor: colors.text,
  ios_backgroundColor: '#2A3652',
};
