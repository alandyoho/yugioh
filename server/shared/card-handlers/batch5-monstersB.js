// Handlers for Main Deck monsters, batch 5 (part B) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Keldo': {
    // "select 2 cards from your opponent's Graveyard, add them to your opponent's Deck and the Deck is
    // then shuffled": the older wording of targeting them and shuffling them into their owner's Deck.
    text: "When this card is destroyed by battle and sent to the GY: Target 2 cards in your opponent's GY; shuffle those targets into the Deck.",
  },
  'Gale Dogra': {
    text: 'You can pay 3000 LP; send 1 monster from your Extra Deck to the GY.',
  },
  'Cockroach Knight': {
    text: 'When this card is sent to the GY: Place this card on top of your Deck.',
  },
  'Drill Bug': {
    // "select 1 "Parasite Paracide" card from your Deck, shuffle the Deck, and place it on top": the card ends on top either way.
    text: 'When this card inflicts battle damage to your opponent: You can place 1 "Parasite Paracide" from your Deck on top of your Deck.',
  },
  'XX-Saber Faultroll': {
    // "Cannot be Normal Summoned/Set" and "cannot be Special Summoned by other ways": restrictions.js.
    text: 'If you control 2 or more face-up "X-Saber" monsters, you can Special Summon this card (from your hand). Once per turn: You can target 1 Level 4 or lower "X-Saber" monster in your GY; Special Summon that target.',
  },
};
