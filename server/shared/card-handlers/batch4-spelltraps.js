// Handlers for Spell and Trap Cards, batch 4 (see index.js). Written by a helper agent, to be reviewed:
// only cards whose every unread effect sentence the reader can say the same way. Sentences other
// code reads from the card's own text (stats.js) are left out of the handler text.
export default {
  'System Down': {
    // "banish all Machine-Type monsters your opponent controls and in their Graveyard": both, in one effect.
    text: "Pay 1000 LP; banish all Machine monsters your opponent controls, also banish all Machine monsters in your opponent's GY.",
  },
  'Circle of the Fire Kings': {
    // Both are targeted; the GY monster is Special Summoned only if the destroy happened.
    text: 'Target 1 FIRE monster you control and 1 FIRE monster in your GY; destroy the first target, and if you do, Special Summon the second target. You can only activate 1 "Circle of the Fire Kings" per turn.',
  },
  'Gem-Knight Fusion': {
    text: 'Fusion Summon 1 "Gem-Knight" Fusion Monster from your Extra Deck, using monsters from your hand or field as material. If this card is in your GY: You can banish 1 "Gem-Knight" monster from your GY; add this card to your hand.',
  },
  'Convert Contact': {
    // "(1 from your hand and 1 from your Deck)": one from each, both part of the effect (not a cost).
    text: 'If you control no monsters: Send 1 "Neo-Spacian" monster from your hand to the GY, also send 1 "Neo-Spacian" monster from your Deck to the GY, then draw 2 cards.',
  },
  Rekindling: {
    // "as many FIRE monsters as possible with 200 DEF": all of them, as many as there's room for.
    text: 'Special Summon all FIRE monsters with 200 DEF from your GY, but banish them during the End Phase of this turn.',
  },
  'Mystik Wok': {
    // "Select either its ATK or DEF": the player picks which, knowing both, so the choice is made up front.
    text: 'Apply 1 of these effects. ● Tribute 1 monster; gain LP equal to its ATK. ● Tribute 1 monster; gain LP equal to its DEF.',
  },
  'The Forceful Sentry': {
    // The pick from the opponent's hand is made looking at it (pick.look), not at random.
    text: "Shuffle 1 card from your opponent's hand into the Deck.",
  },
  'Horn of Light': {
    // "Increase the DEF of a monster equipped with this card by 800 points": stats.js.
    text: 'When this card is sent from the field to the GY: You can pay 500 LP; place this card on top of your Deck.',
  },
};
