// Handlers for some of the most-viewed cards left over (see index.js).
export default {
  'Honest': {
    // "return this face-up card from the field to the hand": the common wording. Its Damage Step
    // effect is battle-tricks.js's.
    keepText: true,
    covers: [/^During your Main Phase: You can return this face-up card from the field to the hand\.?$/i],
    text: 'During your Main Phase: You can return this card to your hand.',
  },
  'Ancient Fairy Dragon': {
    // "destroy as many cards in the Field Zones as possible (min. 1), and if you do, gain 1000 LP,
    // then you can add 1 Field Spell with a different name than the destroyed card(s)": the cards in
    // the Field Zones are Field Spells; with none destroyed, no LP. The different-name rule is the
    // player's to keep. Its first effect reads from the card.
    keepText: true,
    covers: [/^During your Main Phase: You can destroy as many cards in the Field Zones as possible \(min\. 1\), and if you do, gain 1000 LP, then you can add 1 Field Spell with a different name than the destroyed card\(s\), from your Deck to your hand\.?$/i],
    text: 'Once per turn, during your Main Phase: You can destroy all Field Spells on the field, and if you do, gain 1000 LP, then you can add 1 Field Spell from your Deck to your hand.',
  },
};
