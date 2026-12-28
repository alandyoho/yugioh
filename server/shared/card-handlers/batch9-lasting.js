// Handlers for cards with lasting protections and locks, batch 9 (see index.js). Written by a helper
// agent, to be reviewed. Most cards of this group need a lasting rule the app doesn't have; the ones
// here are those whose other wording was all that stood in the way.
export default {
  'Dancing Fairy': {
    // "As long as this card remains in face-up Defense Position on your side of the field, increase
    // your Life Points by 1000 points during each of your Standby Phases": the Standby Phase gain,
    // only while it is in face-up Defense Position (effect.ownNeeds.faceUpDefense).
    text: 'During each of your Standby Phases: Gain 1000 LP. This card must be in face-up Defense Position to activate and to resolve this effect.',
  },
  'Coach Goblin': {
    // "you can return 1 Normal Monster Card in your hand to the bottom of your Deck during your End
    // Phase to draw 1 card from your Deck. You can only use this effect once per turn.": the return
    // is the cost, to the bottom of the Deck (step.bottom), not shuffled in.
    effects: [{
      text: 'Once per turn, during your End Phase: You can place 1 Normal Monster from your hand on the bottom of your Deck; draw 1 card.',
      steps: [
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { frame: 'normal', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'deck', bottom: true, cost: true },
        { do: 'draw', n: 1 },
      ],
      note: null, from: ['monsters'], trigger: 'phase', phase: 'end', turn: 'mine', limit: { per: 'turn', index: 0 }, timing: { turn: 'mine', phases: ['end'] },
    }],
  },
};
