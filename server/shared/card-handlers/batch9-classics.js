// Handlers for classic cards whose old wordings the reader doesn't know (see index.js).
const ALL_FACE_UP = { from: ['monsters'], side: 'either', filter: { faceUp: true, kind: 'monster' }, n: 1, all: true, upTo: false };
export default {
  'Shield & Sword': {
    // "Switch the original ATK and DEF of all face-up monsters currently on the field, until the end
    // of this turn": each takes the other's printed value (set 'swapOriginal').
    covers: [/^Switch the original ATK and DEF of all face-up monsters currently on the field, until the end of this turn\.?$/i],
    effects: [{
      text: 'Switch the original ATK and DEF of all face-up monsters currently on the field, until the end of this turn.',
      steps: [{ do: 'stats', pick: ALL_FACE_UP, set: { atk: 'swapOriginal', def: 'swapOriginal' }, atk: 0, def: 0, until: 'turn' }],
      note: null, from: ['spelltraps'],
    }],
  },
  'Reload': {
    // "Add all cards in your hand to your Deck and shuffle it. Then draw the same number of cards
    // that you added to your Deck": the hand's count (MOVED_N, 9 in card-actions.js; not imported,
    // as it imports this file).
    covers: [/^Add all cards in your hand to your Deck and shuffle it\.?$/i, /^Then draw the same number of cards that you added to your Deck\.?$/i],
    effects: [{
      text: 'Shuffle your entire hand into the Deck, then draw as many cards as you shuffled.',
      steps: [
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'deck' },
        { do: 'draw', n: 9 },
      ],
      note: null, from: ['spelltraps'],
    }],
  },
};
