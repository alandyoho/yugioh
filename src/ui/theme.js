// The app's one theme: every screen and popup takes its colours, text styles, corner rounding
// and button shapes from here, so they all look like one app.
//
// Plum is the only accent. Red is kept for warnings and destructive actions, green and red for
// Life Point gains and damage, and amber for Limited cards. Nothing else is coloured.
import { StyleSheet } from 'react-native';

export const colors = {
  accent: 'rgb(130, 69, 91)',
  accentPressed: 'rgb(104, 52, 71)',
  accentSoft: 'rgba(130, 69, 91, 0.12)', // selected rows and chips
  accentDisabled: 'rgba(130, 69, 91, 0.35)',
  accentLight: 'rgb(236, 220, 226)', // an opaque light plum, for zones highlighted under a dragged card
  text: '#1C1C1E',
  textMuted: '#6E6E73',
  textFaint: '#AEAEB2',
  border: '#D1D1D6',
  surface: '#FFFFFF',
  surfaceAlt: '#F4F1F3', // grouped backgrounds, the deck builder's tab bar
  danger: '#B00020',
  dangerSoft: 'rgba(176, 0, 32, 0.10)',
  success: '#2E7D32',
  warning: '#B26A00',
  overlay: 'rgba(0, 0, 0, 0.55)',
  toast: 'rgba(28, 28, 30, 0.92)', // the dark notes shown over the duel board
  white: '#FFFFFF',
};

export const radius = {
  control: 12, // buttons, inputs, grouped rows
  card: 12, // popups in the middle of the screen
  sheet: 25, // popups that slide up from the bottom
  pill: 16,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };

export const type = StyleSheet.create({
  // Screen and popup titles.
  heading: { fontSize: 22, fontWeight: '800', color: colors.text, textAlign: 'center' },
  // A screen's own big title (a deck's name, "Login").
  screenTitle: { fontSize: 26, fontWeight: '800', color: colors.text },
  // Section headings inside a screen ("Main Deck: 40 cards").
  section: { fontSize: 18, fontWeight: '800', color: colors.text },
  rowTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  body: { fontSize: 15, color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  link: { fontSize: 15, fontWeight: '700', color: colors.accent },
});

export const shapes = StyleSheet.create({
  // A popup in the middle of the screen.
  card: { backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg },
  // A popup that slides up from the bottom.
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  // A group of rows with thin dividers, like the Settings rows.
  group: { borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingHorizontal: 14 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  // A small round count, like "×3".
  countBadge: { minWidth: 26, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 12, backgroundColor: colors.accent, borderWidth: 1, borderColor: colors.white, alignItems: 'center' },
  countBadgeText: { color: colors.white, fontWeight: '900', fontSize: 12 },
});

// Switch colours (React Native's Switch).
export const switchColors = {
  trackColor: { false: colors.border, true: colors.accent },
  thumbColor: colors.white,
  ios_backgroundColor: colors.border,
};
