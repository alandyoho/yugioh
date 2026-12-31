import React, { useEffect, useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { badgeOf } from '../../server/shared/badges';
import { playerStats } from '../../backend/client';
import { palette, terminalText } from '../ui/terminal';

// A badge (server/shared/badges.js): an eight-sided plate with a line drawing. Blue, gold for the
// hard ones, gray until it's earned.
const ICONS = {
  trophy: <Path d="M29 24h22v12a11 11 0 0 1-22 0zM29 28h-7c0 8 3 11 8 11M51 28h7c0 8-3 11-8 11M40 47v8M31 57h18" />,
  crown: <Path d="M23 53h34M24 47 21 28l11 8 8-13 8 13 11-8-3 19z" />,
  heart: <><Path d="M40 57 24 41a9 9 0 0 1 16-11 9 9 0 0 1 16 11z" /><Path d="M33 41h4l3-5 3 9 2-4h3" /></>,
  bolt: <Path d="M43 20 27 44h12l-3 17 17-25H41z" />,
  flame: <Path d="M40 20c3 9 14 13 14 25a14 14 0 0 1-28 0c0-6 4-9 6-14 3 2 4 5 5 7 3-4 4-10 3-18z" />,
  chain: <><Rect x="20" y="33" width="22" height="13" rx="6.5" /><Rect x="38" y="33" width="22" height="13" rx="6.5" /></>,
  star: <Path d="m40 21 5.5 12 13 1.5-9.7 8.7 2.7 12.8L40 49.5 28.5 56l2.7-12.8-9.7-8.7 13-1.5z" />,
  swords: <Path d="m24 22 26 27M56 22 30 49M46 53l8-8M34 53l-8-8M52 51l6 6M28 51l-6 6" />,
  hourglass: <Path d="M29 21h22M29 59h22M31 21c0 12 9 14 9 19s-9 7-9 19M49 21c0 12-9 14-9 19s9 7 9 19" />,
  cards: <><Rect x="24" y="26" width="19" height="28" rx="2" /><Path d="m47 27 9 3-8 27-5-1" /></>,
  shield: <Path d="M40 21c6 4 11 5 16 5 0 16-4 27-16 34-12-7-16-18-16-34 5 0 10-1 16-5zM33 40l5 6 10-12" />,
  eye: <><Path d="M20 40c6-9 13-13 20-13s14 4 20 13c-6 9-13 13-20 13s-14-4-20-13z" /><Circle cx="40" cy="40" r="6" /></>,
  spiral: <Path d="M40 40c0-3 5-3 5 1 0 6-11 6-11-2 0-10 17-10 17 3 0 14-23 14-23-4 0-10 7-16 15-16" />,
  layers: <Path d="m40 22 18 10-18 10-18-10zM22 40l18 10 18-10M22 48l18 10 18-10" />,
  people: <><Circle cx="33" cy="33" r="6" /><Path d="M21 54c0-8 5-12 12-12s12 4 12 12M47 28a6 6 0 0 1 0 11M50 43c6 1 9 5 9 11" /></>,
  chip: <><Rect x="28" y="28" width="24" height="24" rx="3" /><Path d="M35 36v4M45 36v4M35 46h10M34 28v-7M46 28v-7M34 59v-7M46 59v-7M28 34h-7M28 46h-7M59 34h-7M59 46h-7" /></>,
};
const PLATE = '24,3 56,3 77,24 77,56 56,77 24,77 3,56 3,24';
const INNER = '26,9 54,9 71,26 71,54 54,71 26,71 9,54 9,26';
const OFF = '#7484AA';
export const badgeColor = (badge) => (badge.gold ? palette.amber : palette.cyan);

export default function Badge({ id, earned = true, size = 74 }) {
  const fill = `b${useId().replace(/[^A-Za-z0-9]/g, '')}`; // each drawing needs its own
  const badge = badgeOf(id);
  if (!badge) return null;
  const color = earned ? badgeColor(badge) : OFF;
  const small = size < 30; // beside a name: thicker lines, no inner edge
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" accessible={false}>
      <Defs>
        <LinearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={badge.gold ? palette.amber : palette.electric} stopOpacity={0.5} />
          <Stop offset="1" stopColor={palette.base} />
        </LinearGradient>
      </Defs>
      <Polygon points={PLATE} fill={earned ? `url(#${fill})` : '#0D1630'} stroke={color} strokeWidth={small ? 5 : 2} strokeOpacity={earned ? 1 : 0.6} />
      {!small && <Polygon points={INNER} fill="none" stroke={color} strokeWidth={1} strokeOpacity={0.35} />}
      <G fill="none" stroke={color} strokeWidth={small ? 5 : 2.6} strokeLinecap="round" strokeLinejoin="round">{ICONS[badge.icon]}</G>
    </Svg>
  );
}

// The badges a duel just earned, for the result window. Nothing while loading, or when there are none.
const SHOWN = 2;
export function NewBadges({ me, startedAt }) {
  const [won, setWon] = useState([]);
  useEffect(() => {
    let open = true;
    // The result can reach the phone a moment before the server has written the duel down.
    const timer = setTimeout(async () => {
      try {
        const { badges = [] } = await playerStats(me);
        if (open) setWon(badges.filter((b) => b.earned && b.duel === startedAt).map((b) => badgeOf(b.id)).filter(Boolean).sort((a, b) => Number(!!b.gold) - Number(!!a.gold)));
      } catch { /* they're on the player's page too */ }
    }, 700);
    return () => { open = false; clearTimeout(timer); };
  }, [me, startedAt]);
  if (!won.length) return null;
  const more = won.length - SHOWN;
  return (
    <View style={styles.news}>
      <Text style={styles.newsTitle}>{won.length === 1 ? 'New badge' : `${won.length} new badges`}</Text>
      {won.slice(0, SHOWN).map((b) => (
        <View key={b.id} style={styles.newsRow} accessible accessibilityLabel={`New badge: ${b.name}. ${b.how}`}>
          <Badge id={b.id} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.newsName, { color: badgeColor(b) }]}>{b.name}</Text>
            <Text style={styles.newsHow}>{b.how}</Text>
          </View>
        </View>
      ))}
      {more > 0 && <Text style={styles.newsHow}>And {more} more on your page</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  news: { marginTop: 14, padding: 12, gap: 9, borderWidth: 1, borderColor: palette.grid, backgroundColor: palette.baseDeep },
  newsTitle: { ...StyleSheet.flatten(terminalText.button), color: palette.text },
  newsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  newsName: { fontSize: 17, fontWeight: '800' },
  newsHow: { fontSize: 14, lineHeight: 18, color: palette.label },
});
