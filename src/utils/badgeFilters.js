// The filters above the badges on a player's page. all: BADGES with what the server says of each
// ({ earned: when or null, have, goal, progress }).
const started = (b) => !b.earned && !!b.progress && b.have > 0;
export const BADGE_FILTERS = [
  { id: 'all', name: 'All', has: () => true },
  { id: 'earned', name: 'Earned', has: (b) => !!b.earned, none: 'No badges earned yet.' },
  { id: 'started', name: 'In progress', has: started, none: 'No badges in progress.' },
  { id: 'missing', name: 'Not earned', has: (b) => !b.earned, none: 'Every badge is earned!' },
];

const GROUPS = [
  { title: 'Earned in duels', has: (b) => !b.type && !b.unit && !b.kept },
  { title: 'Decks and friends', has: (b) => !!b.kept },
  { title: 'Duel-lingo', has: (b) => !!b.unit },
  { title: 'Monster Types', has: (b) => !!b.type },
];

// Earned ones first, the latest first; then the rest in their own order, or those in progress with the
// closest to done first. The counts in the titles are of the whole group, whatever the filter.
export function badgeGroups(all, filter = 'all') {
  const { has } = BADGE_FILTERS.find((f) => f.id === filter);
  return GROUPS.map((group) => {
    const some = all.filter(group.has), got = some.filter((b) => b.earned).sort((a, b) => b.earned - a.earned);
    const rest = some.filter((b) => !b.earned);
    if (filter === 'started') rest.sort((a, b) => b.have / b.goal - a.have / a.goal);
    return { title: `${group.title} · ${got.length} of ${some.length}`, list: [...got, ...rest].filter(has) };
  }).filter((group) => group.list.length);
}
