// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz), batch 5: see index.js. Keyed by the card's exact name.
// Written by a helper agent, to be reviewed. Sentences other code reads from the card's own text
// (restrictions.js, stats.js, turn-locks.js, substitutes.js, server/src/rules.js) and Summon
// conditions are left out of the handler text.
export default {
  'Number 34: Terror-Byte': {
    // "detach 1 Xyz Material from this card to target ...": the detach is the cost, then the target.
    text: 'Once per turn: You can detach 1 Xyz Material from this card, then target 1 Level 4 or lower Attack Position monster your opponent controls; take control of that target until the End Phase.',
  },
  'HTS Psyhemuth': {
    text: "After damage calculation, when this card battles an opponent's monster: You can banish that monster, also banish this card.",
  },
  'CXyz Comics Hero Legend Arthur': {
    // "Once per turn, this card cannot be destroyed by battle." is restrictions.js's.
    // The gained effect, without its bullet (the reader reads the bullet's trigger only without it).
    text: 'If this card has "Comics Hero King Arthur" as an Xyz Material, it gains this effect. When this card destroys a monster by battle and sends it to the Graveyard: You can detach 1 Xyz Material from this card; banish the destroyed monster, and if you do, inflict damage to your opponent equal to its original ATK.',
  },
};
