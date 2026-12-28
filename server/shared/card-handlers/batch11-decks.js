// The last unfinished cards in the players' own decks.
const SELF = { self: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false };
const deckSpellcaster = { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { race: 'Spellcaster', atkMax: 2000, kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'field', position: 'attack' };

export default {
  'Swords of Revealing Light': {
    // The attack ban is restrictions.js's, its 3 turns countdowns.js's. With no face-down monster there's
    // nothing to flip, and it can still be activated.
    keepText: true,
    sample: 'When this card is activated: If your opponent controls a face-down monster, flip all monsters they control face-up.',
    covers: [/^When this card is activated: If your opponent controls a face-down monster, flip all monsters they control face-up\.?$/i],
    effects: [{ text: 'When this card is activated: Flip all face-down monsters your opponent controls face-up.', note: null, from: ['spelltraps'], whileUp: true,
      steps: [{ do: 'position', pick: { from: ['monsters'], side: 'theirs', filter: { faceDown: true, kind: 'monster' }, n: 1, all: true, upTo: false }, to: 'defense' }] }],
  },
  'Gorz the Emissary of Darkness': {
    // By the kind of damage: battle, a Token with that much ATK and DEF; effect, that much damage back.
    effects: ['battle', 'effect'].map((kind) => ({
      text: kind === 'battle' ? 'When you take battle damage while you control no cards: You can Special Summon this card from your hand, then Special Summon 1 "Emissary of Darkness Token" with ATK and DEF equal to that damage.'
        : 'When you take effect damage from your opponent while you control no cards: You can Special Summon this card from your hand, then inflict the same damage to your opponent.',
      steps: [
        { do: 'move', pick: { ...SELF, from: ['hand'] }, to: 'field', position: null },
        kind === 'battle'
          ? { do: 'token', n: 1, side: 'mine', token: { name: 'Emissary of Darkness Token', race: 'Fairy', attribute: 'LIGHT', level: 7, atk: 0, def: 0 }, position: null, statsOfDamage: true, ifDone: true }
          : { do: 'lp', who: 'opponent', amount: 0, ofDamage: -1, ifDone: true },
      ],
      note: null, from: ['hand'], trigger: 'tookDamage', damage: kind, needsDamage: kind, boardNeeds: [{ side: 'mine', none: true, filter: { kind: 'card' } }],
    })),
  },
  'Tragoedia': {
    keepText: true,
    sample: 'Once per turn: You can send 1 monster from your hand to the GY, then target 1 face-up monster your opponent controls with the same Level the sent monster had in the hand; take control of that face-up monster.',
    covers: [/^Once per turn: You can send 1 monster from your hand to the (?:GY|Graveyard), then target 1 face-up monster your opponent controls with the same Level/i,
      /^Once per turn: You can target 1 monster in your (?:GY|Graveyard); this card's Level becomes the same as that target's, until the end of this turn\.?$/i],
    effects: [
      { text: 'Once per turn: You can send 1 monster from your hand to the GY, then target 1 face-up monster your opponent controls with the same Level; take control of it.',
        steps: [
          { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
          { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { faceUp: true, kind: 'monster' }, n: 1, all: false, upTo: false, target: true, levelOfLast: true }, to: 'field', control: true, position: 'keep' },
        ], note: null, from: ['monsters'], limit: { per: 'turn', index: 1 } },
      { text: "Once per turn: You can target 1 monster in your GY; this card's Level becomes that monster's, until the end of this turn.",
        steps: [{ do: 'choose', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster', levelMin: 1 }, n: 1, all: false, upTo: false, target: true } }, { do: 'level', pick: SELF, levelOfLast: true, until: 'turn' }],
        note: null, from: ['monsters'], limit: { per: 'turn', index: 2 } },
    ],
  },
  "Magician's Circle": {
    // Each player from their own Deck: your opponent chooses on their screen (step theirStep).
    effects: [{ text: 'When a Spellcaster monster declares an attack: Each player Special Summons 1 Spellcaster monster with 2000 or less ATK from their Deck in Attack Position.',
      steps: [deckSpellcaster, { do: 'theirStep', step: deckSpellcaster }], note: null, from: ['spelltraps'], whenText: 'when a Spellcaster monster declares an attack' }],
  },
  'Pride of the Weak': {
    effects: [{ text: "When a Level 2 or lower monster you control destroys an opponent's monster by battle and sends it to the Graveyard, if you have no cards in your hand: Draw 2 cards.",
      steps: [{ do: 'draw', n: 2 }], note: null, from: ['spelltraps'], boardNeeds: [{ hand: 'empty' }], whenText: "when a Level 2 or lower monster you control destroys an opponent's monster by battle and sends it to the graveyard" }],
  },
  'X-Saber Galahad': {
    // Its 300 up and 500 down in battle are stats.js parseBattleEffects.
    keepText: true,
    sample: 'When this card is selected as an attack target, you can Tribute another "Saber" monster to negate the attack.',
    covers: [/^When this card is selected as an attack target, you can Tribute another "Saber" monster to negate the attack\.?$/i],
    text: 'When this card is targeted for an attack: You can Tribute 1 "Saber" monster, except this card; negate the attack.',
  },
  'Speed Warrior': {
    effects: [{ text: 'Once per Battle Phase, if this card was Normal Summoned this turn: You can make its ATK become double its original ATK until the end of the Battle Phase.',
      steps: [{ do: 'stats', self: true, set: { atk: 'doubleOriginal' }, until: 'battlePhase' }], note: null, from: ['monsters'], limit: { per: 'turn', index: 0 }, timing: { turn: null, phases: ['battle'] }, turnNeeds: { selfNormal: true } }],
  },
  'Reinforced Space': { text: 'All Xyz Monsters you control gain 300 ATK for each Xyz Material attached to it, until the End Phase.' },
  'Miniaturize': {
    // Its 1000 ATK is stat-rules.js's (while this card is tied to the monster); it leaves with the monster
    // like an Equip Card (src/rules.js applyEquipRule).
    effects: [{ text: 'Activate this card by targeting 1 face-up monster on the field with more than 1000 original ATK that has a Level; its Level is reduced by 1, also it loses 1000 ATK.',
      steps: [{ do: 'level', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster', faceUp: true, atkMin: 1001, levelMin: 1, notFrame: 'xyz' }, n: 1, all: false, upTo: false, target: true }, by: -1 },
        { do: 'equipSelf', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster', faceUp: true, atkMin: 1001, levelMin: 1, notFrame: 'xyz' }, n: 1, all: false, upTo: false, target: true } }],
      note: null, from: ['spelltraps'], whileUp: true }],
  },
  'Blast Magician': {
    keepText: true,
    sample: 'You can remove any number of Spell Counters from this card, then target 1 face-up monster on the field with ATK less than or equal to the number of counters you removed x 700; destroy that target.',
    covers: [/^You can remove any number of Spell Counters from this card, then target 1 face-up monster on the field with ATK less than or equal to the number of counters you removed x 700/i],
    effects: [{ text: 'You can remove any number of Spell Counters from this card, then target 1 face-up monster on the field with ATK up to 700 for each; destroy it.',
      steps: [{ do: 'uncounter', n: 'any', from: 'self', cost: true }, { do: 'move', pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster', faceUp: true }, n: 1, all: false, upTo: false, target: true, atkPerMoved: 700 }, to: 'graveyard', destroy: true }],
      note: null, from: ['monsters'] }],
  },
  'Magicians Unite': {
    text: 'If you control 2 or more Attack Position Spellcaster monsters: Target 1 face-up Attack Position Spellcaster monster you control; its ATK becomes 3000 until the end of this turn, also other Spellcaster monsters you control cannot attack this turn.',
  },
};
