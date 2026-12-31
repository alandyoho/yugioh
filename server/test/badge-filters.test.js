import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, badgesOf } from '../shared/badges.js';

const app = await import('../../src/utils/badgeFilters.js').catch(() => null);

test('the badge filters', { skip: !app && 'the phone code is not here' }, () => {
  const { BADGE_FILTERS, badgeGroups } = app;
  const ids = (all, filter) => badgeGroups(all, filter).flatMap((g) => g.list.map((b) => b.id));
  const all = [
    { id: 'old', earned: 5 }, { id: 'new', earned: 9 },
    { id: 'far', earned: null, progress: true, have: 1, goal: 10 }, { id: 'near', earned: null, progress: true, have: 9, goal: 10 },
    { id: 'none', earned: null, progress: true, have: 0, goal: 10 }, { id: 'once', earned: null, have: 1, goal: 5 },
    { id: 'unit', unit: 'a', earned: null, progress: true, have: 0, goal: 6 }, { id: 'pal', kept: true, earned: 6 }, { id: 'dragon', type: 'Dragon', earned: 7 },
  ];
  assert.deepEqual(ids(all), ['new', 'old', 'far', 'near', 'none', 'once', 'pal', 'unit', 'dragon']);
  assert.deepEqual(ids(all, 'earned'), ['new', 'old', 'pal', 'dragon']);
  assert.deepEqual(ids(all, 'started'), ['near', 'far'], 'closest first; only badges that show progress');
  assert.deepEqual(ids(all, 'missing'), ['far', 'near', 'none', 'once', 'unit']);
  assert.deepEqual(badgeGroups(all, 'earned').map((g) => g.title), ['Earned in duels · 2 of 6', 'Decks and friends · 1 of 1', 'Monster Types · 1 of 1'], 'an empty group goes, the counts stay');
  // A new player, with the real badges.
  const real = badgesOf([], 'ann').map((b) => ({ ...BADGES.find((o) => o.id === b.id), ...b }));
  assert.deepEqual(BADGE_FILTERS.map((f) => real.filter(f.has).length), [BADGES.length, 0, 0, BADGES.length]);
});
