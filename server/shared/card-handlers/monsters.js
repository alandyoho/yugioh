// Handlers for monsters (see index.js). Keyed by the card's exact name.
export default {
  'Number 25: Force Focus': {
    text: "Once per turn, during either player's turn: You can detach 1 Xyz Material from this card, then target 1 face-up Level 5 or higher Effect Monster your opponent controls; negate the effects of that face-up monster your opponent controls, until the end of this turn.",
  },
  'Alchemic Magician': {
    // The ATK sentence is read by the stats code from the card's own text.
    text: 'Once per turn, during your End Phase: You can detach 1 Xyz Material from this card and send 1 card from your hand to the Graveyard; Set 1 Spell Card from your Deck.',
  },
  'Queen Dragun Djinn': {
    // "Dragon-Type monsters you control cannot be destroyed by battle" is a rule (restrictions.js typeGuard).
    text: 'Once per turn: You can detach 1 Xyz Material from this card to target 1 Level 5 or higher Dragon monster in your Graveyard; Special Summon that target, but its effects are negated. It cannot attack this turn.',
  },
  'Kachi Kochi Dragon': {
    text: "Once per turn, when this card destroys an opponent's monster by battle and sends it to the Graveyard: You can detach 1 Xyz Material from this card; this card can make a second attack in a row.",
  },
};
