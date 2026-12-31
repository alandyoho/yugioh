import { TUTORIAL_UNITS } from './tutorial-units.js';

// Badges, earned in finished duels against other players, and in the Tutorial. The server works the first out from the
// duel records each time (server/src/duelRecords.js), so nothing is stored but the one a player
// chose to show (users/<name>.badge), and a new badge also counts duels already played.
//
// Each has a goal and a count that only goes up; it's earned in the duel that reaches the goal.
//   gold      a hard one
//   type      the Type of monster it's about
//   unit      the Tutorial unit it's for (its count is of lessons finished)
//   kept      about Decks or friends: counted and kept by the server (server/src/milestones.js)
//   progress  show how far along it is ("12 of 25"); for the others it's done or it isn't
//   count     (t: the running totals below) => a number

const newTotals = () => ({
  played: 0, won: 0, streak: 0, bestStreak: 0, second: 0, summons: { fusion: 0, ritual: 0, synchro: 0, xyz: 0 }, inOneDuel: 0,
  chain: 0, bigHit: 0, bigTurn: 0, cards: {}, types: {}, decks: new Set(), foes: {}, sweeps: 0, bot: 0,
  lessons: [], built: 0, friends: 0, losing: 0, worstRun: 0, noExtra: 0, exodia: 0, deckOut: 0, fast: 0, long: 0, untouched: 0, comeback: 0, wire: 0,
});
// Badges for winning with a Deck of one Type of monster: its Main Deck has at least 10 monsters, and at
// least 80% are that Type. (Divine-Beast has only three cards.)
const TYPES = {
  Dragon: 'Dragon Tamer', Spellcaster: 'Hocus Pocus', Warrior: 'Battle-Hardened', Machine: 'Well-Oiled Machine', Fiend: 'Deal with the Devil',
  Fairy: 'Heaven Sent', Zombie: 'Back from the Dead', Beast: 'Animal Instinct', 'Beast-Warrior': 'Fist and Fang', 'Winged Beast': 'Winging It',
  Aqua: 'Making Waves', Fish: 'Catch of the Day', 'Sea Serpent': 'Deep Trouble', Reptile: 'Cold-Blooded', Dinosaur: 'Not Extinct', Insect: 'Bug Collector',
  Plant: 'Green Thumb', Rock: 'Rock Solid', Pyro: 'Playing with Fire', Thunder: 'Shock Value', Psychic: 'Mind Over Matter',
};
export const TYPE_MIN = 10, TYPE_SHARE = 0.8;
// types: { Type: how many monsters of the Main Deck } (duelRecords.js). Its one main Type, or null.
export function mainType(types) {
  const all = Object.values(types || {}).reduce((a, b) => a + b, 0);
  const found = all >= TYPE_MIN && Object.entries(types).find(([, n]) => n / all >= TYPE_SHARE);
  return found ? found[0] : null;
}

// One for each unit of the Tutorial (tutorial-units.js): its name and icon.
const UNIT_BADGES = [
  ['first-blood-unit', 'First Blood', 'swords'], ['hold-the-line', 'Hold the Line', 'shield'], ['spells-and-traps', 'Spellbound', 'star'],
  ['the-turn', 'Your Move', 'hourglass'], ['chains', 'Last In, First Out', 'chain'], ['the-extra-deck', 'Beyond the Deck', 'layers'],
  ['card-text', 'The Fine Print', 'eye'], ['battle', 'Battle Ready', 'bolt'], ['strategy', 'Big Brain', 'Psychic'],
  ['deck-building', 'Deck Architect', 'cards'], ['mastery', 'Worthy Rival', 'crown'], ['encore', 'Encore', 'trophy'],
];

const most = (o) => Math.max(0, ...Object.values(o));

export const BADGES = [
  { id: 'first-win', name: 'First Win', how: 'Win a duel', icon: 'trophy', goal: 1, count: (t) => t.won },
  { id: 'wins-10', name: 'Duelist', how: 'Win 10 duels', icon: 'trophy', goal: 10, progress: true, count: (t) => t.won },
  { id: 'wins-25', name: 'Finalist', how: 'Win 25 duels', icon: 'trophy', goal: 25, progress: true, count: (t) => t.won },
  { id: 'wins-50', name: 'Champion', how: 'Win 50 duels', icon: 'crown', goal: 50, progress: true, count: (t) => t.won },
  { id: 'wins-100', name: 'King of Games', how: 'Win 100 duels', icon: 'crown', gold: true, goal: 100, progress: true, count: (t) => t.won },
  { id: 'streak-3', name: 'Hat Trick', how: 'Win 3 duels in a row', icon: 'flame', goal: 3, progress: true, count: (t) => t.bestStreak },
  { id: 'streak-5', name: 'Unstoppable', how: 'Win 5 duels in a row', icon: 'flame', goal: 5, progress: true, count: (t) => t.bestStreak },
  { id: 'streak-10', name: 'On Fire', how: 'Win 10 duels in a row', icon: 'flame', gold: true, goal: 10, progress: true, count: (t) => t.bestStreak },
  { id: 'losses-10', name: 'Epic Loser', how: 'Lose 10 duels in a row', icon: 'broken', goal: 10, progress: true, count: (t) => t.worstRun },
  { id: 'heart', name: 'Down to the Wire', how: 'Win after falling below 500 Life Points', icon: 'heart', gold: true, goal: 1, count: (t) => t.comeback },
  { id: 'wire', name: 'Heart of the Cards', how: 'Win with 100 Life Points or fewer left', icon: 'heart', gold: true, goal: 1, count: (t) => t.wire },
  { id: 'untouched', name: 'Untouchable', how: 'Win without ever falling below 8,000 Life Points', icon: 'shield', gold: true, goal: 1, count: (t) => t.untouched },
  { id: 'exodia', name: 'Obliterate!', how: 'Win with Exodia', icon: 'eye', gold: true, goal: 1, count: (t) => t.exodia },
  { id: 'deck-out', name: 'Nothing Left', how: 'Win because your opponent ran out of cards', icon: 'cards', goal: 1, count: (t) => t.deckOut },
  { id: 'fast', name: 'Blitz', how: 'Win by turn 3', icon: 'bolt', goal: 1, count: (t) => t.fast },
  { id: 'long', name: 'Long Game', how: 'Win after turn 20', icon: 'hourglass', goal: 1, count: (t) => t.long },
  { id: 'second', name: 'Second Wind', how: 'Win 5 duels going second', icon: 'hourglass', goal: 5, progress: true, count: (t) => t.second },
  { id: 'hit-3000', name: 'Heavy Hitter', how: 'Deal 3,000 damage in one hit', icon: 'swords', goal: 3000, count: (t) => t.bigHit },
  { id: 'hit-5000', name: 'Devastator', how: 'Deal 5,000 damage in one hit', icon: 'swords', gold: true, goal: 5000, count: (t) => t.bigHit },
  { id: 'one-turn', name: 'One Turn', how: 'Deal 8,000 damage in one turn', icon: 'bolt', gold: true, goal: 8000, count: (t) => t.bigTurn },
  { id: 'chain-3', name: 'Quick Thinking', how: 'Take part in a Chain of 3', icon: 'chain', goal: 3, count: (t) => t.chain },
  { id: 'chain-4', name: 'Chain Reaction', how: 'Take part in a Chain of 4', icon: 'chain', goal: 4, count: (t) => t.chain },
  { id: 'chain-6', name: 'Chain Master', how: 'Take part in a Chain of 6', icon: 'chain', gold: true, goal: 6, count: (t) => t.chain },
  { id: 'fusion-1', name: 'Polymerized', how: 'Fusion Summon a monster', icon: 'spiral', goal: 1, count: (t) => t.summons.fusion },
  { id: 'fusion-25', name: 'Fusion Master', how: 'Fusion Summon 25 monsters', icon: 'spiral', goal: 25, progress: true, count: (t) => t.summons.fusion },
  { id: 'ritual-1', name: 'Ancient Rite', how: 'Ritual Summon a monster', icon: 'eye', goal: 1, count: (t) => t.summons.ritual },
  { id: 'synchro-1', name: 'In Tune', how: 'Synchro Summon a monster', icon: 'star', goal: 1, count: (t) => t.summons.synchro },
  { id: 'synchro-25', name: 'Synchro Star', how: 'Synchro Summon 25 monsters', icon: 'star', goal: 25, progress: true, count: (t) => t.summons.synchro },
  { id: 'xyz-1', name: 'Overlay', how: 'Xyz Summon a monster', icon: 'layers', goal: 1, count: (t) => t.summons.xyz },
  { id: 'xyz-25', name: 'Overlay Master', how: 'Xyz Summon 25 monsters', icon: 'layers', goal: 25, progress: true, count: (t) => t.summons.xyz },
  { id: 'all-kinds', name: 'Full Spectrum', how: 'Fusion, Ritual, Synchro and Xyz Summon at least once each', icon: 'star', gold: true, goal: 4, progress: true, count: (t) => Object.values(t.summons).filter(Boolean).length },
  { id: 'storm', name: 'Summoning Storm', how: 'Summon 5 monsters from your Extra Deck in one duel', icon: 'layers', goal: 5, count: (t) => t.inOneDuel },
  { id: 'no-extra', name: "Don't Need It", how: 'Win without your Extra Deck against someone who Summoned from theirs', icon: 'crossed', gold: true, goal: 1, count: (t) => t.noExtra },
  { id: 'signature', name: 'Signature Card', how: 'Play the same card 25 times', icon: 'cards', goal: 25, progress: true, count: (t) => most(t.cards) },
  { id: 'variety', name: 'Collector', how: 'Play 200 different cards', icon: 'cards', gold: true, goal: 200, progress: true, count: (t) => Object.keys(t.cards).length },
  { id: 'decks-3', name: 'Deck Doctor', how: 'Win with 3 different Decks', icon: 'cards', goal: 3, progress: true, count: (t) => t.decks.size },
  { id: 'sweep', name: 'Match Champion', how: 'Win a Match 2–0', icon: 'crown', goal: 1, count: (t) => t.sweeps },
  { id: 'rival-10', name: 'Rivalry', how: 'Duel the same player 10 times', icon: 'swords', goal: 10, progress: true, count: (t) => most(t.foes) },
  { id: 'foes-5', name: 'New Faces', how: 'Duel 5 different players', icon: 'people', goal: 5, progress: true, count: (t) => Object.keys(t.foes).length },
  { id: 'played-10', name: 'Regular', how: 'Play 10 duels', icon: 'shield', goal: 10, progress: true, count: (t) => t.played },
  { id: 'played-100', name: 'Duelist for Life', how: 'Play 100 duels', icon: 'shield', gold: true, goal: 100, progress: true, count: (t) => t.played },
  ...Object.entries(TYPES).map(([type, name]) => ({
    id: `type-${type.toLowerCase().replace(' ', '-')}`, name, how: `Win with a Deck of 10 or more monsters, at least 80% of them ${type}`, icon: type, type, goal: 1, count: (t) => t.types[type] || 0,
  })),
  { id: 'bot', name: 'Training Day', how: 'Beat the practice bot', icon: 'chip', goal: 1, count: (t) => t.bot },
  { id: 'built-1', name: 'Grand Design', how: 'Build a Deck of your own, with 40 or more cards', icon: 'cards', kept: true, goal: 1, count: (t) => t.built },
  { id: 'built-5', name: 'Stacked Deck', how: 'Build 5 different Decks', icon: 'cards', kept: true, goal: 5, progress: true, count: (t) => t.built },
  { id: 'built-10', name: 'Full Arsenal', how: 'Build 10 different Decks', icon: 'layers', kept: true, gold: true, goal: 10, progress: true, count: (t) => t.built },
  { id: 'friends-1', name: 'Tag Team', how: 'Make a friend', icon: 'people', kept: true, goal: 1, count: (t) => t.friends },
  { id: 'friends-5', name: 'Full Party', how: 'Make 5 friends', icon: 'people', kept: true, goal: 5, progress: true, count: (t) => t.friends },
  { id: 'friends-10', name: 'Friendship Speech', how: 'Make 10 friends', icon: 'heart', kept: true, gold: true, goal: 10, progress: true, count: (t) => t.friends },
  ...UNIT_BADGES.map(([unit, name, icon], i) => {
    const { lessons } = TUTORIAL_UNITS.find(({ id }) => id === unit);
    return { id: `unit-${unit}`, name, how: `Finish Unit ${i + 1} of the Tutorial`, icon, unit, gold: unit === 'mastery', goal: lessons.length, progress: true, count: (t) => lessons.filter((id) => t.lessons.includes(id)).length };
  }),
];
const BY_ID = Object.fromEntries(BADGES.map((b) => [b.id, b]));
export const badgeOf = (id) => (Object.hasOwn(BY_ID, id) ? BY_ID[id] : null);

// Monsters Summoned from the Extra Deck. The oldest records only have the number of each kind.
const fromExtra = (facts) => (Number.isFinite(facts.extra) ? facts.extra : ['fusion', 'synchro', 'xyz'].reduce((n, kind) => n + ((facts.summons && facts.summons[kind]) || 0), 0));

function addDuel(t, r, name) {
  const won = r.winner === name;
  if (r.bot) { if (won) t.bot += 1; return; }
  const mine = r.players[name], foe = r.host === name ? r.guest : r.host;
  t.played += 1;
  t.streak = won ? t.streak + 1 : 0;
  t.bestStreak = Math.max(t.bestStreak, t.streak);
  t.losing = r.winner && !won ? t.losing + 1 : 0;
  t.worstRun = Math.max(t.worstRun, t.losing);
  t.foes[foe] = (t.foes[foe] || 0) + 1;
  for (const key of ['chain', 'bigHit', 'bigTurn']) t[key] = Math.max(t[key], mine[key] || 0);
  for (const kind of Object.keys(t.summons)) {
    t.summons[kind] += (mine.summons && mine.summons[kind]) || 0;
  }
  t.inOneDuel = Math.max(t.inOneDuel, fromExtra(mine));
  for (const [card, n] of Object.entries(mine.cards || {})) t.cards[card] = (t.cards[card] || 0) + n;
  // A Match's score is in the record of each of its duels; it's over in the last one.
  if (r.match && r.match.over && r.match.winner === name && !(r.match.wins && r.match.wins[foe])) t.sweeps += 1;
  if (!won) return;
  t.won += 1;
  if (!fromExtra(mine) && r.players[foe] && fromExtra(r.players[foe])) t.noExtra += 1;
  if (r.first && r.first !== name) t.second += 1;
  if (r.how === 'exodia') t.exodia += 1;
  if (r.how === 'deck') t.deckOut += 1;
  if (r.turns > 20) t.long += 1;
  if (mine.deck) t.decks.add(mine.deck);
  const type = mainType(mine.types);
  if (type) t.types[type] = (t.types[type] || 0) + 1;
  // An opponent who gave up at once isn't a feat.
  if (r.how === 'surrender') return;
  if (r.turns <= 3) t.fast += 1;
  if (typeof mine.lowest === 'number' && mine.lowest >= 8000) t.untouched += 1;
  if (typeof mine.lowest === 'number' && mine.lowest < 500) t.comeback += 1;
  if (typeof mine.end === 'number' && mine.end > 0 && mine.end <= 100) t.wire += 1;
}

// Every badge as this player has it: { id, earned: when or null, duel: the startedAt of the duel
// that earned it, have: how far along (at most the goal) }. tutorial: what's kept of their lessons
// (tutorial-units.js), or null. kept: what's kept of their Decks and friends (milestones.js), or null.
export function badgesOf(records, name, tutorial = null, kept = null) {
  const t = newTotals();
  t.cards = Object.create(null); t.foes = Object.create(null); // names as keys
  const got = {};
  for (const r of records.filter((x) => x && x.players && x.players[name]).sort((a, b) => a.at - b.at)) {
    addDuel(t, r, name);
    for (const b of BADGES) if (!got[b.id] && b.count(t) >= b.goal) got[b.id] = { earned: r.at, duel: r.startedAt ?? null };
  }
  t.lessons = (tutorial && tutorial.done) || [];
  for (const b of BADGES) if (b.unit && tutorial && tutorial.units[b.unit]) got[b.id] = { earned: tutorial.units[b.unit] };
  if (kept) {
    t.built = kept.built; t.friends = kept.friends;
    for (const b of BADGES) if (b.kept && kept.at[b.id]) got[b.id] = { earned: kept.at[b.id] };
  }
  return BADGES.map((b) => ({ id: b.id, earned: null, duel: null, ...got[b.id], have: Math.min(b.goal, b.count(t)) }));
}
