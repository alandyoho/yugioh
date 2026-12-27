// Handlers for Main Deck monsters, batch 4 (part A) (see index.js). Written by a helper agent, to be reviewed.
// Only cards whose every unread sentence the reader can say the same way; the rest of the batch
// is left out (see the batch report).
export default {
  'Burner, Dragon Ruler of Sparks': {
    // "1 Dragon-Type or FIRE monster": 1 Dragon monster or 1 FIRE monster (as Lightning, Dragon Ruler of Drafts).
    text: 'You can discard this card and 1 Dragon monster or 1 FIRE monster; Special Summon 1 "Blaster, Dragon Ruler of Infernos" from your Deck, but it cannot attack this turn. You can only use this effect of "Burner, Dragon Ruler of Sparks" once per turn.',
  },
  'Reactan, Dragon Ruler of Pebbles': {
    text: 'You can discard this card and 1 Dragon monster or 1 EARTH monster; Special Summon 1 "Redox, Dragon Ruler of Boulders" from your Deck, but it cannot attack this turn. You can only use this effect of "Reactan, Dragon Ruler of Pebbles" once per turn.',
  },
  'Stream, Dragon Ruler of Droplets': {
    text: 'You can discard this card and 1 Dragon monster or 1 WATER monster; Special Summon 1 "Tidal, Dragon Ruler of Waterfalls" from your Deck, but it cannot attack this turn. You can only use this effect of "Stream, Dragon Ruler of Droplets" once per turn.',
  },
  'Minar': {
    // The card's own trigger wording (read as is); "inflict 1000 points of damage to your opponent's Life Points" said the usual way.
    text: 'When this card is discarded directly from your hand to the Graveyard by an effect of a card controlled by your opponent: Inflict 1000 damage to your opponent.',
  },
  'Cure Mermaid': {
    // "As long as this card remains face-up on your side of the field": a phase effect of a monster on the field.
    text: 'During each of your Standby Phases: Gain 800 LP.',
  },
  'Blast Juggler': {
    // "You can only activate this effect during your Standby Phase. Tribute this face-up card to select
    // and destroy 2 face-up monsters with an ATK 1000 or less": the Tribute is the cost; the 2 monsters
    // are chosen (targeted) and destroyed (current wording).
    text: 'During your Standby Phase: You can Tribute this card, then target 2 face-up monsters with 1000 or less ATK; destroy them.',
  },
  'The Unhappy Maiden': {
    // "sent to the Graveyard as a result of battle": destroyed by battle and sent to the GY.
    // "the Battle Phase for that turn ends immediately": end the Battle Phase.
    text: 'If this card is destroyed by battle and sent to the GY: End the Battle Phase.',
  },
};
