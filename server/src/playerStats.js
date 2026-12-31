// Stats added up from the records of finished duels (duelRecords.js): GET /stats.
// Duels against the practice bot are kept, but don't count here.
const MIN_FOR_BEST_DECK = 3;
const outcome = (r, name) => (!r.winner ? 'draw' : r.winner === name ? 'won' : 'lost');
const real = (records) => records.filter((r) => r && !r.bot && r.players).sort((a, b) => a.at - b.at);
const other = (r, name) => (r.host === name ? r.guest : r.host);
const tally = (duels, name) => {
  const t = { played: duels.length, won: 0, lost: 0, draws: 0 };
  for (const r of duels) { const o = outcome(r, name); if (o === 'draw') t.draws += 1; else t[o] += 1; }
  return t;
};

export function statsOf(records, name) {
  const duels = real(records).filter((r) => r.players[name]);
  const totals = tally(duels, name);
  let streak = 0, bestStreak = 0, fastestWin = null, biggestHit = 0;
  const cards = new Map(), decks = new Map(), summons = {};
  for (const r of duels) {
    const facts = r.players[name], how = outcome(r, name);
    streak = how === 'won' ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
    if (how === 'won') fastestWin = fastestWin === null ? r.turns : Math.min(fastestWin, r.turns);
    biggestHit = Math.max(biggestHit, facts.bigHit || 0);
    for (const [card, n] of Object.entries(facts.cards || {})) {
      const c = cards.get(card) || { name: card, times: 0, duels: 0 };
      cards.set(card, { ...c, times: c.times + n, duels: c.duels + 1 });
    }
    for (const [kind, n] of Object.entries(facts.summons || {})) summons[kind] = (summons[kind] || 0) + n;
    if (facts.deck) {
      const d = decks.get(facts.deck) || { name: facts.deck, played: 0, won: 0, lost: 0 };
      decks.set(facts.deck, { ...d, played: d.played + 1, won: d.won + (how === 'won' ? 1 : 0), lost: d.lost + (how === 'lost' ? 1 : 0) });
    }
  }
  const decided = totals.won + totals.lost;
  // Draws count toward neither, as in winRate.
  const rate = (d) => d.won / (d.won + d.lost);
  const best = [...decks.values()].filter((d) => d.played >= MIN_FOR_BEST_DECK && d.won + d.lost).sort((a, b) => rate(b) - rate(a) || b.played - a.played)[0];
  return {
    ...totals, winRate: decided ? Math.round((100 * totals.won) / decided) : null,
    last: duels.slice(-10).map((r) => outcome(r, name)), // oldest first
    streak, bestStreak, fastestWin, biggestHit, summons,
    favoriteCard: [...cards.values()].sort((a, b) => b.times - a.times || b.duels - a.duels || a.name.localeCompare(b.name))[0] || null,
    bestDeck: best ? { name: best.name, played: best.played, won: best.won, winRate: Math.round(100 * rate(best)) } : null,
  };
}

// One player's record against another.
export function versus(records, name, foe) {
  return tally(real(records).filter((r) => r.players[name] && other(r, name) === foe), name);
}

// Against each friend, most duels first, and everyone's wins this month (UTC).
export function rivalsOf(records, name, friends, now) {
  const d = new Date(now), since = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  const month = real(records).filter((r) => r.at >= since);
  const rivals = friends.map((username) => ({ username, ...versus(records, name, username) }))
    .sort((a, b) => b.played - a.played || a.username.localeCompare(b.username));
  const ranking = [name, ...friends].map((username) => ({ username, ...tally(month.filter((r) => r.players[username]), username) }))
    .sort((a, b) => b.won - a.won || a.lost - b.lost || a.username.localeCompare(b.username));
  return { rivals, month: ranking };
}
