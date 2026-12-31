import React, { useEffect, useId, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { badgeOf } from '../../server/shared/badges';
import { rankInfo } from '../../server/shared/ranks';
import { playerStats } from '../../backend/client';
import { palette, terminalText } from '../ui/terminal';
import Avatar from './Avatar';
import { RANK_LOOKS } from './RankRing';

// A badge (server/shared/badges.js): an eight-sided plate with a line drawing. Blue, gold for the
// hard ones, gray until it's earned.
const ICONS = {
  trophy: <Path d="M29 24h22v12a11 11 0 0 1-22 0zM29 28h-7c0 8 3 11 8 11M51 28h7c0 8-3 11-8 11M40 47v8M31 57h18" />,
  crown: <Path d="M23 53h34M24 47 21 28l11 8 8-13 8 13 11-8-3 19z" />,
  heart: <><Path d="M40 57 24 41a9 9 0 0 1 16-11 9 9 0 0 1 16 11z" /><Path d="M33 41h4l3-5 3 9 2-4h3" /></>,
  broken: <Path d="M40 57 24 41a9 9 0 0 1 16-11 9 9 0 0 1 16 11zM40 30l-5 8 8 5-5 8 2 6" />,
  crossed: <Path d="m40 23 17 9.5L40 42l-17-9.5zM23 41l17 9.5L57 41M23 49l17 9.5L57 49M24 57l32-34" />,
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
  // One for each Type of monster.
  Dragon: <Path d="M22 26c10-3 21 0 27 8l9 3-3 7-9 1c-3 0-5 2-5 5 0 4 4 6 9 8-13 3-24-3-24-14 0-7-1-13-4-18zM44 36v1M37 29l-3-8M44 31l1-8" />,
  Spellcaster: <Path d="M40 19 28 49h24zM21 50c10 7 28 7 38 0M40 31v6M37 34h6" />,
  Warrior: <Path d="M40 20c-10 0-15 7-15 17v14l11 7V40h-7M40 20c10 0 15 7 15 17v14l-11 7V40h7M40 20v14" />,
  Machine: <><Circle cx="40" cy="40" r="12" /><Circle cx="40" cy="40" r="4" /><Path d="M40 28v-7M40 59v-7M28 40h-7M59 40h-7M31.5 31.5l-5-5M53.500 53.500l-5-5M31.500 48.500l-5 5M53.500 26.500l-5 5" /></>,
  Fiend: <Path d="M27 34c-6-3-7-8-5-14 3 5 7 7 11 8 5-2 9-2 14 0 4-1 8-3 11-8 2 6 1 11-5 14 2 12-4 21-13 25-9-4-15-13-13-25zM33 39l5 3M47 39l-5 3M35 49c3 2 7 2 10 0" />,
  Fairy: <><Path d="M38 58c-2-9-8-9-15-15-3-4-3-10-1-15 5 8 14 6 16 17M42 58c2-9 8-9 15-15 3-4 3-10 1-15-5 8-14 6-16 17" /><Path d="M32 23c0-5 16-5 16 0s-16 5-16 0z" /></>,
  Zombie: <Path d="M26 38a14 14 0 1 1 28 0c0 5-2 8-5 10v8H31v-8c-3-2-5-5-5-10zM33 38h3M44 38h3M37 56v-6M43 56v-6" />,
  Beast: <><Path d="M40 41c-7 0-12 7-12 12 0 6 7 4 12 4s12 2 12-4c0-5-5-12-12-12z" /><Circle cx="25" cy="38" r="3.500" /><Circle cx="34" cy="28" r="4" /><Circle cx="46" cy="28" r="4" /><Circle cx="55" cy="38" r="3.500" /></>,
  'Beast-Warrior': <Path d="M27 22c-3 11-2 22 4 35M38 20c-3 12-2 25 4 38M49 22c-3 11-2 22 4 35" />,
  'Winged Beast': <Path d="M21 52c2-16 14-28 38-29-2 5-5 8-10 9 2 1 4 1 6 0-3 6-8 8-13 8 2 2 4 2 6 2-6 8-16 10-27 10zM21 52l-1 6" />,
  Aqua: <Path d="M40 20c8 11 14 18 14 25a14 14 0 0 1-28 0c0-7 6-14 14-25zM33 46a7 7 0 0 0 7 7" />,
  Fish: <Path d="M20 40c7-10 21-12 31-1l8-8v18l-8-8c-10 11-24 9-31-1zM29 38v1M38 34c3 4 3 8 0 12" />,
  'Sea Serpent': <Path d="M20 52c5 5 10 5 13-1 4-9-6-14-2-23 4-8 17-7 19 2 1 5-3 9-8 8M44 30v1M41 55c5 3 14 3 18-3" />,
  Reptile: <Path d="M25 27c0-6 9-8 14-5 7 5 3 11-3 14-7 3-12 7-9 14 3 8 16 9 23 4 5-4 5-11-1-13-4-1-8 2-6 6M31 26v1M25 27l-6 3" />,
  Dinosaur: <Path d="M56 57c1-11-3-16-11-17-2-8-1-13-7-17-5-3-11-2-16 3l1 5 11 1c-2 7-3 12-2 18l-2 7h7l2-7h8l2 7zM32 26v1" />,
  Insect: <><Path d="M40 30c7 0 11 6 11 14s-4 14-11 14-11-6-11-14 4-14 11-14zM40 31v27M34 30c0-7 12-7 12 0M36 24l-5-5M44 24l5-5M29 40l-8-4M29 47h-8M31 53l-7 5M51 40l8-4M51 47h8M49 53l7 5" /></>,
  Plant: <Path d="M40 59V39M40 45c-12 1-18-5-18-16 11 0 18 5 18 16zM40 39c0-11 6-17 18-18 0 11-6 18-18 18z" />,
  Rock: <Path d="m21 54 8-20 12-9 12 8 6 21zM29 34l9 7 15-8M38 41l-3 13" />,
  Pyro: <Path d="M21 58l14-26h10l14 26zM34 40l4 5 4-4 4 5M36 26c-3-4 2-5 0-9M44 26c-3-4 2-5 0-9" />,
  Thunder: <Path d="M29 43c-6 0-9-4-9-8 0-5 4-8 9-8 2-5 6-7 11-7 7 0 11 4 12 9 5 0 8 3 8 7s-3 7-8 7M43 35l-9 12h9l-4 12" />,
  Psychic: <><Circle cx="40" cy="40" r="4" /><Path d="M31 31a13 13 0 0 0 0 18M49 31a13 13 0 0 1 0 18M25 25a21 21 0 0 0 0 30M55 25a21 21 0 0 1 0 30" /></>,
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

// What a duel just earned, for the result window: its XP, badges, and a new rank. Nothing while loading.
const SHOWN = 2;
export function DuelEarnings({ me, startedAt }) {
  const [won, setWon] = useState([]);
  const [xp, setXp] = useState(null); // this duel's (server/shared/xp.js), with your picture
  useEffect(() => {
    let open = true;
    // The result can reach the phone a moment before the server has written the duel down.
    const timer = setTimeout(async () => {
      try {
        const { badges = [], imageURL, xp: all } = await playerStats(me);
        if (!open) return;
        if (all && all.last && all.last.startedAt === startedAt) setXp({ ...all.last, imageURL });
        setWon(badges.filter((b) => b.earned && b.duel === startedAt).map((b) => badgeOf(b.id)).filter(Boolean).sort((a, b) => Number(!!b.gold) - Number(!!a.gold)));
      } catch { /* they're on the player's page too */ }
    }, 700);
    return () => { open = false; clearTimeout(timer); };
  }, [me, startedAt]);
  if (!won.length && !xp) return null;
  const rank = xp && rankInfo(xp.rank);
  const parts = xp ? [xp.duel && `Duel ${xp.duel}`, xp.streak && `Streak ${xp.streak}`, xp.badges && `${won.length === 1 ? 'Badge' : 'Badges'} ${xp.badges}`].filter(Boolean) : [];
  const more = won.length - SHOWN;
  return (
    <View style={styles.news}>
      {xp && (
        <View accessible accessibilityLabel={`${xp.total} XP. ${parts.join(', ')}`}>
          <Text style={styles.xp}>+{xp.total.toLocaleString()} XP</Text>
          {(parts.length > 1 || !xp.total) && <Text style={styles.newsHow}>{xp.total ? parts.join(' · ') : 'Surrendered too early to count'}</Text>}
        </View>
      )}
      {won.length > 0 && <Text style={styles.newsTitle}>{won.length === 1 ? 'New badge' : `${won.length} new badges`}</Text>}
      {won.slice(0, SHOWN).map((b) => (
        <View key={b.id} style={styles.newsRow} accessible accessibilityLabel={`New badge: ${b.name}. ${b.how}`}>
          <Badge id={b.id} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.newsName, { color: badgeColor(b) }]}>{b.name}</Text>
            <Text style={styles.newsHow}>{b.how}</Text>
          </View>
        </View>
      ))}
      {rank && (
        <View style={[styles.newsRow, styles.newRank]} accessible accessibilityLabel={`New rank: ${rank.name}`}>
          <Avatar imageURL={xp.imageURL} rank={rank.id} size={48} moving />
          <View style={{ flex: 1 }}>
            <Text style={[styles.newsName, { color: RANK_LOOKS[rank.id].text }]}>{rank.name} rank</Text>
            <Text style={styles.newsHow}>A new ring for your picture</Text>
          </View>
        </View>
      )}
      {more > 0 && <Text style={styles.newsHow}>And {more} more on your page</Text>}
    </View>
  );
}

// The badge for a Tutorial unit just finished, for the window at the end of a lesson.
export function UnitBadge({ unit }) {
  const badge = unit && badgeOf(`unit-${unit.id}`);
  if (!badge) return null;
  return (
    <View style={[styles.news, { alignSelf: 'stretch' }]} accessible accessibilityLabel={`New badge: ${badge.name}. ${badge.how}`}>
      <Text style={styles.newsTitle}>New badge</Text>
      <View style={styles.newsRow}>
        <Badge id={badge.id} size={48} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.newsName, { color: badgeColor(badge) }]}>{badge.name}</Text>
          <Text style={styles.newsHow}>{badge.how}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  news: { marginTop: 14, padding: 12, gap: 9, borderWidth: 1, borderColor: palette.grid, backgroundColor: palette.baseDeep },
  newsTitle: { ...StyleSheet.flatten(terminalText.button), color: palette.text },
  newsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  xp: { ...StyleSheet.flatten(terminalText.value), fontSize: 20, lineHeight: 24, color: palette.cyan },
  newRank: { paddingVertical: 10, paddingLeft: 8, gap: 18 },
  newsName: { fontSize: 17, fontWeight: '800' },
  newsHow: { fontSize: 14, lineHeight: 18, color: palette.label },
});
