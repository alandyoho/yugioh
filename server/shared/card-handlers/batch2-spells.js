// Handlers for Spell Cards, batch 2 (see index.js). Written by a helper agent: only cards whose
// every unread effect sentence the reader can say the same way. Most of the batch is left out
// (coin tosses, lasting rules, "same name as", "opponent chooses" and the like).
export default {
  'Burial from a Different Dimension': {
    // The reader has no "Target ... banished; return them to the GY" wording (a pronoun after a
    // target only moves cards on the field), so the step is written out: up to 3 banished monsters
    // (either player's), targeted, to their owners' GYs.
    effects: [{
      text: 'Target up to 3 banished monsters; return them to the GY.',
      steps: [{ do: 'move', pick: { from: ['banished'], side: 'either', filter: { kind: 'monster' }, n: 3, all: false, upTo: true, target: true }, to: 'graveyard' }],
      note: null,
      from: ['spelltraps'],
    }],
  },
  'The Flute of Summoning Kuriboh': {
    // "either add it to your hand or Special Summon it": the player picks one of the two.
    text: 'Apply 1 of these effects. ● Add 1 "Kuriboh" or "Winged Kuriboh" from your Deck to your hand. ● Special Summon 1 "Kuriboh" or "Winged Kuriboh" from your Deck.',
  },
};
