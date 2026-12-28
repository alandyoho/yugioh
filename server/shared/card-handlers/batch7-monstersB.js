// Handlers for Main Deck monsters, batch 7 (part B) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Fire Trooper': {
    // "you can send it to the Graveyard to inflict 1000 damage": sending it is the cost.
    text: 'When this card is Summoned: You can send this card to the GY; inflict 1000 damage to your opponent.',
  },
  'Izanami': {
    // "This card cannot be Special Summoned": restrictions.js. Returning to the hand in the End Phase:
    // the Spirit rule in server/src/rules.js. Discarding is the cost ("discard 1 card to add").
    text: 'When this card is Normal Summoned or flipped face-up: You can discard 1 card; add 1 Spirit monster from your GY to your hand.',
  },
  'Ghostrick Yeti': {
    // "Cannot be Normal Summoned, unless you control a "Ghostrick" monster": restrictions.js.
    text: 'Once per turn: You can change this card to face-down Defense Position. When this card is flipped face-up: You can target 1 "Ghostrick" monster on the field; it cannot be destroyed by battle or card effects this turn.',
  },
  'Blue-Blooded Oni': {
    text: 'When this card is Normal or Flip Summoned: Change this card to Defense Position. Once per turn: You can detach 1 Xyz Material you control to target 1 Level 4 Zombie-Type monster in your Graveyard; Special Summon that target.',
  },
  'Gishki Marker': {
    text: 'When this card is Summoned: You can target 1 "Gishki" Ritual Monster or 1 "Gishki" Ritual Spell in your GY; add it to your hand.',
  },
  'Super Defense Robot Monki': {
    text: 'When this card is Normal Summoned: You can Special Summon 1 "Super Defense Robot" monster or 1 "Orbital 7" from your hand. Once per turn: You can banish 1 Machine monster from your GY, then target 1 "Super Defense Robot" monster or 1 "Orbital 7" in your GY; add that target to your hand.',
  },
};
