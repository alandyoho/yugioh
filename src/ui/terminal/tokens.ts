import { Platform, TextStyle } from 'react-native';
import { Easing } from 'react-native-reanimated';

// The duel terminal's design tokens. Spec: docs/terminal-ui-spec.md.
export const palette = {
  base: '#0B111E',
  baseDeep: '#040814',
  grid: '#174C8A', // the duel's lit background, top and bottom
  gridDeep: '#0D2E5E',
  zoneLine: '#86ACE6', // an empty zone's outline on that background
  tile: '#12294D', // a zone's raised tile, and the side of it that shows
  tileSide: '#2F6BB8',
  panel: 'rgba(11, 17, 30, 0.86)',
  cyan: '#00F3FF',
  electric: '#0072FF',
  text: '#E6F1FF',
  label: '#8A9BC0', // small text: 6.8:1 on the base
  telemetry: '#4A5A80', // lines, ticks and brackets only: 2.8:1 is too faint for words
  amber: '#FFB400',
  critical: '#FF3B30',
} as const;

export type Tone = 'cyan' | 'electric' | 'amber' | 'critical' | 'muted';

export const toneColor: Record<Tone, string> = {
  cyan: palette.cyan,
  electric: palette.electric,
  amber: palette.amber,
  critical: palette.critical,
  muted: palette.telemetry,
};

// SF Mono and SF Pro Rounded through iOS's own names, so no font files to load.
const mono = Platform.select({ ios: 'ui-monospace', default: 'monospace' });
const rounded = Platform.select({ ios: 'ui-rounded', default: undefined });

export const text = {
  phase: { fontFamily: rounded, fontSize: 15, lineHeight: 18, fontWeight: '700', letterSpacing: 2.4, textTransform: 'uppercase', color: palette.text },
  button: { fontFamily: rounded, fontSize: 14, lineHeight: 18, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase' },
  value: { fontFamily: mono, fontSize: 24, lineHeight: 28, fontWeight: '600', fontVariant: ['tabular-nums'], color: palette.text },
  telemetry: { fontFamily: mono, fontSize: 10, lineHeight: 12, fontWeight: '500', letterSpacing: 0.6, color: palette.label },
  rules: { fontSize: 13, lineHeight: 17, color: palette.text },
} satisfies Record<string, TextStyle>;

export const stroke = { hairline: 1, active: 1.5 } as const;

export const motion = {
  press: { damping: 22, stiffness: 520, mass: 0.6 },
  release: { damping: 16, stiffness: 320, mass: 0.6 },
  sweep: { duration: 420, easing: Easing.out(Easing.cubic) },
  settle: { duration: 600, easing: Easing.out(Easing.quad) },
  pulse: { duration: 1400, easing: Easing.inOut(Easing.quad) },
} as const;
