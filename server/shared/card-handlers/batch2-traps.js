// Handlers for Trap Cards, batch 2 (see index.js). Keyed by the card's exact name.
export default {
  'Needle Ceiling': {
    text: 'When there are 4 or more monsters on the field: Destroy all face-up monsters on the field.',
  },
  'Two-Pronged Attack': {
    // "Select and destroy 2 of your monsters and 1 of your opponent's monsters" (not targeted): both destroyed by the one effect.
    text: 'Destroy 2 monsters you control, then destroy 1 monster your opponent controls.',
  },
  'Attack and Receive': {
    text: 'When you take damage: Inflict 700 damage to your opponent, then inflict 300 damage to your opponent for each "Attack and Receive" in your Graveyard.',
  },
};
