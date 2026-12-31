// A Set Trap forced into the open, and a monster lying in wait in the other player's Deck.
import { SELF, pick, move, spell, effect, some } from './kit.js';

export default {
  // Its controller's phone reveals the card and activates or destroys it (carryBait; bait-doll.js judges the timing).
  'Bait Doll': some(['Target 1 Set card in the Spell & Trap', 'When this card resolves, shuffle it into the Deck'], [
    spell('Target 1 Set card in the Spell & Trap Card Zone; reveal that target, force its activation if it is a Trap Card, then negate its effect if the activation timing is incorrect, and if you do, destroy it. When this card resolves, shuffle it into the Deck instead of sending it to the Graveyard.', [
      { do: 'bait', pick: pick('spelltraps', 'either', { kind: 'spelltrap', faceDown: true }, { target: true }), say: 'Target 1 Set Spell/Trap Card: it is revealed, and a Trap Card is activated, or destroyed if its timing is wrong' },
      move({ ...SELF, from: ['spelltraps'] }, 'deck', { say: 'Shuffle this card into the Deck' })])]),
  // Drawn: the server puts it on the field (duelDecks.js seatParasites); the Insects: applyDeclaredRule.
  'Parasite Paracide': some(["FLIP: Put this card face-up in your opponent's Deck", 'When your opponent draws this card', 'Then, while this card is face-up on the field'], [
    effect("FLIP: Put this card face-up in your opponent's Deck and shuffle it. When they draw it, it is Special Summoned to their side of the field in Defense Position and they take 1000 damage.", [
      { do: 'theirTop', mode: 'parasite', say: "Shuffle this card face-up into your opponent's Deck: when they draw it, it comes to their field and they take 1000 damage" }], { trigger: 'flip' })]),
};
