import { colors as ui } from '../ui/theme';

// The names the sign-in screens' older pieces use, in the app's own colours (src/ui/theme.js).
const colors = {
  accent: ui.danger, // errors
  primary: ui.accent,
  secondary: ui.accent,
  tertiary: ui.warning,
  black: ui.text, // the usual text colour
  white: ui.surface, // the usual background
  gray: ui.textMuted,
  gray2: ui.border,
};

const sizes = {
  // global sizes
  base: 16,
  font: 14,
  radius: 6,
  padding: 25,

  // font sizes
  h1: 26,
  h2: 20,
  h3: 18,
  title: 18,
  header: 16,
  body: 14,
  caption: 12,
};

const fonts = {
  h1: {
    fontSize: sizes.h1
  },
  h2: {
    fontSize: sizes.h2
  },
  h3: {
    fontSize: sizes.h3
  },
  header: {
    fontSize: sizes.header
  },
  title: {
    fontSize: sizes.title
  },
  body: {
    fontSize: sizes.body
  },
  caption: {
    fontSize: sizes.caption
  },
};

export { colors, sizes, fonts };