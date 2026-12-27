// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz): see index.js. Keyed by the card's exact name.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Dark Magician Girl the Dragon Knight': {
    // "Must be Fusion Summoned with the above Fusion Materials or with "The Eye of Timaeus"": a Summon condition.
    text: 'Once per turn (Quick Effect): You can send 1 card from your hand to the GY, then target 1 face-up card on the field; destroy that target.',
  },
  'Goyo Guardian': {
    // "that monster": the monster it destroyed, from the opponent's GY to your field (as Red-Eyes Zombie Dragon).
    text: "When this card destroys an opponent's monster by battle and sends it to the Graveyard: You can Special Summon the monster it battled to your field in Defense Position.",
  },
  'Red Nova Dragon': {
    // The ATK gain (stats.js) and "Cannot be destroyed by an opponent's card effects" (restrictions.js) are read from the card's own text.
    text: "When an opponent's monster declares an attack: You can target the attacking monster; banish this card, and if you do, negate that attack. During the next End Phase: Special Summon this card banished by this effect.",
  },
  'Gem-Knight Aquamarine': {
    // Its Defense Position after attacking is server/src/rules.js's (DEFENSE_AFTER_ATTACK).
    text: 'When this card is sent from the field to the Graveyard: Target 1 card your opponent controls; return that target to the hand.',
  },
  'Elemental HERO Steam Healer': {
    // "Must be Fusion Summoned and cannot be Special Summoned by other ways" is restrictions.js's.
    text: 'When this card destroys a monster by battle and sends it to the Graveyard: Gain Life Points equal to the ATK of the destroyed monster in the Graveyard.',
  },
  'Number 49: Fortune Tune': {
    // "cannot be targeted" is restrictions.js's; the detach-instead-of-destruction is substitutes.js's.
    // "Shuffle this card into the Deck": an Xyz Monster goes back to the Extra Deck.
    text: 'During each of your Standby Phases: Gain 500 Life Points. When this card is sent from the field to the Graveyard: Target 2 Level 3 monsters in your Graveyard; shuffle those targets into the Deck, and if you do, shuffle this card into the Deck. You can only use this effect of "Number 49: Fortune Tune" once per turn.',
  },
  'Michael, the Arch-Lightsworn': {
    text: 'Once per turn: You can pay 1000 LP, then target 1 card on the field; banish that target. When this card is destroyed: You can target any number of other "Lightsworn" monsters in your Graveyard; shuffle them into the Deck, and if you do, gain 300 LP for each card returned by this effect. Once per turn, during your End Phase: Send the top 3 cards of your Deck to the Graveyard.',
  },
  'Doomkaiser Dragon': {
    // "..., but destroy it when this card leaves the field": the same tie as Call of the Haunted's.
    text: "When this card is Special Summoned: You can target 1 Zombie-Type monster in your opponent's Graveyard; Special Summon that target to your side of the field in face-up Attack Position. When this card leaves the field, destroy that monster.",
  },
};
