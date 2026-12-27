// Handlers for Main Deck monsters, batch 2 (monsters B; see index.js). Keyed by the card's exact name.
// Sentences other code reads from the card's own text are left out of the handler text.
export default {
  'Red-Eyes Wyvern': {
    // The same text: the card's own is split at "Red-Eyes B." and its exception lost.
    text: 'During your End Phase, if you did not Normal Summon/Set a monster this turn: You can banish this card from your Graveyard; Special Summon 1 "Red-Eyes" monster from your Graveyard, except "Red-Eyes B. Chick".',
  },
  'Crass Clown': {
    // A position-change trigger: no trigger the duel checks, so the player uses it when it happens.
    text: "When this card is changed from Defense Position to Attack Position: Return 1 monster on your opponent's side of the field to the hand.",
  },
  'Dream Clown': {
    // A position-change trigger: no trigger the duel checks, so the player uses it when it happens.
    // "select 1 monster your opponent controls and destroy it": the current wording targets (the reader rewrites it the same way).
    text: 'When this card is changed from Attack Position to face-up Defense Position: Target 1 monster your opponent controls; destroy that target.',
  },
  'Ancient Gear Box': {
    // "with 500 ATK and/or DEF": a monster with 500 ATK or one with 500 DEF.
    text: 'If this card is added from the Deck or Graveyard to your hand, except by drawing it: You can add 1 EARTH Machine monster with 500 ATK or 1 EARTH Machine monster with 500 DEF from your Deck to your hand, except "Ancient Gear Box". You can only use this effect of "Ancient Gear Box" once per turn.',
  },
  'Granadora': {
    // "Normal Summoned, Flip Summoned or Special Summoned": any Summon.
    text: 'When this card is Summoned: Gain 1000 LP. When this card is destroyed and sent to the Graveyard: You take 2000 damage.',
  },
  'Legendary Six Samurai - Mizuho': {
    // "If you control "Legendary Six Samurai - Shinai", you can Special Summon this card (from your hand)": read as before (kept).
    text: 'If you control "Legendary Six Samurai - Shinai", you can Special Summon this card (from your hand). Once per turn: You can Tribute 1 other face-up "Six Samurai" monster, then target 1 card on the field; destroy that target.',
  },
  'Lightning, Dragon Ruler of Drafts': {
    // "1 Dragon or WIND monster": 1 Dragon monster or 1 WIND monster.
    text: 'You can discard this card and 1 Dragon monster or 1 WIND monster; Special Summon 1 "Tempest, Dragon Ruler of Storms" from your Deck, but it cannot attack this turn. You can only use this effect of "Lightning, Dragon Ruler of Drafts" once per turn.',
  },
  'Zolga': {
    // "The owner of this card gains": the effect resolves from the owner's GY, so its controller is the owner.
    // No trigger the duel checks for being Tributed for a Tribute Summon: the player uses it when it happens.
    text: 'When a monster is Tribute Summoned by Tributing this card: Gain 2000 LP.',
  },
  'Regenerating Mummy': {
    // "Return this card to the hand": from the GY, so added to your hand.
    text: "When this card is sent from your hand to your Graveyard by an opponent's card effect: Add this card to your hand.",
  },
};
