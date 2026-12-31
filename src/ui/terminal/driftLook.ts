import { palette } from './tokens';

// How the drifting cards look, for both ways of drawing them (skia/CardDrift, CardDriftViews).
// The pictures have a clear margin, so a turned card keeps smooth edges.
export const MARGIN = { sharp: 1.08, blurred: 1.4 };
// Cards narrower than this use the small picture.
export const SMALL_BELOW = 62;
// Where in the loop they stop with Reduce Motion on.
export const STILL_AT = 0.3;

const dark = (opacity: number) => `rgba(4,8,20,${opacity})`;
export const SHADES = {
  middle: { colors: [dark(0), dark(0.55), dark(0.55), dark(0)], at: [0.3, 0.42, 0.58, 0.72] },
  ends: { colors: [dark(0.72), dark(0.72), dark(0.1), dark(0.1), dark(0.66), dark(0.66)], at: [0, 0.15, 0.26, 0.66, 0.76, 1] },
  // Solid at the top, where it meets the sign-in pages' plain top bar.
  form: { colors: [palette.baseDeep, dark(0.68), dark(0.68)], at: [0, 0.14, 1] },
} as const;
export type Shade = keyof typeof SHADES;
