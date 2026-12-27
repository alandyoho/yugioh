// Handlers for Main Deck monsters, batch 4 (monsters B; see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Dragon Piper': {
    // "If you destroy any": the same as "and if you do".
    text: 'FLIP: Destroy all face-up "Dragon Capture Jar" cards on the field, and if you do, change all face-up Dragon monsters on the field to Attack Position.',
  },
  'Bountiful Artemis': {
    // No trigger the duel checks for a Counter Trap resolving: the player uses it when it happens.
    text: 'Each time a Counter Trap Card is activated, immediately after it resolves: Draw 1 card.',
  },
  'Fire Princess': {
    // No trigger the duel checks for gaining LP: the player uses it when it happens.
    text: 'Each time you gain LP: Inflict 500 damage to your opponent.',
  },
  'Unknown Synchron': {
    // "You can only Special Summon "Unknown Synchron" once per Duel this way": a hard once-per-Duel
    // limit on this Special Summon.
    text: 'If your opponent controls a monster and you control no monsters, you can Special Summon this card (from your hand). You can only use this effect of "Unknown Synchron" once per Duel.',
  },
  'Inari Fire': {
    // "You can only control 1 "Inari Fire"": left out by the reader from the card's own text too.
    // The revival: no trigger the duel checks for "your next Standby Phase after it was destroyed
    // by a card effect", so the player uses it then (once per turn, as printed).
    text: 'If you control a Spellcaster monster, you can Special Summon this card (from your hand). Once per turn, during your next Standby Phase after this face-up card on the field was destroyed by a card effect and sent to the Graveyard: Special Summon this card from your Graveyard.',
  },
  'Gladiator Beast Samnite': {
    // The search: the app doesn't tell apart how a Gladiator Beast was Special Summoned (see Test
    // Tiger), so it stays an effect the player uses, with its condition in its timing.
    // "return it to the Deck to Special Summon": shuffling it into the Deck is the cost (as Gyzarus).
    text: 'If this card was Special Summoned by the effect of a "Gladiator Beast" monster and it destroys an opponent\'s monster by battle and sends it to the Graveyard: You can add 1 "Gladiator Beast" card from your Deck to your hand. At the end of the Battle Phase, if this card attacked or was attacked: You can shuffle this card into the Deck; Special Summon 1 "Gladiator Beast" monster from your Deck, except "Gladiator Beast Samnite".',
  },
};
