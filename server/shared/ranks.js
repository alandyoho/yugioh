// Ranks, by how many badges a player has (badges.js). Each has a ring around the player's picture
// (src/components/RankRing.js). Real elements, the cheapest first: diamond is carbon.
//
// Every badge ever added makes the top easier to reach, so look at the steps again with new badges.
export const RANKS = [
  { id: 'iron', name: 'Iron', at: 1 },
  { id: 'copper', name: 'Copper', at: 5 },
  { id: 'silver', name: 'Silver', at: 12 },
  { id: 'gold', name: 'Gold', at: 22 },
  { id: 'platinum', name: 'Platinum', at: 35 },
  { id: 'diamond', name: 'Diamond', at: 50 },
];
const BY_ID = new Map(RANKS.map((r) => [r.id, r]));
export const rankInfo = (id) => BY_ID.get(id) || null;

// The rank for that many badges, or null before the first one.
export const rankFor = (count) => RANKS.findLast((r) => count >= r.at) || null;
// The one after it, or null at the top.
export const nextRank = (count) => RANKS.find((r) => count < r.at) || null;

export const earnedCount = (badges) => (badges || []).filter((b) => b.earned).length;
