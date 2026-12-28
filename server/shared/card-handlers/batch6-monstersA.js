// Handlers for Main Deck monsters, batch 6 (part A) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
const self = { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false };

export default {
  'Jirai Gumo': {
    // A called coin toss with only a "call it wrong" branch (Time Wizard's coin: heads is calling
    // it right, and nothing happens then); the LP loss is not a cost.
    effects: [{
      text: 'When this card declares an attack: Toss a coin and call it. If you call it wrong, lose half your LP.',
      steps: [
        { do: 'coin', times: 1, atLeast: 1, wrong: true },
        { do: 'lp', who: 'me', amount: 'half', coinWrong: true },
      ],
      note: null,
      from: ['monsters'],
      trigger: 'attacks',
    }],
  },
  'Kelbek': {
    // "A monster that attacks this card returns to the hand. Damage calculation is applied
    // normally.": Wall of Illusion's current wording (after damage calculation, mandatory).
    text: 'If this card is attacked by a monster, after damage calculation: Return that monster to the hand.',
  },
  'Cyber Valley': {
    // "You can use 1 of these effects.": each is its own effect (no once-per-turn). The first
    // (targeted for an attack: banish, draw 1, end the Battle Phase) reads from the card's text.
    // The other two banish at resolution (not a cost), so they're written out.
    keepText: true,
    covers: [/^(?:●\s*)?You can target 1 face-up monster you control and this card; banish both that target and this card, then draw 2 cards/i,
      /^(?:●\s*)?You can target 1 card in your GY; banish both this card and 1 card from your hand, then place that target on top of the Deck/i],
    sample: 'You can use 1 of these effects.\n● When this card is targeted for an attack by an opponent\'s monster: You can banish this card; draw 1 card, then end the Battle Phase.\n● You can target 1 face-up monster you control and this card; banish both that target and this card, then draw 2 cards.\n● You can target 1 card in your GY; banish both this card and 1 card from your hand, then place that target on top of the Deck.',
    effects: [
      {
        text: 'You can target 1 other face-up monster you control and this card; banish that target and this card, then draw 2 cards.',
        steps: [
          { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { other: true, faceUp: true, kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'banished' },
          { do: 'move', pick: self, to: 'banished' },
          { do: 'draw', n: 2 },
        ],
        note: null,
        from: ['monsters'],
      },
      {
        text: 'You can target 1 card in your GY; banish this card and 1 card from your hand, then place that target on top of the Deck.',
        steps: [
          { do: 'move', pick: self, to: 'banished' },
          { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'banished' },
          { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false, target: true }, to: 'deck', top: true },
        ],
        note: null,
        from: ['monsters'],
      },
    ],
  },
  'Winged Kuriboh LV10': {
    // "Cannot be Normal Summoned/Set. Must be Special Summoned with "Transcendent Wings"":
    // restrictions.js. The damage is the total original ATK of the monsters it destroyed (Time
    // Wizard's ofAll: the cards the step before destroyed, by their printed ATK).
    effects: [{
      text: "During your opponent's Battle Phase (Quick Effect): You can Tribute this face-up card; destroy all Attack Position monsters your opponent controls, and if you do, inflict damage to your opponent equal to the total original ATK of the destroyed monsters.",
      steps: [
        { do: 'move', pick: self, to: 'graveyard', cost: true },
        { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { attackPosition: true, kind: 'monster' }, n: 1, all: true, upTo: false }, to: 'graveyard', destroy: true },
        { do: 'lp', who: 'opponent', amount: 0, equalTo: 'atk', sign: -1, ofAll: true },
      ],
      note: null,
      from: ['monsters'],
      timing: { turn: 'opponent', phases: ['battle'] },
    }],
  },
};
