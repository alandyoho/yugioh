// Hand traps that answer what the opponent does, carried out by the duel screen and the bot
// themselves (DraggableDuelingRoomPage runHandTrap, duel-bot useHandTrap), with the turn record and
// locks of shared/turn-locks.js:
//   Droll & Lock Bird: once your opponent has added a card from their Main Deck to their hand
//     outside the Draw Phase (duel.did[them].deckAdds), it goes from your hand to the graveyard and
//     neither player can add cards from the Main Deck to the hand for the rest of the turn
//     (a 'deckToHand' lock for both players).
//   Maxx "C": from your hand to the graveyard in either player's turn; for the rest of the turn,
//     each time your opponent Special Summons (duel.did[them].specialEvents) you draw 1 card
//     (a 'maxx' lock: { seen } is how many of their Special Summons have been drawn for).
// Thunder King Rai-Oh is a Summon response (summon-responses.js) and a lock while face-up
// (turn-locks.js lockProblems).
export const HAND_TRAPS = {
  'Droll & Lock Bird': 'When your opponent adds a card from their Deck to their hand outside the Draw Phase: send this card from your hand to the graveyard; for the rest of this turn, neither player can add cards from their Deck to their hand',
  'Maxx "C"': 'Send this card from your hand to the graveyard; for the rest of this turn, each time your opponent Special Summons, draw 1 card',
};
export const isHandTrap = (card) => !!(card && Object.prototype.hasOwnProperty.call(HAND_TRAPS, card.name));
export function handTrapEffect(card) {
  return {
    text: HAND_TRAPS[card.name], steps: [{ do: 'handTrap', name: card.name }], note: null, from: ['hand'],
    ...(card.name === 'Maxx "C"' ? { limit: { hard: true, per: 'turn', shared: 'activate', index: 0 } } : {}),
  };
}
const didOf = (duel, user) => (duel && duel.did && duel.did.turn === duel.turn && duel.did[user]) || {};
// Why this hand trap can't be used now, or null. them: the opponent's username.
export function handTrapProblem(card, { duel, me, them }) {
  if (!duel || duel.result) return 'There is no duel going on.';
  if (card.name === 'Droll & Lock Bird' && !(didOf(duel, them).deckAdds > 0)) return "Your opponent hasn't added a card from their Deck to their hand outside the Draw Phase this turn.";
  if (card.name === 'Maxx "C"' && (duel.locks || []).some((l) => l && l.turn === duel.turn && l.kind === 'maxx' && l.by === me)) return 'Maxx "C" is already working this turn.';
  return null;
}
// The lock using it puts in duel.locks.
export function handTrapLock(card, { duel, me, them }) {
  if (card.name === 'Droll & Lock Bird') return { by: me, turn: duel.turn, kind: 'deckToHand', both: true, source: card.name };
  return { by: me, turn: duel.turn, kind: 'maxx', source: card.name, seen: didOf(duel, them).specialEvents || 0 };
}
// The hand trap to offer its player for what the opponent just did, or null: Droll & Lock Bird once they
// add a card from their Deck to their hand, Maxx "C" once they Special Summon (it draws for the ones after).
const ANSWERS = { 'Droll & Lock Bird': 'deckAdds', 'Maxx "C"': 'specialEvents' };
// declined: the Special Summons there were when its player passed on chaining it, so that Summon isn't asked about twice.
export function handTrapOffer({ before, room, board, me, them, declined }) {
  const duel = room && room.duel, was = before && before.duel;
  if (!duel || !was || was.startedAt !== duel.startedAt) return null;
  return (((room[board] || {}).hand) || []).find((c) => {
    const what = c && Object.prototype.hasOwnProperty.call(ANSWERS, c.name) && ANSWERS[c.name];
    // One "Maxx "C"" a turn, also when its effect was negated.
    if (!what || (duel.used || []).some((u) => u && u.by === me && u.turn === duel.turn && u.key === `${c.name}#activate`)) return false;
    const earlier = was.turn === duel.turn ? didOf(was, them)[what] || 0 : 0;
    if (c.name === 'Maxx "C"' && declined && declined.turn === duel.turn && (didOf(duel, them)[what] || 0) === declined.seen + 1) return false;
    return (didOf(duel, them)[what] || 0) > earlier && !handTrapProblem(c, { duel, me, them });
  }) || null;
}
// Maxx "C": how many cards to draw now for the opponent's Special Summons since the last look,
// and the locks with that counted. null when there's nothing to draw.
export function maxxDraws({ duel, me, them }) {
  const locks = duel && duel.locks;
  const i = (locks || []).findIndex((l) => l && l.turn === duel.turn && l.kind === 'maxx' && l.by === me);
  if (i < 0) return null;
  const now = didOf(duel, them).specialEvents || 0;
  const n = now - (locks[i].seen || 0);
  if (n <= 0) return null;
  const next = [...locks];
  next[i] = { ...locks[i], seen: now };
  return { n, locks: next };
}
