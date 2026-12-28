// Handlers for Main Deck monsters, batch 6 (part B) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Carboneddon': {
    // "If this card battles a FIRE monster, during damage calculation: This card gains 1000 ATK during
    // damage calculation only.": stats.js (parseBattleEffects) reads it from the card's own text.
    text: 'You can banish this card from your GY; Special Summon 1 Level 7 or lower Dragon Normal Monster from your hand or Deck in Defense Position. You can only use this effect of "Carboneddon" once per turn.',
  },
  'Scrap Recycler': {
    // Its Summon effect (send 1 Machine monster from the Deck) is read from its text; the handler adds
    // the second effect: shuffling the 2 monsters into the Deck is the cost (not a target), then draw 1.
    keepText: true,
    sample: 'When this card is Normal or Special Summoned: You can send 1 Machine monster from your Deck to the GY. Once per turn: You can shuffle 2 Level 4 EARTH Machine monsters from your GY into the Deck; draw 1 card.',
    covers: [/^Once per turn: You can shuffle 2 Level 4 EARTH Machine monsters from your GY into the Deck; draw 1 card/i],
    effects: [{
      text: 'Once per turn: You can shuffle 2 Level 4 EARTH Machine monsters from your GY into the Deck; draw 1 card.',
      steps: [
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { level: 4, attribute: 'EARTH', race: 'Machine', kind: 'monster' }, n: 2, all: false, upTo: false }, to: 'deck', cost: true },
        { do: 'draw', n: 1 },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
    }],
  },
};
