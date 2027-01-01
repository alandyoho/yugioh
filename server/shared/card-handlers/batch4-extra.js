// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz), batch 4: see index.js. Keyed by the card's exact name.
// Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, summon-responses.js,
// turn-locks.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Number C15: Gimmick Puppet Giant Hunter': {
    // "and if you do, and it was a monster, inflict damage ... equal to its original ATK": a Spell/Trap
    // has no ATK, so the damage step deals 0 for one.
    text: 'Once per turn: You can detach 1 Xyz Material from this card, then target 1 card your opponent controls; destroy it, and if you do, inflict damage to your opponent equal to its original ATK.',
  },
  'Number C39: Utopia Ray V': {
    // Only the first sentence needs help; the "Utopia" material effect reads from the card's own text.
    // A destroyed Xyz Monster goes to the Graveyard, and shuffling an Xyz Monster into the Deck
    // returns it to the Extra Deck.
    keepText: true,
    sample: 'When this card in its owner\'s possession is destroyed by an opponent\'s card (either by battle or by card effect): You can target 1 Xyz Monster in your Graveyard; return that target to the Extra Deck. If this card has a "Utopia" monster as an Xyz Material, it gains this effect.\n● Once per turn: You can detach 1 Xyz Material from this card, then target 1 monster your opponent controls; destroy that monster, and if you do, inflict damage to your opponent equal to the destroyed monster\'s ATK on the field.',
    covers: [/^When this card in its owner's possession is destroyed by an opponent's card/i],
    text: "When this card is destroyed by your opponent's card: You can target 1 Xyz Monster in your Graveyard; shuffle that target into the Deck.",
  },
  'Starliege Lord Galaxion': {
    // "detach 1 or 2 Xyz Materials ...; apply this effect, depending on the number you detached": one
    // use per turn between the two.
    text: 'Once per turn: You can activate 1 of these effects. ● Detach 1 Xyz Material from this card; Special Summon 1 "Galaxy-Eyes Photon Dragon" from your hand. ● Detach 2 Xyz Materials from this card; Special Summon 1 "Galaxy-Eyes Photon Dragon" from your Deck.',
  },
  'Gungnir, Dragon of the Ice Barrier': {
    // "discard up to 2 cards to the Graveyard to target the same number of cards": 1 or 2, one use per turn.
    text: 'Once per turn: You can activate 1 of these effects. ● Discard 1 card, then target 1 card your opponent controls; destroy that target. ● Discard 2 cards, then target 2 cards your opponent controls; destroy those targets.',
  },
  'Lavalval Chain': {
    text: 'Once per turn: You can detach 1 Xyz Material from this card, then activate 1 of these effects. ● Send 1 card from your Deck to the Graveyard. ● Place 1 monster from your Deck on top of your Deck.',
  },
  'Supreme Arcanite Magician': {
    // "This monster can only be Special Summoned by Fusion Summon (from the Extra Deck)": its Summon condition.
    // "This card gains 1000 ATK for each Spell Counter on it": stats.js.
    text: 'When this card is Fusion Summoned, place 2 Spell Counters on it. Once per turn: You can remove 1 Spell Counter from your field, then activate 1 of these effects. ● Target 1 card on the field; destroy that target. ● Draw 1 card.',
  },
  'Gem-Knight Topaz': {
    // "Must first be Fusion Summoned with the above Fusion Material Monsters": its Summon condition.
    // "This card can attack twice during each Battle Phase": restrictions.js (attacksAllowed).
    text: 'When this card destroys a monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to the ATK of the destroyed monster in the Graveyard.',
  },
  'T.G. Halberd Cannon': {
    // "Must be Synchro Summoned, and cannot be Special Summoned by other ways": restrictions.js.
    // "Once per turn, during either player's turn, when a monster(s) would be Summoned: You can negate
    // the Summon, and if you do, destroy that monster. This card must be face-up on the field to
    // activate and to resolve this effect.": summon-responses.js.
    text: 'When this card is sent from the field to the Graveyard: You can target 1 "T.G." monster in your Graveyard; Special Summon that target.',
  },
};
