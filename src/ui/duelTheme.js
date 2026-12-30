// The duel screen's version of theme.js, with the same names, so a duel window only has to
// import its colours from here. Dark panels, cyan for what you can act on, amber for warnings.
//
// There is no `white` here on purpose: theme.js uses it both for backgrounds and for words on
// coloured buttons, and those are opposites on a dark screen. Use surface, text or onAccent.
import { palette } from './terminal/tokens';

export const colors = {
  accent: palette.cyan,
  accentSoft: 'rgba(0, 243, 255, 0.14)',
  onAccent: palette.baseDeep, // words on a filled cyan button
  text: palette.text,
  textMuted: palette.label,
  border: 'rgba(138, 155, 192, 0.35)',
  surface: palette.base,
  surfaceAlt: '#141D30',
  danger: palette.critical,
  dangerSoft: 'rgba(255, 59, 48, 0.16)',
  success: palette.cyan,
  warning: palette.amber,
  warningSoft: 'rgba(255, 180, 0, 0.12)',
  overlay: 'rgba(4, 8, 20, 0.72)',
};

export const radius = { control: 4, card: 4 };

// iOS's own action sheet, in dark, so the cyan choices can be read.
export const darkSheet = { tintColor: palette.cyan, userInterfaceStyle: 'dark' };
