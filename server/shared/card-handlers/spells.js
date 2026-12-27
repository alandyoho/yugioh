// Handlers for Spell Cards (see index.js). Keyed by the card's exact name.
export default {
  'Fusion Recovery': {
    // Both are targeted on the card; here the second is chosen as the effect resolves (it's in the GY either way).
    text: 'Target 1 "Polymerization" in your GY; add it to your hand, then add 1 monster that was used as material for a Fusion Summon from your GY to your hand.',
  },
  'Spell Shattering Arrow': {
    text: 'Destroy all face-up Spell Cards your opponent controls, and if you do, inflict 500 damage to your opponent for each card destroyed by this effect.',
  },
};
