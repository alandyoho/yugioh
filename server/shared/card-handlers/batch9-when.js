// Handlers for "When this card is ...", "If this card is ..." and "If/When this card destroys ..."
// effects, batch 9 (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Mist Valley Baby Roc': {
    // "sent directly from the hand to the Graveyard": the trigger for a card sent from the hand to the
    // GY; "Special Summon it" is this card, from the GY.
    text: 'When this card is sent from the hand to the GY: You can Special Summon this card.',
  },
  'Fire King Avatar Yaksha': {
    sample: 'If a face-up "Fire King" monster you control is destroyed by a card effect (except during the Damage Step): You can Special Summon this card from your hand. If this card is destroyed and sent to the Graveyard: You can destroy 1 card in your hand or that you control. You can only use this effect of "Fire King Avatar Yaksha" once per turn.',
    // "destroy 1 card in your hand or that you control": one of your cards in the hand or on the
    // field. "You can only use this effect ... once per turn" is this effect's (hard) limit. Its
    // Special Summon from the hand reads from the card.
    keepText: true,
    covers: [/^If this card is destroyed and sent to the (?:GY|Graveyard): You can destroy 1 card in your hand or that you control\.?$/i],
    effects: [{
      text: 'If this card is destroyed and sent to the GY: You can destroy 1 card in your hand or that you control.',
      steps: [
        { do: 'move', pick: { from: ['hand', 'monsters', 'spelltraps'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true },
      ],
      note: null, from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, limit: { hard: true, per: 'turn', index: 1 },
    }],
  },
  'Helping Robo for Combat': {
    // "Draw 1 card, then return 1 card from your hand to the bottom of the Deck": both happen (not
    // optional); the returned card is any card in the hand, the drawn one included.
    effects: [{
      text: "If this card destroys an opponent's monster by battle: Draw 1 card, then return 1 card from your hand to the bottom of the Deck.",
      steps: [
        { do: 'draw', n: 1 },
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'deck', bottom: true },
      ],
      note: null, from: ['monsters'], trigger: 'battleKill',
    }],
  },
  'Wroughtweiler': {
    // "Target 1 "Elemental HERO" card and 1 "Polymerization" in your Graveyard; add both those
    // targets to your hand": one target of each (as Scrap Dragon's "target 1 card you control and
    // 1 card your opponent controls"), both added.
    effects: [{
      text: 'When this card is destroyed by battle and sent to the GY: Target 1 "Elemental HERO" card and 1 "Polymerization" in your GY; add both those targets to your hand.',
      steps: [
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { named: 'Elemental HERO', kind: 'card' }, n: 1, all: false, upTo: false, target: true }, to: 'hand' },
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { named: 'Polymerization', exactName: true, kind: 'card' }, n: 1, all: false, upTo: false, target: true }, to: 'hand' },
      ],
      note: null, from: ['graveyard'], trigger: 'graveyard', fromField: true, destroyed: true, cause: 'battle',
    }],
  },
  'Sun Dragon Inti': {
    sample: 'If this card is destroyed by battle and sent to the GY: Destroy the monster that destroyed this card, and if you do, inflict damage to your opponent equal to half the ATK that monster had on the field. Once per turn, during the Standby Phase of the next turn after this card on the field was destroyed: You can target 1 "Moon Dragon Quilla" in your GY; Special Summon that target.',
    // "half the ATK that monster had on the field": half the destroyed monster's ATK (the card
    // picked by the destroy). Its Standby Phase effect reads from the card.
    keepText: true,
    covers: [/^If this card is destroyed by battle and sent to the (?:GY|Graveyard): Destroy (?:the monster that destroyed this card|⟦battled⟧), and if you do, inflict damage to your opponent equal to half the ATK (?:that monster|⟦battled⟧) had on the field\.?$/i],
    text: 'If this card is destroyed by battle and sent to the GY: Destroy the monster that destroyed this card, and if you do, inflict damage to your opponent equal to half of its ATK.',
  },
  'Fortune Lady Wind': {
    // "This card's ATK and DEF are equal to its Level x 300": stats.js. The Level rise is Fortune
    // Lady Light's wording ("(max. 12)" is dropped by the reader, as for the other Fortune Ladies).
    // "destroy a number of Spell or Trap Cards your opponent controls equal to the number of face-up
    // "Fortune Lady" monsters you control": as many as that (pick.countOf), as R - Righteous Justice.
    text: 'During each of your Standby Phases: Increase this card\'s Level by 1 (max. 12). When this card is Normal Summoned: You can destroy Spell/Trap Cards your opponent controls equal to the number of face-up "Fortune Lady" monsters you control.',
  },
};
