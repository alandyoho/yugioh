// Normal Spells and Traps whose one effect is printed as two sentences: read as one effect, so
// activating the card does both (the reader would otherwise offer them as two effects).
export default {
  Waboku: {
    text: "You take no battle damage from your opponent's monsters this turn. Also, your monsters cannot be destroyed by battle this turn.",
  },
  'Assault Teleport': {
    text: 'Return 1 "/Assault Mode" monster from your hand to the Deck, then draw 2 cards.',
  },
  'Full Salvo': {
    // "When this card resolves, send your entire hand to the Graveyard": the cost of the effect.
    text: 'Send your entire hand to the GY; inflict 200 damage to your opponent for each card sent to the GY.',
  },
  'Card Rotator': {
    // Sending the card is what the effect does first; it isn't a cost.
    text: 'Send 1 card from your hand to the GY, then change the battle positions of all monsters your opponent controls.',
  },
};
