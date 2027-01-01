import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import { duelHistory, playerStats, showBadge } from '../backend/client';
import { BADGES, badgeOf } from '../server/shared/badges';
import { nextRank, rankFor, rankInfo, RANKS } from '../server/shared/ranks';
import { XP } from '../server/shared/xp';
import { syncDone } from './tutorial/progress';
import { updateUser } from './actions';
import Avatar from './components/Avatar';
import { RANK_LOOKS } from './components/RankRing';
import Badge, { badgeColor } from './components/Badge';
import Alert from './components/duelAlert';
import Dialog, { DialogContent } from './components/Dialog';
import EditProfileForm from './HomePageComponents/EditProfileForm';
import AppButton from './ui/AppButton';
import { colors, type } from './ui/theme';
import { palette, terminalText } from './ui/terminal';
import { CARD_ASPECT } from './utils/cardSize';
import { PlayerName } from './components/NameText';
import { shown as nameOf } from './utils/playerNames';
import { BADGE_FILTERS, badgeGroups } from './utils/badgeFilters.js';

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
          <Text style={styles.value}><PlayerName username={top.username} /></Text>
          <Text style={styles.note}>{count(top.played, 'duel')}{lead === 0 ? ", and you're level" : lead > 0 ? `, and you lead by ${lead}` : `, and they lead by ${-lead}`}</Text>
          <AppButton title="Challenge" icon="zap" style={{ marginTop: 10 }} onPress={() => onChallenge(top.username)} accessibilityLabel={`Challenge ${nameOf(top.username)} to a duel`} />
        </Panel>
      )}
      <Panel label="Head to head (your wins – theirs)">
        {rivals.map((r) => (
          <TouchableOpacity key={r.username} style={styles.rival} onPress={() => onOpen(r)} accessibilityRole="button" accessibilityLabel={`${nameOf(r.username)}: ${r.played ? `you won ${r.won} and lost ${r.lost}` : 'no duels yet'}`}>
            <Avatar imageURL={r.imageURL} rank={r.rank} size={40} style={styles.small} />
            <View style={{ flex: 1 }}>
              <View style={styles.line}>
                <Text style={styles.name} numberOfLines={1}><PlayerName username={r.username} /></Text>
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
            <Text style={styles.name} numberOfLines={1}>{r.username === me ? 'You' : <PlayerName username={r.username} />}</Text>
            <Text style={styles.note}>{count(r.won, 'win')}</Text>
          </View>
        ))}
      </Panel>
    </>
  );
}

// Your finished duels, to step through (DuelHistoryPage).
function History({ duels, problem, onOpen }) {
  if (problem) return <Panel label="Couldn't load your duels"><Text style={styles.note}>{problem} Pull down to try again.</Text></Panel>;
  if (!duels) return <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 60 }} />;
  if (!duels.length) return <Panel label="No duels yet"><Text style={styles.note}>Finish a duel and you can step through it here, move by move.</Text></Panel>;
  const when = (at) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  return (
    <Panel label="Tap a duel to step through it">
      {duels.map((d) => (
        <TouchableOpacity key={d.id} style={styles.rival} onPress={() => onOpen(d)} accessibilityRole="button"
          accessibilityLabel={`${OUTCOMES[d.outcome].label} against ${nameOf(d.opponent)}, ${when(d.at)}, ${count(d.turns, 'turn')}`}>
          <Avatar imageURL={d.imageURL} rank={d.rank} size={40} style={styles.small} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.name, { flex: 0 }]} numberOfLines={1}><PlayerName username={d.opponent} /></Text>
            <Text style={styles.note} numberOfLines={1}>{[when(d.at), count(d.turns, 'turn'), d.match && `Duel ${d.match} of a Match`, d.deck].filter(Boolean).join(' · ')}</Text>
          </View>
          <View style={[styles.outcome, { flex: 0, width: 34 }, d.outcome === 'won' && { backgroundColor: colors.accent }]}>
            <Text style={[styles.outcomeText, d.outcome === 'won' && { color: colors.onAccent }]}>{OUTCOMES[d.outcome].letter}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </Panel>
  );
}

const day = (at) => new Date(at).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

const DAY = 24 * 60 * 60 * 1000;
const xpText = (n) => `${n.toLocaleString()} XP`;

// Where they are on the ladder of ranks, and what's next. Each ring around their own picture.
function Rank({ xp: { xp, losing, safeUntil }, picture, mine }) {
  const now = rankFor(xp), next = nextRank(xp);
  const from = now ? now.at : 0;
  const days = safeUntil ? Math.ceil((safeUntil - Date.now()) / DAY) : 0;
  const floor = now ? `You can't drop below ${now.name}.` : '';
  return (
    <Panel label={mine ? 'Your rank' : 'Their rank'}>
      <View style={styles.line}>
        <Text style={[styles.value, { flex: 1 }, now && { color: RANK_LOOKS[now.id].text }]}>{now ? now.name : 'No rank yet'}</Text>
        <Text style={[styles.score, { color: colors.text }]}>{xpText(xp)}</Text>
      </View>
      {next && <View style={styles.rankBar}><View style={{ height: '100%', width: `${(100 * (xp - from)) / (next.at - from)}%`, backgroundColor: RANK_LOOKS[next.id].text }} /></View>}
      <Text style={styles.note}>{next ? `${xpText(next.at - xp)} to ${next.name}` : 'The highest rank there is'}</Text>
      {mine && losing > 0 && <Text style={[styles.note, { color: palette.amber }]}>You're losing {xpText(losing)} a day. Finish a duel to stop it. {floor}</Text>}
      {mine && !losing && days > 0 && days <= 3 && <Text style={[styles.note, { color: palette.amber }]}>Earn some XP within {count(days, 'day')}, or you'll start to lose it. {floor}</Text>}
      <View style={styles.ranks}>
        {RANKS.map((r) => (
          <View key={r.id} style={[styles.rankStep, xp < r.at && { opacity: 0.5 }]} accessible
            accessibilityLabel={`${r.name}: ${xpText(r.at)}${now && r.id === now.id ? (mine ? '. Your rank' : '. Their rank') : ''}`}>
            <Avatar imageURL={picture} rank={r.id} size={54} moving={xp >= r.at} />
            <Text style={[styles.rankStepName, { color: RANK_LOOKS[r.id].text }]}>{r.name}</Text>
            <Text style={styles.badgeNote}>{xpText(r.at)}</Text>
          </View>
        ))}
      </View>
      {mine && <Text style={[styles.note, { marginTop: 14 }]}>Duels and badges earn XP. Wins, streaks and longer duels earn more. After {count(XP.graceDays, 'day')} without any you lose a little each day, but never your rank.</Text>}
    </Panel>
  );
}

// All of them, in groups, with filters above (badgeFilters.js).
function Badges({ badges, shown, filter, onFilter, onOpen }) {
  const byId = Object.fromEntries(badges.map((b) => [b.id, b]));
  const all = BADGES.filter((b) => byId[b.id]).map((b) => ({ ...b, ...byId[b.id] }));
  const groups = badgeGroups(all, filter);
  const filters = (
    <View key="filters" style={styles.filters} accessibilityRole="tablist">
      {BADGE_FILTERS.map(({ id, name, has }) => {
        const on = id === filter, n = all.filter(has).length;
        return (
          <TouchableOpacity key={id} style={[styles.filter, on && styles.tabOn]} onPress={() => onFilter(id)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${name}: ${count(n, 'badge')}`}>
            <Text style={[styles.filterText, on && { color: colors.onAccent }]} numberOfLines={1} adjustsFontSizeToFit>{name}</Text>
            <Text style={[styles.filterCount, on && { color: colors.onAccent }]}>{n}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
  if (!groups.length) return [filters, <Text key="none" style={[styles.note, styles.none]}>{BADGE_FILTERS.find((f) => f.id === filter).none}</Text>];
  return [filters, ...groups.map(({ title, list }) => (
    <React.Fragment key={title}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.badges}>
        {list.map((b) => {
          const part = b.progress && !b.earned;
          return (
            <TouchableOpacity key={b.id} style={styles.badge} onPress={() => onOpen(b)} accessibilityRole="button"
              accessibilityLabel={`${b.name}. ${b.how}. ${b.earned ? 'Earned' : part ? `${b.have} of ${b.goal}` : 'Not earned yet'}${b.id === shown ? '. Shown in duels' : ''}`}>
              <Badge id={b.id} earned={!!b.earned} />
              <Text style={[styles.badgeName, !b.earned && { color: colors.textMuted }]} numberOfLines={2}>{b.name}</Text>
              {b.id === shown && <Text style={[styles.badgeNote, { color: colors.accent }]}>In duels</Text>}
              {part && (
                <>
                  <View style={styles.progress}><View style={{ height: '100%', width: `${(100 * b.have) / b.goal}%`, backgroundColor: badgeColor(b) }} /></View>
                  <Text style={styles.badgeNote}>{b.have} of {b.goal}</Text>
                </>
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    </React.Fragment>
  ))];
}

// One badge up close. Your own earned ones can go beside your name in duels.
function BadgeDetail({ badge, mine, shown, saving, onShow }) {
  return (
    <View style={styles.detail}>
      <Badge id={badge.id} earned={!!badge.earned} size={132} />
      <Text style={[styles.detailName, { color: badge.earned ? badgeColor(badge) : colors.text }]}>{badge.name}</Text>
      <Text style={styles.detailHow}>{badge.how}</Text>
      <Text style={styles.note}>{badge.earned ? `Earned ${day(badge.earned)}` : badge.progress ? `${badge.have} of ${badge.goal} so far` : 'Not earned yet'}</Text>
      {mine && !!badge.earned && (
        <AppButton title={shown ? 'Stop showing in duels' : 'Show in duels'} variant={shown ? 'secondary' : 'primary'} loading={saving}
          onPress={() => onShow(shown ? null : badge.id)} style={{ marginTop: 18, alignSelf: 'stretch' }} />
      )}
    </View>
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
  const [looking, setLooking] = useState(null);
  const [filter, setFilter] = useState('all'); // of the badges
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState({});
  const open = useRef(true);
  const load = useCallback(async () => {
    try {
      // Lessons finished without a connection count too.
      if (mine) await syncDone(me);
      const got = await playerStats(me, username);
      if (open.current) { setPage(got); setProblem(null); }
    } catch (err) {
      if (open.current) setProblem(err.message);
    }
    if (open.current) setRefreshing(false);
  }, [me, mine, username]);
  const loadHistory = useCallback(async () => {
    try {
      const { duels } = await duelHistory(me);
      if (open.current) setHistory({ duels });
    } catch (err) {
      if (open.current) setHistory((h) => ({ ...h, problem: err.message }));
    }
  }, [me]);
  useEffect(() => { if (tab === 'History') loadHistory(); }, [tab, loadHistory]);
  useEffect(() => {
    open.current = true;
    load();
    return () => { open.current = false; };
  }, [load]);

  const picture = mine ? user.imageURL : (page && page.imageURL) || navigation.getParam('imageURL', null);
  const rank = page ? page.rank : navigation.getParam('rank', null);
  const challenge = (name) => navigation.navigate('HomePage', { invite: name, inviteAt: Date.now() });
  const shown = page && page.badge;
  const show = async (badge) => {
    setSaving(true);
    try {
      await showBadge(me, badge);
      saveUser({ badge });
      setPage((p) => ({ ...p, badge }));
      setLooking(null);
    } catch (err) {
      Alert.alert("Couldn't change your badge", err.message);
    }
    setSaving(false);
  };
  const see = (r) => navigation.push('PlayerPage', { username: r.username, imageURL: r.imageURL, rank: r.rank });
  return (
    <LinearGradient colors={[palette.gridDeep, colors.backdrop]} end={{ x: 0.5, y: 0.6 }} style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
            <Icon name="chevron-left" size={28} color={colors.accent} />
          </TouchableOpacity>
          <Avatar imageURL={picture} rank={rank} size={56} moving edge style={styles.avatar} />
          <View style={{ flex: 1, marginHorizontal: 12 }}>
            <Text style={styles.player} numberOfLines={1}><PlayerName username={username} /></Text>
            {rankInfo(rank) && <Text style={[styles.rankName, { color: RANK_LOOKS[rank].text }]}>{rankInfo(rank).name} rank</Text>}
            {badgeOf(shown) && (
              <View style={styles.wearing} accessible accessibilityLabel={`Badge: ${badgeOf(shown).name}`}>
                <Badge id={shown} size={18} />
                <Text style={styles.wearingName} numberOfLines={1}>{badgeOf(shown).name}</Text>
              </View>
            )}
          </View>
          {mine && <AppButton size="small" variant="secondary" icon="edit-2" title="Edit" onPress={() => setEditing(true)} accessibilityLabel="Edit your profile" />}
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {['Stats', 'Rank', 'Badges', ...(mine ? ['Rivals', 'History'] : [])].map((t) => (
            <TouchableOpacity key={t} style={[styles.tab, t === tab && styles.tabOn]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: t === tab }} accessibilityLabel={t}>
              <Text style={[styles.tabText, t === tab && { color: colors.onAccent }]} numberOfLines={1} adjustsFontSizeToFit>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <ScrollView key={tab} contentContainerStyle={styles.body} indicatorStyle="white"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.accent} onRefresh={() => { setRefreshing(true); load(); if (tab === 'History') loadHistory(); }} />}>
          {problem && <Panel label="Couldn't load the stats"><Text style={styles.note}>{problem} Pull down to try again.</Text></Panel>}
          {!page && !problem && tab !== 'History' && <ActivityIndicator color={colors.accent} size="large" style={{ marginTop: 60 }} />}
          {page && page.versus && tab === 'Stats' && (
            <Panel label="You against them">
              <Text style={styles.value}>{page.versus.played ? `You won ${page.versus.won}, lost ${page.versus.lost}${page.versus.draws ? ` and drew ${page.versus.draws}` : ''}` : 'No duels yet'}</Text>
              {page.versus.played > 0 && <ScoreBar won={page.versus.won} lost={page.versus.lost} />}
              <AppButton title="Challenge" icon="zap" style={{ marginTop: 12 }} onPress={() => challenge(username)} accessibilityLabel={`Challenge ${nameOf(username)} to a duel`} />
            </Panel>
          )}
          {page && tab === 'Stats' && <Stats stats={page.stats} mine={mine} />}
          {page && page.xp && tab === 'Rank' && <Rank xp={page.xp} picture={picture} mine={mine} />}
          {page && tab === 'Badges' && <Badges badges={page.badges || []} shown={shown} filter={filter} onFilter={setFilter} onOpen={setLooking} />}
          {page && mine && tab === 'Rivals' && <Rivals rivals={page.rivals} month={page.month} me={me} onOpen={see} onChallenge={challenge} />}
          {mine && tab === 'History' && <History duels={history.duels} problem={history.problem} onOpen={(d) => navigation.push('DuelHistoryPage', { id: d.id, username: me })} />}
        </ScrollView>
      </SafeAreaView>
      <Dialog visible={editing} width={0.88} height={600} onTouchOutside={() => setEditing(false)}>
        <DialogContent style={styles.edit}><EditProfileForm rank={rank} user={user} updateUser={saveUser} /></DialogContent>
      </Dialog>
      <Dialog visible={!!looking} width={0.82} onTouchOutside={() => setLooking(null)}>
        <DialogContent>{looking && <BadgeDetail badge={looking} mine={mine} shown={looking.id === shown} saving={saving} onShow={show} />}</DialogContent>
      </Dialog>
    </LinearGradient>
  );
}

export default connect(({ user }) => ({ user }), { updateUser })(PlayerPage);

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 16, paddingTop: 6, paddingBottom: 10 },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  avatar: { marginVertical: 8, marginLeft: 6, marginRight: 6 },
  player: { ...StyleSheet.flatten(type.heading), textAlign: 'left', fontSize: 23 },
  wearing: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  wearingName: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.textMuted },
  rankName: { fontSize: 15, fontWeight: '700', marginTop: 1 },
  rankBar: { height: 7, marginTop: 10, backgroundColor: '#1C2947', overflow: 'hidden' },
  ranks: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 20, marginTop: 24, marginBottom: 4 },
  rankStep: { width: '33.33%', alignItems: 'center' },
  rankStepName: { marginTop: 14, fontSize: 15, fontWeight: '800' },
  filters: { flexDirection: 'row', gap: 6, marginTop: 6 },
  filter: { flex: 1, minHeight: 52, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 4 },
  filterText: { fontSize: 14, fontWeight: '700', color: colors.textMuted },
  filterCount: { fontSize: 13, fontWeight: '600', color: colors.textMuted, fontVariant: ['tabular-nums'], marginTop: 1 },
  none: { textAlign: 'center', marginTop: 24 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18 },
  badge: { width: '33.33%', alignItems: 'center', paddingHorizontal: 4 },
  badgeName: { marginTop: 6, fontSize: 14, lineHeight: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
  badgeNote: { marginTop: 3, fontSize: 13, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  progress: { width: '64%', height: 4, marginTop: 6, backgroundColor: '#1C2947' },
  detail: { alignItems: 'center', paddingTop: 22, paddingHorizontal: 4 },
  detailName: { marginTop: 12, fontSize: 23, fontWeight: '800', textAlign: 'center' },
  detailHow: { marginTop: 6, fontSize: 16, lineHeight: 22, color: colors.text, textAlign: 'center' },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 16, paddingBottom: 4 },
  tab: { flex: 1, height: 44, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 4 },
  tabOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  // Five have to fit across a small phone.
  tabText: { ...terminalText.button, fontSize: 13, letterSpacing: 0, color: colors.textMuted },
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
  small: { margin: 4 },
  line: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  score: { ...terminalText.value, fontSize: 15, lineHeight: 20, color: colors.textMuted },
  bar: { flexDirection: 'row', height: 7, marginTop: 6, backgroundColor: '#1C2947', overflow: 'hidden' },
  place: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42, paddingHorizontal: 8, marginTop: 4 },
  rank: { ...terminalText.value, fontSize: 16, lineHeight: 20, color: colors.textMuted, minWidth: 20 },
  edit: { flex: 1, paddingTop: 14, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start' },
});
