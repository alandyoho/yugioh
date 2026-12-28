// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz), batch 6: see index.js. Keyed by the card's exact name.
// Written by a helper agent, to be reviewed. Sentences other code reads from the card's own text
// (restrictions.js, stats.js, turn-locks.js, substitutes.js, server/src/rules.js) and Summon
// conditions are left out of the handler text.
const shuffleAll = (pick) => ({ do: 'move', pick: { ...pick, n: 1, all: true, upTo: false }, to: 'deck' });

export default {
  'Dark End Dragon': {
    // The loss of 500 ATK and DEF lasts (no end); the target is sent to the GY, not destroyed.
    text: 'Once per turn: You can target 1 monster your opponent controls; this card loses 500 ATK and DEF, then send that target to the GY.',
  },
  'Rainbow Neos': {
    // "Must be Fusion Summoned with the above Fusion Material Monsters and cannot be Special
    // Summoned by other ways" is the Summon rules' (server/src/rules.js). "Once per turn: You can
    // activate 1 of these effects": one limit shared by the three. Each sends its cost to the GY,
    // then shuffles the opponent's cards into their Deck (the reader has no wording for
    // "shuffle all ... into the Deck", so the steps are written out).
    effects: [
      {
        text: "Once per turn: You can send 1 monster you control to the GY; shuffle all monsters your opponent controls into the Deck.",
        steps: [
          { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          shuffleAll({ from: ['monsters'], side: 'theirs', filter: { kind: 'monster' } }),
        ],
        note: null, from: ['monsters'], limit: { per: 'turn', shared: 'choice', index: 0 },
      },
      {
        text: "Once per turn: You can send 1 Spell/Trap you control to the GY; shuffle all Spells and Traps your opponent controls into the Deck.",
        steps: [
          { do: 'move', pick: { from: ['spelltraps'], side: 'mine', filter: { kind: 'spelltrap' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          shuffleAll({ from: ['spelltraps'], side: 'theirs', filter: { kind: 'spelltrap' } }),
        ],
        note: null, from: ['monsters'], limit: { per: 'turn', shared: 'choice', index: 1 },
      },
      {
        text: "Once per turn: You can send the top card of your Deck to the GY; shuffle all cards in your opponent's GY into the Deck.",
        steps: [
          { do: 'mill', n: 1 },
          shuffleAll({ from: ['graveyard'], side: 'theirs', filter: { kind: 'card' } }),
        ],
        note: null, from: ['monsters'], limit: { per: 'turn', shared: 'choice', index: 2 },
      },
    ],
  },
};
