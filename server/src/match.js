// Matches: best two out of three duels between the same two players, in the same room.
//
// The host picks one when opening the room (room.format: 'match'). The server alone keeps the
// score, in room.match:
//   { number,                        // the duel being played: 1, 2 or 3
//     wins: { host, guest },         // a draw counts for nobody
//     results: [{ winner, reason }], // one per finished duel; winner null for a draw
//     first,                         // who the last duel's loser chose to go first in the next one
//     over, winner }                 // winner null while it's going, and for a drawn Match
// It ends when someone has two wins, after three duels (more wins takes it; level is a draw),
// or at once when a card "wins the Match". The next duel starts like a rematch (rematch.js).
export const WINS_NEEDED = 2;
export const MAX_DUELS = 3;

// "If this card attacks your opponent directly and reduces their Life Points to 0, you win the Match."
export const MATCH_WINNERS = new Set([
  'Victory Dragon', 'Ulevo', 'Meteo the Matchless', 'King of Destruction - Xexex', 'Queen of Fate - Eternia',
  'Testament of the Arcane Lords', 'Chimaera, the Master of Beasts', 'Emperor of Lightning',
]);

export const newMatch = () => ({ number: 1, wins: { host: 0, guest: 0 }, results: [], first: null, over: false, winner: null });

// A Match with a duel still to play.
export const matchGoing = (room) => !!(room && room.match && !room.match.over);

// The Match-winning monster whose direct attack this write finished, taking the last Life Points; or null.
export function matchWinningAttack(previous, next, result) {
  const attack = previous && previous.duel && previous.duel.pendingAttack;
  if (!attack || !result || !result.winner || attack.by !== result.winner || attack.targetIndex != null) return null;
  if (next.duel && next.duel.pendingAttack) return null;
  const loserBoard = result.loser === next.host ? 'hostBoard' : 'guestBoard';
  if (!(next[loserBoard] && next[loserBoard].lifePoints <= 0) || (next.duel && (next.duel.surrender || next.duel.deckOut))) return null;
  const board = previous[result.winner === previous.host ? 'hostBoard' : 'guestBoard'];
  const slot = board && Array.isArray(board.m1) ? board.m1[attack.attackerIndex] : null;
  const card = slot && slot.card ? slot.card : slot;
  return card && card.exists && !card.negated && MATCH_WINNERS.has(card.name) ? card.name : null;
}

// The Match after a duel ended with this result, and what the log says about it.
export function scoreDuel(match, room, result, byCard = null) {
  const wins = { ...match.wins };
  if (result.winner) wins[result.winner === room.host ? 'host' : 'guest'] += 1;
  const results = [...match.results, { winner: result.winner, reason: result.reason }];
  const over = !!byCard || wins.host >= WINS_NEEDED || wins.guest >= WINS_NEEDED || results.length >= MAX_DUELS;
  const ahead = wins.host === wins.guest ? null : wins.host > wins.guest ? room.host : room.opponent;
  const winner = over ? (byCard ? result.winner : ahead) : null;
  const score = `${room.host} ${wins.host}, ${room.opponent} ${wins.guest}`;
  const line = !over ? `Match score: ${score}.`
    : byCard ? `${winner} wins the Match with ${byCard}!`
    : winner ? `${winner} wins the Match! Final score: ${score}.` : `The Match is a draw. Final score: ${score}.`;
  return { match: { ...match, wins, results, first: null, over, winner }, line };
}
