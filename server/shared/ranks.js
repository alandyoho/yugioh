// Ranks, by XP (xp.js). Each has a ring around the player's picture (src/components/RankRing.js).
// Real elements, the cheapest first: diamond is carbon.
//
// `at` is also the rank's floor: XP lost by not playing never takes a player below it. Raising one
// of these later would drop players who are only just past it.
export const RANKS = [
  { id: 'iron', name: 'Iron', at: 500 },
  { id: 'copper', name: 'Copper', at: 2500 },
  { id: 'silver', name: 'Silver', at: 8000 },
  { id: 'gold', name: 'Gold', at: 20000 },
  { id: 'platinum', name: 'Platinum', at: 40000 },
  { id: 'diamond', name: 'Diamond', at: 75000 },
];
const BY_ID = new Map(RANKS.map((r) => [r.id, r]));
export const rankInfo = (id) => BY_ID.get(id) || null;

// The rank for that much XP, or null before the first one.
export const rankFor = (xp) => RANKS.findLast((r) => xp >= r.at) || null;
// The one after it, or null at the top.
export const nextRank = (xp) => RANKS.find((r) => xp < r.at) || null;
