// XP, which decides a player's rank (ranks.js). Worked out from the duel records and the Tutorial
// each time, like the badges, so nothing is stored and changing a number here changes everyone's.
//
//   a duel    (60 + 5 for each turn, up to 20) × result × streak
//             result: 1 for a win, 0.6 for a draw, 0.4 for a loss
//             streak: 10% more for each win in a row before this one, up to 50%
//   a badge   100, or 250 for a gold one
//
// After a week without any XP, some is lost each day: 2% of the way from the player's rank to the
// next. It stops at the rank's own start, so a rank is never lost.
import { badgeOf, badgesOf } from './badges.js';
import { rankFor, RANKS } from './ranks.js';

export const XP = {
  base: 60, turn: 5, maxTurns: 20,
  won: 1, draw: 0.6, lost: 0.4,
  streak: 0.1, maxStreak: 0.5,
  badge: 100, gold: 250,
  bot: 0.25, // against the practice bot; those don't count for a streak either
  sameFoe: 5, again: 0.5, // after this many duels with one player in 24 hours, half
  early: 3, // a surrender or an agreed draw before this turn is worth nothing to either player
  graceDays: 7, decay: 0.02,
};
const DAY = 24 * 60 * 60 * 1000;

// What a day without XP costs at this much XP. At the top there's no next rank: the last step's.
export function lostPerDay(xp) {
  const i = RANKS.findLastIndex((r) => xp >= r.at);
  const [from, to] = i === RANKS.length - 1 ? [i - 1, i] : [i, i + 1];
  return Math.round((RANKS[to].at - (from < 0 ? 0 : RANKS[from].at)) * XP.decay);
}
const daysLost = (since, now) => Math.max(0, Math.floor((now - since) / DAY) - XP.graceDays);
const afterRest = (xp, since, now) => {
  if (since === null) return xp;
  const floor = (rankFor(xp) || { at: 0 }).at;
  return Math.max(floor, xp - daysLost(since, now) * lostPerDay(xp));
};

// { xp, rank: its id or null, since: when they last got some, or null,
//   losing: what they lose a day now, or 0, safeUntil: when that starts, or null with nothing to lose,
//   last: their latest duel, for the result window: { startedAt, duel, streak, badges, total,
//         before and after: their XP then, rank: a new one or null } }
export function xpOf(records, name, tutorial = null, now = Date.now(), badges = badgesOf(records, name, tutorial)) {
  const events = [], byDuel = new Map();
  let streak = 0;
  const foes = new Map(); // name: when they last played
  for (const r of records.filter((x) => x && x.players && x.players[name]).sort((a, b) => a.at - b.at)) {
    const won = r.winner === name, foe = r.host === name ? r.guest : r.host;
    const recent = (foes.get(foe) || []).filter((at) => at > r.at - DAY);
    foes.set(foe, [...recent, r.at]);
    const wins = r.bot || !won ? 0 : streak;
    if (!r.bot) streak = won ? streak + 1 : 0;
    const worth = ['surrender', 'agreed'].includes(r.how) && !(r.turns >= XP.early) ? 0
      : (XP.base + XP.turn * Math.min(r.turns || 0, XP.maxTurns)) * (won ? XP.won : r.winner ? XP.lost : XP.draw) * (r.bot ? XP.bot : 1) * (recent.length >= XP.sameFoe ? XP.again : 1);
    const duel = Math.round(worth), bonus = Math.round(worth * (1 + Math.min(XP.maxStreak, XP.streak * wins))) - duel;
    const event = { at: r.at, startedAt: r.startedAt ?? null, duel, streak: bonus, badges: 0 };
    byDuel.set(r.at, event);
    events.push(event);
  }
  for (const b of badges) {
    if (!b.earned) continue;
    const worth = badgeOf(b.id).gold ? XP.gold : XP.badge;
    const event = !badgeOf(b.id).unit && !badgeOf(b.id).kept && byDuel.get(b.earned);
    if (event) event.badges += worth;
    else events.push({ at: b.earned, duel: 0, streak: 0, badges: worth, noDuel: true });
  }
  let xp = 0, since = null, last = null;
  for (const e of events.sort((a, b) => a.at - b.at)) {
    const total = e.duel + e.streak + e.badges, was = afterRest(xp, since, e.at);
    if (total) { xp = was + total; since = e.at; }
    if (e.noDuel) continue;
    const rank = rankFor(was + total);
    last = { startedAt: e.startedAt, duel: e.duel, streak: e.streak, badges: e.badges, total, before: was, after: was + total, rank: rank !== rankFor(was) ? rank.id : null };
  }
  xp = afterRest(xp, since, now);
  const rank = rankFor(xp), above = xp > (rank ? rank.at : 0);
  const safeUntil = above ? since + (XP.graceDays + 1) * DAY : null;
  return { xp, rank: rank && rank.id, since, losing: above && now >= safeUntil ? lostPerDay(xp) : 0, safeUntil, last };
}
