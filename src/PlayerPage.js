import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import defaultAvatarImage from '../assets/default-image.jpg';
import { playerStats } from '../backend/client';
import { updateUser } from './actions';
import Dialog, { DialogContent } from './components/Dialog';
import EditProfileForm from './HomePageComponents/EditProfileForm';
import AppButton from './ui/AppButton';
import { colors, type } from './ui/theme';
import { palette, terminalText } from './ui/terminal';
import { CARD_ASPECT } from './utils/cardSize';

// A player's page: your own (stats, rivals and your account), or a friend's (stats, and your record
// against them). The numbers come from the server (playerStats.js there).
const OUTCOMES = { won: { letter: 'W', label: 'won' }, lost: { letter: 'L', label: 'lost' }, draw: { letter: 'D', label: 'a draw' } };
const count = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function Panel({ label, children, style }) {
  return (
    <View style={[styles.panel, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const Number3 = ({ value, label, bright }) => (
  <View style={styles.number} accessible accessibilityLabel={`${label}: ${value}`}>
    <Text style={[styles.big, bright && { color: colors.accent }]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    <Text style={styles.label}>{label}</Text>
  </View>
);

const Fact = ({ label, value }) => (
  <View style={{ flex: 1 }}>
    <Text style={styles.label}>{label}</Text>
    <Text style={styles.value} numberOfLines={2}>{value || '—'}</Text>
  </View>
);

// Wins and losses as one bar. Nothing played: an empty one.
function ScoreBar({ won, lost }) {
  const all = won + lost;
  return (
    <View style={styles.bar}>
      {all > 0 && <View style={{ flex: won, backgroundColor: colors.accent }} />}
      {all > 0 && <View style={{ flex: lost, backgroundColor: 'rgba(255, 59, 48, 0.5)' }} />}
    </View>
  );
}

const score = ({ won, lost }) => `${won} – ${lost}`;

function Stats({ stats, mine }) {
  const { favoriteCard: card, bestDeck, last } = stats;
  if (!stats.played) {
    return (
      <Panel label="No duels yet">
        <Text style={styles.note}>{mine ? 'Finish a duel against another player and your stats start here.' : 'Their stats start with their next finished duel.'} Duels against the practice bot don't count.</Text>
      </Panel>
    );
  }
  const picture = card && card.card_images && card.card_images[0];
  return (
    <>
      <View style={styles.numbers}>
        <Number3 value={stats.played} label="Duels" />
        <Number3 value={stats.won} label="Won" bright />
        <Number3 value={stats.winRate === null ? '—' : `${stats.winRate}%`} label="Win rate" />
      </View>
      {card && (
        <Panel label="Favorite card">
          <View style={styles.favorite}>
            {picture && <Image source={{ uri: picture.image_url_small || picture.image_url }} style={styles.card} resizeMode="contain" accessible={false} />}
            <View style={{ flex: 1 }}>
              <Text style={styles.value}>{card.name}</Text>
              <Text style={styles.note}>Played {count(card.times, 'time')} in {count(card.duels, 'duel')}</Text>
            </View>
          </View>
        </Panel>
      )}
      <Panel label={last.length < 10 ? `Last ${count(last.length, 'duel')}` : 'Last 10 duels'}>
        <View style={styles.outcomes} accessible accessibilityLabel={`Oldest first: ${last.map((o) => OUTCOMES[o].label).join(', ')}`}>
          {last.map((o, i) => (
            <View key={i} style={[styles.outcome, o === 'won' && { backgroundColor: colors.accent }]}>
              <Text style={[styles.outcomeText, o === 'won' && { color: colors.onAccent }]}>{OUTCOMES[o].letter}</Text>
            </View>
          ))}
        </View>
      </Panel>
      <View style={[styles.panel, styles.pair]}>
        <Fact label="Best streak" value={stats.bestStreak ? count(stats.bestStreak, 'win') : null} />
        <Fact label="Fastest win" value={stats.fastestWin ? `Turn ${stats.fastestWin}` : null} />
      </View>
      <View style={[styles.panel, styles.pair]}>
        <Fact label="Best Deck" value={bestDeck ? `${bestDeck.name} · ${bestDeck.winRate}%` : 'After 3 duels'} />
        <Fact label="Biggest hit" value={stats.biggestHit ? stats.biggestHit.toLocaleString() : null} />
      </View>
    </>
  );
}

function Rivals({ rivals, month, me, onOpen, onChallenge }) {
  if (!rivals.length) return <Panel label="Rivals"><Text style={styles.note}>Add friends from the side menu to compare yourself with them.</Text></Panel>;
  const top = rivals[0].played ? rivals[0] : null;
  const lead = top ? top.won - top.lost : 0;
  return (
    <>
      {top && (
        <Panel label="Your biggest rival">
          <Text style={styles.value}>{top.username}</Text>
          <Text style={styles.note}>{count(top.played, 'duel')}{lead === 0 ? ", and you're level" : lead > 0 ? `, and you lead by ${lead}` : `, and they lead by ${-lead}`}</Text>
          <AppButton title="Challenge" icon="zap" style={{ marginTop: 10 }} onPress={() => onChallenge(top.username)} accessibilityLabel={`Challenge ${top.username} to a duel`} />
        </Panel>
      )}
      <Panel label="Head to head (your wins – theirs)">
        {rivals.map((r) => (
          <TouchableOpacity key={r.username} style={styles.rival} onPress={() => onOpen(r)} accessibilityRole="button" accessibilityLabel={`${r.username}: ${r.played ? `you won ${r.won} and lost ${r.lost}` : 'no duels yet'}`}>
            <Image source={r.imageURL ? { uri: r.imageURL } : defaultAvatarImage} style={styles.small} />
            <View style={{ flex: 1 }}>
              <View style={styles.line}>
                <Text style={styles.name} numberOfLines={1}>{r.username}</Text>
                {r.draws > 0 && <Text style={styles.note}>{count(r.draws, 'draw')}</Text>}
                <Text style={[styles.score, r.played > 0 && { color: r.won >= r.lost ? colors.accent : '#FF7A72' }]}>{r.played ? score(r) : 'No duels yet'}</Text>
              </View>
              <ScoreBar won={r.won} lost={r.lost} />
            </View>
          </TouchableOpacity>
        ))}
      </Panel>
      <Panel label="Wins this month">
        {month.map((r, i) => (
          <View key={r.username} style={[styles.place, r.username === me && { backgroundColor: colors.accentSoft }]} accessible>
            <Text style={styles.rank}>{month.findIndex((o) => o.won === r.won) + 1}</Text>
            <Text style={styles.name} numberOfLines={1}>{r.username === me ? 'You' : r.username}</Text>
            <Text style={styles.note}>{count(r.won, 'win')}</Text>
          </View>
        ))}
      </Panel>
    </>
  );
}

function PlayerPage({ navigation, user, updateUser: saveUser }) {
  const me = user.username;
  const username = navigation.getParam('username', me);
  const mine = username === me;
  const [tab, setTab] = useState('Stats');
  const [page, setPage] = useState(null);
  const [problem, setProblem] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState(false);
  const open = useRef(true);
  const load = useCallback(async () => {
    try {
      const got = await playerStats(me, username);
      if (open.current) { setPage(got); setProblem(null); }
    } catch (err) {
      if (open.current) setProblem(err.message);
    }
    if (open.current) setRefreshing(false);
  }, [me, username]);
  useEffect(() => {
    open.current = true;
    load();
    return () => { open.current = false; };
  }, [load]);

  const picture = mine ? user.imageURL : (page && page.imageURL) || navigation.getParam('imageURL', null);
  const challenge = (name) => navigation.navigate('HomePage', { invite: name, inviteAt: Date.now() });
  const see = (r) => navigation.push('PlayerPage', { username: r.username, imageURL: r.imageURL });
  return (
    <LinearGradient colors={[palette.gridDeep, colors.backdrop]} end={{ x: 0.5, y: 0.6 }} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="chevron-left" size={28} color={colors.accent} />
          </TouchableOpacity>
          <Image source={picture ? { uri: picture } : defaultAvatarImage} style={styles.avatar} />
          <Text style={styles.player} numberOfLines={1}>{username}</Text>
          {mine && <AppButton size="small" variant="secondary" icon="edit-2" title="Edit" onPress={() => setEditing(true)} accessibilityLabel="Edit your profile" />}
        </View>
        {mine && (
          <View style={styles.tabs} accessibilityRole="tablist">
            {['Stats', 'Rivals'].map((t) => (
              <TouchableOpacity key={t} style={[styles.tab, t === tab && styles.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: t === tab }} accessibilityLabel={t}>
                <Text style={[styles.tabText, t === tab && { color: colors.onAccent }]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        <ScrollView contentContainerStyle={styles.body} indicatorStyle="white"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={() => { setRefreshing(true); load(); }} />}>
          {problem && <Panel label="Couldn't load the stats"><Text style={styles.note}>{problem} Pull down to try again.</Text></Panel>}
          {!page && !problem && <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 60 }} />}
          {page && page.versus && (
            <Panel label="You against them">
              <Text style={styles.value}>{page.versus.played ? `You won ${page.versus.won}, lost ${page.versus.lost}${page.versus.draws ? ` and drew ${page.versus.draws}` : ''}` : 'No duels yet'}</Text>
              {page.versus.played > 0 && <ScoreBar won={page.versus.won} lost={page.versus.lost} />}
              <AppButton title="Challenge" icon="zap" style={{ marginTop: 12 }} onPress={() => challenge(username)} accessibilityLabel={`Challenge ${username} to a duel`} />
            </Panel>
          )}
          {page && (tab === 'Stats' || !mine) && <Stats stats={page.stats} mine={mine} />}
          {page && mine && tab === 'Rivals' && <Rivals rivals={page.rivals} month={page.month} me={me} onOpen={see} onChallenge={challenge} />}
        </ScrollView>
      </SafeAreaView>
      <Dialog visible={editing} width={0.88} height={600} onTouchOutside={() => setEditing(false)}>
        <DialogContent style={styles.edit}><EditProfileForm user={user} updateUser={saveUser} /></DialogContent>
      </Dialog>
    </LinearGradient>
  );
}

export default connect(({ user }) => ({ user }), { updateUser })(PlayerPage);

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, paddingTop: 6, paddingBottom: 10 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.surfaceAlt },
  player: { ...StyleSheet.flatten(type.heading), flex: 1, textAlign: 'left', marginHorizontal: 12, fontSize: 23 },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 4 },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 4 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  tabText: { ...terminalText.button, color: colors.textMuted },
  body: { padding: 16, paddingTop: 8, paddingBottom: 48, gap: 11 },
  panel: { backgroundColor: 'rgba(11, 17, 30, 0.92)', borderWidth: 1, borderColor: palette.grid, borderLeftWidth: 2, borderLeftColor: colors.accent, padding: 13 },
  pair: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 13, fontWeight: '600', color: colors.textMuted, letterSpacing: 0.3 },
  value: { fontSize: 18, fontWeight: '700', color: colors.text, marginTop: 4 },
  note: { fontSize: 14, lineHeight: 19, color: colors.textMuted, marginTop: 3 },
  numbers: { flexDirection: 'row', gap: 9 },
  number: { flex: 1, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, backgroundColor: 'rgba(11, 17, 30, 0.92)', borderWidth: 1, borderColor: palette.grid },
  big: { ...terminalText.value, fontSize: 30, lineHeight: 36, fontWeight: '700' },
  favorite: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 9 },
  card: { width: 66, height: 66 / CARD_ASPECT },
  outcomes: { flexDirection: 'row', gap: 6, marginTop: 9 },
  outcome: { flex: 1, maxWidth: 34, height: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C2947' },
  outcomeText: { fontSize: 14, fontWeight: '800', color: '#A9B7D6' },
  rival: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, minHeight: 52 },
  small: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  score: { ...terminalText.value, fontSize: 15, lineHeight: 20, color: colors.textMuted },
  bar: { flexDirection: 'row', height: 7, marginTop: 6, backgroundColor: '#1C2947', overflow: 'hidden' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42, paddingHorizontal: 8, marginTop: 4 },
  rank: { ...terminalText.value, fontSize: 16, lineHeight: 20, color: colors.textMuted, minWidth: 20 },
  edit: { flex: 1, paddingTop: 14, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start' },
});
