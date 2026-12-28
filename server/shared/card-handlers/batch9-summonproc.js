// Handlers for cards with Summon procedures and Summon limits, batch 9 (see index.js). Written by a
// helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
// "and cannot be Special Summoned by other ways" is swallowed by the reader's own reading of a
// Summon procedure (card-actions.js "Must be Special Summoned ... by ..."), as for the cards it reads.
export const BATCH9_SUMMONPROC = {
  'Trap Eater': {
    // "Cannot be Normal Summoned/Set" is restrictions.js's. The procedure's cost (a face-up Trap your
    // opponent controls, sent to the GY) has no "by sending" wording the reader takes, so the
    // procedure is written out in the shape the reader gives its own procedures.
    effects: [{
      text: 'You can Special Summon this card (from your hand) by sending 1 face-up Trap your opponent controls to the GY.',
      steps: [
        { do: 'move', pick: { from: ['spelltraps'], side: 'theirs', filter: { faceUp: true, kind: 'trap' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true, tribute: false },
        { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', position: null },
      ],
      note: null, from: ['hand'],
    }],
  },
  'Lightray Sorcerer': {
    // "Cannot be Normal Summoned or Set" and "This card cannot attack during the turn you activate
    // this effect" are restrictions.js's. "while 3 or more of your LIGHT monsters are banished": a
    // count of your banished LIGHT monsters (boardNeeds pile), checked when it's Summoned.
    text: 'If you have 3 or more banished LIGHT monsters, you can Special Summon this card (from your hand). Once per turn: You can target 1 of your banished LIGHT monsters and 1 face-up monster on the field; shuffle the first target into the Deck, and if you do, banish the second target.',
  },
  'Rainbow Dark Dragon': {
    // "(This card is always treated as an "Ultimate Crystal" card.)" is read from the card's own text
    // (card-actions.js TREATED_AS); "Cannot be Normal Summoned/Set" is restrictions.js's.
    // The procedure: 7 DARK monsters with different names from your GY (pick.differentNames, checked
    // by the duel screen and the bot). The second effect: every other DARK monster on your field and
    // in your GY in one cost, then 500 ATK for each card it banished (perMoved).
    effects: [
      {
        text: 'You can Special Summon this card (from your hand) by banishing 7 DARK monsters with different names from your GY.',
        steps: [
          { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { attribute: 'DARK', kind: 'monster' }, n: 7, all: false, upTo: false, differentNames: true }, to: 'banished', cost: true, tribute: false },
          { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', position: null },
        ],
        note: null, from: ['hand'],
      },
      {
        text: 'You can banish all other DARK monsters from your field and GY; this card gains 500 ATK for each card banished.',
        steps: [
          { do: 'move', pick: { from: ['monsters', 'graveyard'], side: 'mine', filter: { other: true, attribute: 'DARK', kind: 'monster' }, n: 1, all: true, upTo: false }, to: 'banished', cost: true },
          { do: 'stats', self: true, atk: 500, def: 0, until: null, perMoved: true },
        ],
        note: null, from: ['monsters'],
      },
    ],
  },
};
export default BATCH9_SUMMONPROC;
