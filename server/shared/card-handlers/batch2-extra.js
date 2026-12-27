// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz), batch 2: see index.js. Keyed by the card's exact name.
// Sentences other code reads from the card's own text (activation-responses.js, extra-summon.js,
// restrictions.js, stats.js, turn-locks.js, server/src/rules.js) and Summon conditions are left out
// of the handler text.
export default {
  'Thought Ruler Archfiend': {
    // "During either player's turn, when a Spell/Trap Card is activated that targets exactly 1 Psychic-Type
    // monster ...: You can pay 1000 LP; negate the activation, and if you do, destroy it." is activation-responses.js's.
    text: "When this card destroys a monster by battle and sends it to the Graveyard: Gain LP equal to the original ATK of the destroyed monster in the Graveyard.",
  },
  'Gladiator Beast Gyzarus': {
    // "Must first be Special Summoned (from your Extra Deck) by shuffling the above cards you control into the Deck" is read elsewhere (its Summon procedure).
    // "return it to the Extra Deck": shuffling a Fusion Monster into the Deck sends it to the Extra Deck.
    text: 'When this card is Special Summoned: You can target up to 2 cards on the field; destroy those targets. At the end of the Battle Phase, if this card battled: You can shuffle it into the Deck; Special Summon 2 "Gladiator Beast" monsters from your Deck, except "Gladiator Beast Bestiari".',
  },
};
