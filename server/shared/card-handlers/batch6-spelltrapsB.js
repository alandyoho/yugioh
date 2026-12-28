// Handlers for Spell and Trap Cards, batch 6 group B (see index.js). Written by a helper agent: only
// cards whose every unread sentence the reader can say the same way. Most of the batch is left out
// (random or opponent-chosen discards, "as many as possible", draws until a hand size, lasting
// rules and triggers the duel doesn't watch, die rolls other than "unless", counters on other cards).
export default {
  'Royal Tribute': {
    // "Both players discard any monsters in their hands": every monster in each hand goes to the GY.
    text: 'If you control "Necrovalley": Send all monsters from your hand to the GY, also send all monsters from your opponent\'s hand to the GY.',
  },
  'Temple of the Kings': {
    // "You can activate 1 Trap Card the turn it was Set." is the duel's (card-actions.js
    // activationTimingProblem, the temple flag). The other effect is one effect with two outcomes:
    // the cost (1 "Mystical Beast of Serket" in your Monster Zone and this card, to the GY) is paid
    // either way, and the player picks what to Special Summon; once per turn across both (a shared limit).
    effects: [
      {
        text: 'You can send 1 "Mystical Beast of Serket" in your Monster Zone and this card you control to the GY; Special Summon 1 monster from your hand or Deck.',
        steps: [
          { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { named: 'Mystical Beast of Serket', exactName: true, kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          { do: 'move', pick: { from: ['hand', 'deck'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'field', position: null },
        ],
        note: null, from: ['spelltraps'], limit: { per: 'turn', shared: 'choice', index: 0 },
      },
      {
        text: 'You can send 1 "Mystical Beast of Serket" in your Monster Zone and this card you control to the GY; Special Summon 1 Fusion Monster from your Extra Deck.',
        steps: [
          { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { named: 'Mystical Beast of Serket', exactName: true, kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          { do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: { frame: 'fusion', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'field', position: null },
        ],
        note: null, from: ['spelltraps'], limit: { per: 'turn', shared: 'choice', index: 1 },
      },
    ],
  },
};
