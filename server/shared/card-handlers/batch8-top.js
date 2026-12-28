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
    sample: "During your Main Phase: You can destroy as many cards in the Field Zones as possible (min. 1), and if you do, gain 1000 LP, then you can add 1 Field Spell with a different name than the destroyed card(s), from your Deck to your hand.",
    // "destroy as many cards in the Field Zones as possible (min. 1), and if you do, gain 1000 LP,
    // then you can add 1 Field Spell with a different name than the destroyed card(s)": the cards in
    // the Field Zones are Field Spells; with none destroyed, no LP; the search skips the destroyed
    // names (pick.notNamesOfLast). Its first effect reads from the card.
    keepText: true,
    covers: [/^During your Main Phase: You can destroy as many cards in the Field Zones as possible(?: \(min\. 1\)| )?, and if you do, gain 1000 LP, then you can add 1 Field Spell with a different name than the destroyed card(?:\(s\)| )?, from your Deck to your hand\.?$/i],
    effects: [{
      text: 'Once per turn, during your Main Phase: You can destroy all Field Spells on the field, and if you do, gain 1000 LP, then you can add 1 Field Spell with a different name than the destroyed cards from your Deck to your hand.',
      steps: [
        { do: 'move', pick: { from: ['spelltraps'], side: 'either', filter: { sub: 'Field', kind: 'spell' }, n: 1, all: true, upTo: false }, to: 'graveyard', destroy: true },
        { do: 'lp', who: 'me', amount: 1000, ifDone: true },
        { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { sub: 'Field', kind: 'spell' }, n: 1, all: false, upTo: false, notNamesOfLast: true }, to: 'hand', optional: true },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 1 }, timing: { turn: 'mine', phases: ['main1', 'main2'] },
    }],
  },
  'Fairy Box': {
    // "If you call it right, the attacking monster's ATK becomes 0 until the end of the Battle Phase":
    // the attacker, as the reader names it; to the end of the turn (no battle is left after the
    // Battle Phase). Its Standby Phase cost reads from the card (upkeep.js).
    keepText: true,
    covers: [/^When your opponent's monster declares an attack: Toss a coin and call it\.?$/i, /^If you call it right, the attacking monster's ATK becomes 0 until the end of the Battle Phase\.?$/i],
    text: "When your opponent's monster declares an attack: Toss a coin and call it. If you call it right, target the attacking monster; its ATK becomes 0 until the end of the Battle Phase.",
  },
  'Kuraz the Light Monarch': {
    sample: "When this card is Normal or Special Summoned: You can target up to 2 cards on the field; destroy those targets, and if you do, each player can draw 1 card for each of the cards they controlled that was destroyed by this effect.",
    // "each player can draw 1 card for each of the cards they controlled that was destroyed by this
    // effect": the targets on each side (step.drawOfSide). Your opponent's draw is made for them.
    // "This card cannot attack during the turn it is Normal or Special Summoned" is restrictions.js's.
    keepText: true,
    covers: [/^When this card is Normal or Special Summoned: You can target up to 2 cards on the field; destroy those targets, and if you do, each player can draw 1 card for each of the cards they controlled that was destroyed by this effect\.?$/i],
    effects: [{
      text: 'When this card is Normal or Special Summoned: You can target up to 2 cards on the field; destroy those targets, and if you do, each player draws 1 card for each of their cards destroyed.',
      steps: [
        { do: 'move', pick: { from: ['monsters', 'spelltraps'], side: 'either', filter: { kind: 'card' }, n: 2, all: false, upTo: true, target: true }, to: 'graveyard', destroy: true },
        { do: 'draw', n: 1, drawOfSide: 'mine', ifDone: true },
        { do: 'drawTheirs', n: 1, drawOfSide: 'theirs' },
      ],
      note: null, from: ['monsters'], trigger: 'summoned', how: 'any',
    }],
  },
  'Spore': {
    // "increase its Level by the Level of that banished monster": the cost's Level, set as it lands
    // (step.levelPlusOfLast). Once per Duel for each player.
    covers: [/^If this card is in your Graveyard: You can banish 1 other Plant-Type monster from your Graveyard; Special Summon this card from your Graveyard and increase its Level by the Level of that banished monster\.?$/i, /^Each player can only activate the effect of "Spore" once per Duel\.?$/i],
    effects: [{
      text: 'Once per Duel, if this card is in your Graveyard: You can banish 1 other Plant monster from your Graveyard; Special Summon this card, and increase its Level by the Level of that monster.',
      steps: [
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { other: true, race: 'Plant', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'banished', cost: true },
        { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'field', position: null, levelPlusOfLast: true },
      ],
      note: null, from: ['graveyard'], limit: { hard: true, per: 'duel', index: 0 },
    }],
  },
  'Number C107: Neo Galaxy-Eyes Tachyon Dragon': {
    // "negate the effects of all other face-up cards currently on the field": the monsters and the
    // Spells and Traps, until the end of this turn. "also your opponent cannot activate cards or
    // effects on the field" is turn-locks.js's (read from the card's text). The gained effect: 3
    // attacks (attackExtra 2), while it has "Number 107" as material (materialNeeds).
    covers: [/^Once per turn: You can detach 1 Xyz Material from this card; until the end of this turn, negate the effects of all other face-up cards currently on the field, also your opponent cannot activate cards or effects on the field\.?$/i,
      /^If this card has "Number 107: Galaxy-Eyes Tachyon Dragon" as an Xyz Material, it gains this effect\.?$/i, /^(?:● )?You can Tribute 2 monsters; this card can make up to 3 attacks on monsters during each Battle Phase this turn\.?$/i],
    effects: [
      {
        text: 'Once per turn: You can detach 1 Xyz Material from this card; until the end of this turn, negate the effects of all other face-up cards on the field, also your opponent cannot activate cards or effects on the field.',
        steps: [
          { do: 'detach', n: 1, cost: true },
          { do: 'negate', pick: { from: ['monsters'], side: 'either', filter: { other: true, faceUp: true, kind: 'monster' }, n: 1, all: true, upTo: false }, untilEndOfTurn: true },
          { do: 'negate', pick: { from: ['spelltraps'], side: 'either', filter: { other: true, faceUp: true, kind: 'card' }, n: 1, all: true, upTo: false }, untilEndOfTurn: true },
        ],
        note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
      },
      {
        text: 'If this card has "Number 107: Galaxy-Eyes Tachyon Dragon" as material: You can Tribute 2 monsters; this card can attack up to 3 times during each Battle Phase this turn.',
        steps: [
          { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 2, all: false, upTo: false }, to: 'graveyard', cost: true, tribute: true },
          { do: 'attackTwice', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, extraOfLast: true, extra: 2 },
        ],
        note: 'Only attacks on monsters: its third attack on your opponent directly is yours to skip',
        from: ['monsters'], materialNeeds: { filter: { name: 'Number 107: Galaxy-Eyes Tachyon Dragon' }, text: 'Number 107: Galaxy-Eyes Tachyon Dragon' },
      },
    ],
  },
  'Dawn of the Herald': {
    sample: "When \"Herald of Perfection\" is Ritual Summoned by this card's effect: You can banish this card from your Graveyard, then target 1 of the monsters in your Graveyard that was Tributed for that Ritual Summon; return that target to your hand.",
    // "When "Herald of Perfection" is Ritual Summoned by this card's effect": from the graveyard, on
    // the Ritual Summon it made (card.ritualBy, set by the duel screen and the bot; triggers.js);
    // the target is one of that Summon's Tributes (card.ritualTributes, pick.tributedFor). Its Ritual
    // Summon is the duel screen's.
    keepText: true,
    covers: [/^When "Herald of Perfection" is Ritual Summoned by this card's effect: You can banish this card from your Graveyard, then target 1 of the monsters in your Graveyard that was Tributed for that Ritual Summon; return that target to your hand\.?$/i],
    effects: [{
      text: 'When "Herald of Perfection" is Ritual Summoned by this card: You can banish this card from your Graveyard, then target 1 monster in your Graveyard that was Tributed for it; add that target to your hand.',
      steps: [
        { do: 'move', pick: { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false }, to: 'banished', cost: true },
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false, target: true, tributedFor: true }, to: 'hand' },
      ],
      note: null, from: ['graveyard'], trigger: 'otherSummoned', watched: { filter: { named: 'Herald of Perfection', exactName: true, kind: 'monster' }, side: 'mine', ritualBySelf: true },
    }],
  },
  'Monster Recovery': {
    // "Target 1 monster you control that is owned by you; ... shuffle it and your entire hand into
    // the Deck, also, after that, draw cards equal to the number of cards you shuffled from your
    // hand": the hand's count (MOVED_N). The activation rule about your opponent's cards in your
    // hand is the players'.
    covers: [/^Target 1 monster you control that is owned by you; if that monster is still on the field, shuffle it and your entire hand into the Deck, also, after that, draw cards equal to the number of cards you shuffled from your hand into the Deck by this effect\.?$/i, /^\(You cannot activate this card if you have a card in your hand that is owned by your opponent\.\)$/i],
    effects: [{
      text: 'Target 1 monster you control that you own; shuffle it and your entire hand into the Deck, then draw as many cards as you shuffled from your hand.',
      steps: [
        { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster', notTaken: true }, n: 1, all: false, upTo: false, target: true }, to: 'deck' },
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'deck' },
        { do: 'draw', n: 9 }, // MOVED_N in card-actions.js (not imported: it imports this file)
      ],
      note: null, from: ['spelltraps'],
    }],
  },
  'Roulette Barrel': {
    // "roll a six-sided die twice, choose 1 result, and destroy 1 monster on the field whose Level is
    // equal to that result": a monster whose Level is either roll (choosing the monster chooses the
    // result).
    covers: [/^Once per turn: You can roll a six-sided die twice, choose 1 result, and destroy 1 monster on the field whose Level is equal to that result\.?$/i],
    effects: [{
      text: 'Once per turn: You can roll a six-sided die twice, then destroy 1 monster on the field whose Level is equal to one of the results.',
      steps: [
        { do: 'die', rolls: 2, unless: [] },
        { do: 'move', pick: { from: ['monsters'], side: 'either', filter: { faceUp: true, kind: 'monster' }, n: 1, all: false, upTo: false, levelsOfRoll: true }, to: 'graveyard', destroy: true },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
    }],
  },
  'Obedience Schooled': {
    sample: "If you control no monsters: Special Summon 3 Level 2 or lower Beast-Type Effect Monsters with different names from your Deck. Their effects are negated, and they are destroyed during the End Phase.",
    // "Special Summon 3 ... with different names from your Deck. Their effects are negated, and they
    // are destroyed during the End Phase.": pick.differentNames (the duel screen and the bot check
    // it). "you cannot Special Summon for the rest of this turn, except Beast-Type monsters" is
    // turn-locks.js's.
    keepText: true,
    covers: [/^If you control no monsters: Special Summon 3 Level 2 or lower Beast-Type Effect Monsters with different names from your Deck\.?$/i, /^Their effects are negated, and they are destroyed during the End Phase\.?$/i],
    effects: [{
      text: 'If you control no monsters: Special Summon 3 Level 2 or lower Beast Effect Monsters with different names from your Deck, but negate their effects, also destroy them during the End Phase.',
      steps: [
        { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { levelMax: 2, race: 'Beast', frame: 'effect', kind: 'monster' }, n: 3, all: false, upTo: false, differentNames: true }, to: 'field', position: null, negateSummoned: true, endPhase: 'destroy' },
      ],
      note: null, from: ['spelltraps'], boardNeeds: [{ side: 'mine', none: true, filter: { kind: 'monster' }, other: false }],
    }],
  },
};
