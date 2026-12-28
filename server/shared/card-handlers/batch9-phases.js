// Handlers for End Phase and Standby Phase effects, batch 9 (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Elemental HERO Ocean': {
    // "target 1 "HERO" monster you control or in your Graveyard; return that target to the hand":
    // one of the two places, the player's choice; both share the one use each turn.
    text: 'Once per turn, during your Standby Phase: You can activate 1 of these effects.\n● Target 1 "HERO" monster you control; return that target to the hand.\n● Target 1 "HERO" monster in your GY; add that target to your hand.',
  },
  'Recycle': {
    // "by paying 300 Life Points, select 1 non-Monster Card in your Graveyard and return it to the
    // bottom of your Deck": the payment is the cost; a non-Monster card is a Spell/Trap.
    text: 'During your Standby Phase: You can pay 300 LP, then target 1 Spell/Trap in your Graveyard; place that target on the bottom of your Deck.',
  },
  'Wild Nature\'s Release': {
    // "until the End Phase" is to the end of this turn; "During the End Phase, destroy it": the
    // target is destroyed at this turn's End Phase (do: 'atEnd', server/src/rules.js).
    text: 'Target 1 face-up Beast or Beast-Warrior monster; it gains ATK equal to its DEF until the end of this turn. During the End Phase of this turn, destroy that monster.',
  },
  'Samsara Lotus': {
    // "you can Special Summon this card from your Graveyard in face-up Attack Position": from the GY
    // (phase trigger with controlNone). "This card's controller takes 1000 damage during each of
    // their Standby Phases": while you control it, in your Standby Phases.
    text: 'During your End Phase, if this card is in your GY and you control no Spell/Trap Cards: You can Special Summon this card in Attack Position. During each of your Standby Phases: Take 1000 damage.',
  },
  'Return from the Different Dimension': {
    // "Special Summon as many of your banished monsters as possible. During the End Phase, banish all
    // monsters that were Special Summoned by this effect": all of them (as zones allow), each marked
    // to be banished in this turn's End Phase (card.endPhaseGo).
    text: 'Pay half your LP; Special Summon all of your banished monsters, but banish them during the End Phase.',
  },
  'Majestic Red Dragon': {
    // "Cannot be destroyed by card effects": restrictions.js. "These changes last until the end of
    // this turn": both the negation and the ATK gain. "return this card from the field to the Extra
    // Deck": a Synchro Monster shuffled into the Deck goes to the Extra Deck.
    text: 'After damage calculation, if this card attacks: Destroy all Defense Position monsters on the field. Once per turn: You can target 1 face-up monster your opponent controls; negate its effects until the end of this turn, and if you do, this card gains ATK equal to that monster\'s ATK until the end of this turn. During the End Phase: Target 1 "Red Dragon Archfiend" in your Graveyard; shuffle this card into the Deck, then Special Summon that target.',
  },
  'Queen Angel of Roses': {
    // "You can Tribute Summon this card in face-up Attack Position by Tributing 1 Plant-Type
    // monster": a Summon condition, the player's. "Destroy the 1 face-up monster on the field that
    // has the lowest ATK (your choice, if tied)": either side (filter.extreme over both fields).
    effects: [{
      text: 'Once per turn, during your Standby Phase: Destroy the 1 face-up monster on the field that has the lowest ATK (your choice, if tied).',
      steps: [
        { do: 'move', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster', faceUp: true, extreme: { way: 'lowest', stat: 'atk' } }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true },
      ],
      note: null, from: ['monsters'], trigger: 'phase', phase: 'standby', turn: 'mine', limit: { per: 'turn', index: 0 }, timing: { turn: 'mine', phases: ['standby'] },
    }],
  },
};
