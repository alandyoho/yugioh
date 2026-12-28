// Handlers for Extra Deck monsters (Fusion, Synchro, Xyz), batch 5: see index.js. Keyed by the card's exact name.
// Written by a helper agent, to be reviewed. Sentences other code reads from the card's own text
// (restrictions.js, stats.js, turn-locks.js, substitutes.js, server/src/rules.js) and Summon
// conditions are left out of the handler text.
export default {
  'Chaos Emperor Dragon - Envoy of the End': {
    // Its Special Summon and the "You cannot activate other cards or effects" lock (turn-locks.js)
    // stay the card's own. The damage is counted before the cards go: every card your opponent
    // has in hand and on the field goes to their graveyard.
    keepText: true,
    covers: [/^Once per turn: You can pay 1000 LP; send as many cards in both players' hands and on the field as possible to the GY/i, /^You cannot activate other cards or effects during the turn you activate this card's effect/i],
    text: "Once per turn: You can pay 1000 LP; inflict 300 damage to your opponent for each card in your opponent's hand, then inflict 300 damage to your opponent for each card your opponent controls, then send all cards on the field to the GY, then send all cards in your opponent's hand to the GY, then send all cards in your hand to the GY.",
  },
  'Bujinki Amaterasu': {
    // "apply this effect, depending on whose turn it is": your turn, Special Summon; your opponent's
    // turn, add to the hand. One effect, once per turn either way (a shared limit).
    effects: [
      {
        text: 'Once per turn, during your turn: You can detach 1 Xyz Material from this card, then target 1 of your banished Level 4 or lower monsters; Special Summon that target.',
        steps: [{ do: 'detach', n: 1, cost: true }, { do: 'move', pick: { from: ['banished'], side: 'mine', filter: { levelMax: 4, kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'field', position: null }],
        note: null, from: ['monsters'], limit: { per: 'turn', shared: 'choice', index: 0 }, timing: { turn: 'mine', phases: null },
      },
      {
        text: "Once per turn, during your opponent's turn: You can detach 1 Xyz Material from this card, then target 1 of your banished Level 4 or lower monsters; add that target to your hand.",
        steps: [{ do: 'detach', n: 1, cost: true }, { do: 'move', pick: { from: ['banished'], side: 'mine', filter: { levelMax: 4, kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'hand' }],
        note: null, from: ['monsters'], limit: { per: 'turn', shared: 'choice', index: 1 }, timing: { turn: 'opponent', phases: null },
      },
    ],
  },
  'Gagaga Cowboy': {
    // "apply this effect, depending on this card's current battle position": in Defense Position,
    // 800 damage (turnNeeds.selfDefense). The Attack Position effect (a Damage Step boost on its next
    // attack this turn) is left to the player.
    effects: [{
      text: 'Once per turn, while this card is in Defense Position: You can detach 1 Xyz Material from this card; inflict 800 damage to your opponent.',
      steps: [{ do: 'detach', n: 1, cost: true }, { do: 'lp', who: 'opponent', amount: -800 }],
      note: 'In Attack Position instead: if it attacks an opponent\'s monster this turn, it gains 1000 ATK and that monster loses 500 ATK during the Damage Step only (done by hand)',
      from: ['monsters'], limit: { per: 'turn', index: 0 }, turnNeeds: { selfDefense: true },
    }],
  },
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
