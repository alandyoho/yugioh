// Handlers for Spell and Trap Cards, batch 5 (see index.js). Written by a helper agent: only cards
// whose every unread sentence the reader can say the same way. Most of the batch is left out
// (lasting rules, triggers on other cards the duel doesn't watch, "declare", excavating, counts
// the reader has no wording for, ties between cards the reader has no wording for).
export default {
  'Ring of Destruction': {
    // The damage you take is the same as what your opponent takes: its original ATK, to each.
    // "whose ATK is less than or equal to their LP" is checked by the player.
    text: "During your opponent's turn: Target 1 face-up monster your opponent controls; destroy that target, and if you do, take damage equal to its original ATK, then inflict damage to your opponent equal to its original ATK.",
  },
  'Rain of Mercy': {
    text: 'Each player gains 1000 LP.',
  },
  'Accellight': {
    // '"Photon" or "Galaxy" monster': a "Photon" monster or a "Galaxy" monster, both Level 4 or lower.
    // "You cannot Normal Summon/Set during the turn you activate this card." is turn-locks.js's.
    text: 'If you control no monsters: Special Summon 1 Level 4 or lower "Photon" monster or 1 Level 4 or lower "Galaxy" monster from your Deck. You can only activate 1 "Accellight" per turn.',
  },
  'Offering to the Snake Deity': {
    // The reader's two-target wording takes 1 card on each side only, so the steps are written out:
    // 1 face-up Reptile monster you control and 2 cards your opponent controls, all targeted, destroyed.
    effects: [{
      text: 'Target 1 face-up Reptile monster you control and 2 cards your opponent controls; destroy all three targets.',
      steps: [
        { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { faceUp: true, race: 'Reptile', kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'graveyard', destroy: true },
        { do: 'move', pick: { from: ['monsters', 'spelltraps'], side: 'theirs', filter: { kind: 'card' }, n: 2, all: false, upTo: false, target: true }, to: 'graveyard', destroy: true },
      ],
      note: null,
      from: ['spelltraps'],
    }],
  },
};
