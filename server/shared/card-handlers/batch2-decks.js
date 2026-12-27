// Handlers for cards in the players' own decks. Keyed by the card's exact name; see index.js.
const fromGy = (name) => ({
  do: 'move',
  pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster', named: name, exactName: true }, n: 1, all: false, upTo: false, target: true },
  to: 'field',
  position: null,
});

export default {
  'Tiger Dragon': {
    // "Set cards in your opponent's Spell & Trap Zone" are the Set Spell/Trap Cards they control.
    text: "When this card is Tribute Summoned by Tributing a Dragon monster: You can target up to 2 Set Spell/Trap Cards your opponent controls; destroy those targets.",
  },
  'Valkyrion the Magna Warrior': {
    // Its own Special Summon (Tributing Alpha, Beta and Gamma) is read from its text; the handler
    // adds the second effect: Tribute it, then Special Summon one of each from your graveyard.
    keepText: true,
    sample: 'Cannot be Normal Summoned/Set. Must first be Special Summoned (from your hand) by Tributing 1 "Alpha The Magnet Warrior", "Beta The Magnet Warrior", and "Gamma The Magnet Warrior" from your hand and/or field. You can Tribute this card, then target 1 "Alpha The Magnet Warrior", "Beta The Magnet Warrior", and "Gamma The Magnet Warrior" in your Graveyard; Special Summon them.',
    covers: [/^You can Tribute this card, then target 1 "Alpha The Magnet Warrior"/i],
    effects: [{
      text: 'You can Tribute this card, then target 1 "Alpha The Magnet Warrior", "Beta The Magnet Warrior", and "Gamma The Magnet Warrior" in your Graveyard; Special Summon them.',
      from: ['monsters'],
      steps: [
        { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
        fromGy('Alpha The Magnet Warrior'),
        fromGy('Beta The Magnet Warrior'),
        fromGy('Gamma The Magnet Warrior'),
      ],
    }],
  },
};
