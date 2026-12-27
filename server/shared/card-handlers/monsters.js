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
  'Maiden with Eyes of Blue': {
    text: 'When a card or effect is activated that targets this card (Quick Effect): You can Special Summon 1 "Blue-Eyes White Dragon" from your hand, Deck, or GY. When this card is targeted for an attack: You can negate the attack, then change the battle position of this card, then you can Special Summon 1 "Blue-Eyes White Dragon" from your hand, Deck, or GY. You can only use 1 "Maiden with Eyes of Blue" effect per turn, and only once that turn.',
  },
  'Number 96: Dark Mist': {
    // "when an attack is declared involving this card and an opponent's monster": both ways round.
    // ("Once per battle": the detach cost limits it too.)
    text: "When this card is targeted for an attack: You can detach 1 Xyz Material from this card; the attacking monster's ATK is halved and this card gains the same amount of ATK. When this card declares an attack on an opponent's monster: You can detach 1 Xyz Material from this card; the monster it battled's ATK is halved and this card gains the same amount of ATK.",
  },
};
