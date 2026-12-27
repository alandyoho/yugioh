// Handlers for Main Deck monsters, batch 5 (part A) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
const theirMonster = { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: false, upTo: false };
const named = (name, n) => ({ from: ['graveyard'], side: 'mine', filter: { named: name, exactName: true, kind: 'monster' }, n, all: false, upTo: false, target: true });

export default {
  'Infernity Necromancer': {
    // "If you have no cards in your hand, this card gains the following effect: Once per turn, ...":
    // the same effect, used only while your hand is empty (checked when it's used). "select" is the
    // older wording of "target" (the current text targets).
    text: 'When this card is Normal Summoned, it is changed to Defense Position. Once per turn, if you have no cards in your hand: You can target 1 "Infernity" monster in your GY, except "Infernity Necromancer"; Special Summon it.',
  },
  'Gray Wing': {
    // The current wording of "Discard 1 card from your hand during your Main Phase 1. This monster
    // can attack twice during the Battle Phase of this turn."
    text: 'During your Main Phase 1: You can discard 1 card; this card can attack twice this turn.',
  },
  'Darkflare Dragon': {
    // Its Special Summon reads as before; the second effect's two costs (a Dragon from the hand and
    // one from the Deck, both to the GY) have no single wording, so the effect is written out.
    text: 'You can Special Summon this card (from your hand) by banishing 1 LIGHT and 1 DARK monster from your GY.',
    effects: [{
      text: 'Once per turn: You can send 1 Dragon monster from your hand and 1 Dragon monster from your Deck to the GY, then target 1 card in either GY; banish that target.',
      steps: [
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { race: 'Dragon', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
        { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { race: 'Dragon', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
        { do: 'move', pick: { from: ['graveyard'], side: 'either', filter: { kind: 'card' }, n: 1, all: false, upTo: false, target: true }, to: 'banished' },
      ],
      note: null,
      from: ['monsters'],
      limit: { per: 'turn', index: 1 },
    }],
  },
  'Water Dragon': {
    // "Cannot be Normal Summoned/Set. Must be Special Summoned with "Bonding - H2O"" (restrictions.js)
    // and "The ATK of FIRE monsters and Pyro monsters on the field becomes 0" (stats.js) are read
    // from the card's own text. The GY effect targets two names at once, which no wording reads.
    effects: [{
      text: 'When this card is destroyed and sent to the GY: You can target 2 "Hydrogeddon" and 1 "Oxygeddon" in your GY; Special Summon them.',
      steps: [
        { do: 'move', pick: named('Hydrogeddon', 2), to: 'field', position: null },
        { do: 'move', pick: named('Oxygeddon', 1), to: 'field', position: null },
      ],
      note: null,
      from: ['graveyard'],
      trigger: 'graveyard',
      fromField: true,
      destroyed: true,
    }],
  },
  'Kryuel': {
    // "sent to the Graveyard as a result of battle": destroyed by battle and sent there. The reader
    // reads a called coin toss in an ignition effect but not after a trigger, so it's written out.
    effects: [{
      text: "When this card is destroyed by battle and sent to the GY: Toss a coin and call it. If you call it right, destroy 1 monster your opponent controls.",
      steps: [
        { do: 'coin', times: 1, atLeast: 1 },
        { do: 'move', pick: theirMonster, to: 'graveyard', destroy: true },
      ],
      note: null,
      from: ['graveyard'],
      trigger: 'graveyard',
      fromField: true,
      destroyed: true,
      cause: 'battle',
    }],
  },
};
