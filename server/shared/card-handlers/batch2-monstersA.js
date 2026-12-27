// Handlers for Main Deck monsters, batch 2 (part A) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Hand of Nephthys': {
    // Both Tributes are the cost: the other monster first, so the effect can't start without one.
    text: 'You can Tribute 1 other monster, then Tribute this card; Special Summon 1 "Sacred Phoenix of Nephthys" from your hand or Deck.',
  },
  '3-Hump Lacooda': {
    text: 'If you control 3 face-up "3-Hump Lacooda": You can Tribute 2 face-up "3-Hump Lacooda" monsters; draw 3 cards.',
  },
  'Red-Eyes Darkness Dragon': {
    // "Cannot be Normal Summoned/Set" and "cannot be Special Summoned by other ways": restrictions.js.
    // "This card gains 300 ATK for each Dragon-Type monster in your Graveyard": stats.js.
    text: 'You can Special Summon this card (from your hand) by Tributing 1 "Red-Eyes B. Dragon".',
  },
  'Test Tiger': {
    // "and treat it as if it was Special Summoned by the effect of a "Gladiator Beast" monster": the app
    // doesn't tell apart how a Gladiator Beast was Special Summoned (their "When this card is Special
    // Summoned by the effect of a "Gladiator Beast" monster" effects are used by the player), so it changes nothing here.
    text: 'If you control a face-up "Gladiator Beast" monster, you can Special Summon this card (from your hand). You can Tribute this card to target 1 face-up "Gladiator Beast" monster you control; shuffle that target into the Deck, then Special Summon 1 "Gladiator Beast" monster from your Deck.',
  },
};
