// Handlers for cards that needed steps of their own (see index.js): Rank-Up-Magic (step.rankUp), a
// declared Type that stays (keepDeclared), attacks sent elsewhere (redirectAttack), monsters that
// come back when the Battle Phase ends (later), and effects from the banished cards (effect.left).
const SELF = { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false };
const BATTLED = { battled: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false };
const myXyz = (filter = {}, more = {}) => ({ from: ['monsters'], side: 'mine', filter: { kind: 'monster', frame: 'xyz', faceUp: true, ...filter }, n: 1, all: false, upTo: false, target: true, ...more });
const NUMBER_C = { named: 'Number C' };
const NUMBER_C_OR_CXYZ = { anyOf: [{ named: 'Number C' }, { named: 'CXyz' }] };
// "Target 1 Xyz Monster you control; Special Summon ... by using it as the Xyz Material."
const rankUp = (target, filter, how) => [
  { do: 'choose', pick: target },
  { do: 'move', pick: { from: ['extraDeck'], side: 'mine', filter: { kind: 'monster', frame: 'xyz', ...filter }, n: 1, all: false, upTo: false }, to: 'field', rankUp: how },
];
const TREATED = /^(?:This Special Summon is treated as an Xyz Summon|This is treated as an Xyz Summon|Xyz Materials attached to (?:it|that target) also become Xyz Materials on the Summoned monster|Transfer its materials to the Summoned monster)\.?\)?$/i;
const spell = (text, steps) => ({ text, steps, note: null, from: ['spelltraps'] });
const declare = (what, text) => ({ text, steps: [{ do: 'declare', what, any: true }, { do: 'keepDeclared', what }], note: null, from: ['spelltraps'], whileUp: true });

export default {
  "Rank-Up-Magic Barian's Force": {
    effects: [spell("Target 1 face-up Xyz Monster you control; Special Summon 1 \"Number C\" or \"CXyz\" monster of its Type, 1 Rank higher, using it as the material, then attach 1 material from an opponent's monster to it.", [
      ...rankUp(myXyz(), NUMBER_C_OR_CXYZ, { by: 1, sameRace: true }),
      { do: 'stealMaterial', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster', faceUp: true, hasMaterial: true }, n: 1, all: false, upTo: false }, ifDone: true },
    ])],
  },
  'Rank-Up-Magic Numeron Force': {
    effects: [spell('Target 1 face-up Xyz Monster you control; Special Summon 1 "Number C" monster of its Type, 1 Rank higher, using it as the material, then negate the effects of all other face-up cards.', [
      ...rankUp(myXyz(), NUMBER_C, { by: 1, sameRace: true }),
      { do: 'negate', pick: { from: ['monsters', 'spelltraps'], side: 'either', filter: { kind: 'card', faceUp: true, other: true }, n: 1, all: true, upTo: false, notLast: true }, ifDone: true },
    ])],
  },
  'Rank-Up-Magic Argent Chaos Force': {
    effects: [
      spell('Target 1 Rank 5 or higher Xyz Monster you control; Special Summon 1 "Number C" or "CXyz" monster 1 Rank higher, using it as the material.', rankUp(myXyz({ rankMin: 5 }), NUMBER_C_OR_CXYZ, { by: 1 })),
      { text: 'When a Rank 5 or higher Xyz Monster is Special Summoned to your side of the field while this card is in your Graveyard: You can add this card to your hand.', steps: [{ do: 'move', pick: SELF, to: 'hand' }], note: null, from: ['graveyard'],
        trigger: 'otherSummoned', watched: { side: 'mine', how: ['special'], filter: { kind: 'monster', rankMin: 5 } }, limit: { hard: true, per: 'duel', index: 1 } },
    ],
  },
  'Rank-Up-Magic Quick Chaos': {
    effects: [spell('Target 1 "Number" Xyz Monster you control, except a "Number C" monster; Special Summon the "Number C" monster with the same number, 1 Rank higher, using it as the material.', rankUp(myXyz({ named: 'Number', exceptNamed: 'Number C' }), NUMBER_C, { by: 1, sameNumber: true }))],
  },
  "Rank-Up-Magic Limited Barian's Force": {
    effects: [spell('Target 1 Rank 4 Xyz Monster you control; Special Summon 1 "Number C" monster 1 Rank higher, using it as the material.', rankUp(myXyz({ rank: 4 }), NUMBER_C, { by: 1 }))],
  },
  'Rank-Up-Magic Astral Force': {
    // Its Draw Phase effect (this card instead of the normal draw) stays with the player.
    keepText: true,
    sample: 'Target the 1 Xyz Monster you control with the highest Rank (your choice, if tied); Special Summon from your Extra Deck, 1 monster with the same Type and Attribute as that monster you control but 2 Ranks higher, by using it as material.',
    covers: [/^Target the 1 Xyz Monster you control with the highest Rank/i, TREATED],
    effects: [spell('Target the Xyz Monster you control with the highest Rank; Special Summon 1 monster of the same Type and Attribute, 2 Ranks higher, using it as the material.', rankUp(myXyz({}, { highestRank: true }), {}, { by: 2, sameRace: true, sameAttribute: true }))],
  },
  'Galaxy-Eyes Photon Dragon': {
    // "During the Battle Step, if this card battles an opponent's monster": when either attacks the
    // other. Both come back when the Battle Phase ends; the ATK is worked out as they leave.
    keepText: true,
    sample: "During the Battle Step, if this card battles an opponent's monster (Quick Effect): You can target that opponent's monster; banish both this card from the field and that target.",
    covers: [/^During the Battle Step, if this card battles an opponent's monster\s*(?:\(Quick Effect\))?\s*: You can target that opponent's monster; banish both/i, /^Return those banished monsters to the field at the end of the Battle Phase/i],
    effects: ['attacks', 'attackTargeted'].map((trigger) => ({
      text: "You can target the opponent's monster this card battles; banish both, and return them at the end of the Battle Phase. This card gains 500 ATK for each Xyz Material that monster had.",
      steps: [
        { do: 'move', pick: { ...BATTLED, target: true }, to: 'banished' },
        { do: 'later', at: 'battleEnd', thisTurn: true, kind: 'toField', withSelf: true, gainPerMaterial: 500 },
        { do: 'move', pick: SELF, to: 'banished' },
      ],
      note: null, from: ['monsters'], trigger, ...(trigger === 'attacks' ? { onMonster: true } : {}),
    })),
  },
  'Sinister Serpent': {
    effects: [{
      text: 'During your Standby Phase, if this card is in your GY: You can add it to your hand, also banish 1 "Sinister Serpent" from your GY during your opponent\'s next End Phase.',
      steps: [{ do: 'move', pick: SELF, to: 'hand' }, { do: 'later', at: 'end', whose: 'theirs', nth: 1, kind: 'banishFromGY', self: true }],
      note: null, from: ['graveyard'], trigger: 'phase', phase: 'standby', turn: 'mine', limit: { hard: true, per: 'turn', index: 0 },
    }],
  },
  'Number 62: Galaxy-Eyes Prime Photon Dragon': {
    keepText: true,
    sample: 'If this card in its owner\'s control is destroyed by an opponent\'s card effect while it has "Galaxy-Eyes Photon Dragon" as Xyz Material: You can Special Summon this card during your 2nd Standby Phase after activation and double its ATK.',
    covers: [/^If this card in its owner's control is destroyed by an opponent's card effect while it has "Galaxy-Eyes Photon Dragon" as Xyz Material/i, /^Any battle damage this card inflicts to your opponent is halved unless/i],
    effects: [{
      text: 'If this card is destroyed by an opponent\'s card effect while it has "Galaxy-Eyes Photon Dragon" as Xyz Material: You can Special Summon it during your 2nd Standby Phase, with double its ATK.',
      steps: [{ do: 'later', at: 'standby', whose: 'mine', nth: 2, kind: 'revive', doubleAtk: true, self: true }],
      note: null, from: ['graveyard'], trigger: 'graveyard', fromField: true, cause: 'effect', left: { to: 'graveyard', from: ['field'], ownField: true, battle: false, destroyed: true, byOpponent: true, material: 'Galaxy-Eyes Photon Dragon' },
    }],
  },
  'Fox Fire': {
    // The reader drops "and was face-up at the start of the Damage Step". It can't be Tributed for a
    // Tribute Summon: tributeBlock (restrictions.js).
    effects: [{ text: 'During the End Phase, if this face-up card was destroyed by battle this turn: Special Summon it from the Graveyard.', steps: [{ do: 'move', pick: SELF, to: 'field', position: null }], note: null, from: ['graveyard'], trigger: 'phase', phase: 'end', left: { to: 'graveyard', from: ['field'], battle: true, faceUp: true } }],
  },
  'D.D. Survivor': {
    effects: [{ text: 'During the End Phase, if this face-up card was banished from your side of the field this turn: Special Summon it.', steps: [{ do: 'move', pick: SELF, to: 'field', position: null }], note: null, from: ['banished'], trigger: 'phase', phase: 'end', left: { to: 'banished', from: ['field'], faceUp: true, ownField: true }, limit: { per: 'turn', index: 0 } }],
  },
  'D.D. Scout Plane': {
    effects: [{ text: 'During the End Phase, if this card was banished this turn: Special Summon it in face-up Attack Position.', steps: [{ do: 'move', pick: SELF, to: 'field', position: 'attack' }], note: null, from: ['banished'], trigger: 'phase', phase: 'end', left: { to: 'banished' }, limit: { per: 'turn', index: 0 } }],
  },
  'Hysteric Sign': {
    keepText: true,
    sample: 'During the End Phase, if this card is in the GY because it was sent there from the hand or field this turn: Add up to 3 "Harpie" cards with different names from each other from your Deck to your hand.',
    covers: [/^During the End Phase, if this card is in the GY because it was sent there from the hand or field this turn/i],
    effects: [{ text: 'During the End Phase, if this card was sent to the GY from your hand or field this turn: Add up to 3 "Harpie" cards with different names from your Deck to your hand.',
      steps: [{ do: 'move', pick: { from: ['deck'], side: 'mine', filter: { named: 'Harpie', kind: 'card' }, n: 3, all: false, upTo: true, differentNames: true }, to: 'hand' }],
      note: null, from: ['graveyard'], trigger: 'phase', phase: 'end', left: { to: 'graveyard', from: ['hand', 'field'] }, limit: { hard: true, per: 'turn', shared: 'effect', index: 1 } }],
  },
  'Odin, Father of the Aesir': {
    keepText: true,
    sample: 'Once per turn: You can make this card be unaffected by Spell/Trap effects until the end of this turn.',
    covers: [/^Once per turn: You can make this card be unaffected by Spell\/Trap effects until the end of this turn\.?$/i],
    effects: [{ text: 'Once per turn: You can make this card unaffected by Spell/Trap effects until the end of this turn.', steps: [{ do: 'unaffected', pick: SELF, kinds: ['spell', 'trap'] }], note: null, from: ['monsters'], limit: { per: 'turn', index: 2 } }],
  },
  'Jester Confit': {
    keepText: true,
    sample: "If Summoned this way, during your opponent's next End Phase: Target 1 face-up monster your opponent controls; return both that target and this face-up card to the hand.",
    covers: [/^If Summoned this way, during your opponent's next End Phase/i],
    effects: [{ text: "During your opponent's next End Phase: Target 1 face-up monster your opponent controls; return both that target and this card to the hand.",
      steps: [{ do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster', faceUp: true }, n: 1, all: false, upTo: false, target: true }, to: 'hand' }, { do: 'move', pick: SELF, to: 'hand' }],
      note: null, from: ['monsters'], trigger: 'phase', phase: 'end', turn: 'opponent', lastTurnSummoned: true, selfSpecial: true }],
  },
  'Dark Fusion': {
    effects: [spell('Fusion Summon 1 Fiend Fusion Monster from your Extra Deck, using monsters from your hand or field. Your opponent cannot target it with card effects this turn.',
      [{ do: 'fusion', filter: { race: 'Fiend', frame: 'fusion', kind: 'monster' }, materials: { from: ['hand', 'monsters'], side: 'mine' }, untargetable: true }])],
  },
  'Madolche Anjelly': {
    text: "If this card in your possession is destroyed by your opponent's card (by battle or card effect) and sent to your Graveyard: Shuffle this card into the Deck.",
    effects: [{ text: 'You can Tribute this card; Special Summon 1 "Madolche" monster from your Deck. It cannot be destroyed by battle, and is shuffled into the Deck during the End Phase of your next turn.',
      steps: [{ do: 'move', pick: SELF, to: 'graveyard', cost: true, tribute: true }, { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { named: 'Madolche', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'field', position: null, battleProof: true, endPhase: 'deck', endPhaseTurn: 'yourNext' }],
      note: null, from: ['monsters'], limit: { hard: true, per: 'turn', index: 1 } }],
  },
  'DNA Surgery': { effects: [declare('race', 'Declare 1 Monster Type: all face-up monsters on the field become that Type.')] },
  'DNA Transplant': { effects: [declare('attribute', 'Declare 1 Attribute: all face-up monsters become that Attribute.')] },
  'The Regulation of Tribe': { effects: [declare('race', 'Declare 1 Type of monster: monsters of that Type cannot attack.')] },
  'Cyber Dragon Zwei': {
    keepText: true,
    sample: 'Once per turn: You can reveal 1 Spell in your hand; this card\'s name becomes "Cyber Dragon" until the End Phase.',
    covers: [/^Once per turn: You can reveal 1 Spell in your hand; this card's name becomes "Cyber Dragon" until the End Phase\.?$/i, /^This card's name becomes "Cyber Dragon" while in the (?:GY|Graveyard)\.?$/i],
    effects: [{ text: 'Once per turn: You can reveal 1 Spell in your hand; this card\'s name becomes "Cyber Dragon" until the End Phase.',
      steps: [{ do: 'choose', pick: { from: ['hand'], side: 'mine', filter: { kind: 'spell' }, n: 1, all: false, upTo: false }, cost: true, reveal: true }, { do: 'nameAs', name: 'Cyber Dragon' }],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 1 } }],
  },
  'Jam Defender': {
    effects: [{ text: 'When an opponent\'s monster declares an attack on a monster you control: You can target 1 "Revival Jam" you control; the attack goes to that target.',
      steps: [{ do: 'redirectAttack', pick: { from: ['monsters'], side: 'mine', filter: { named: 'Revival Jam', exactName: true, kind: 'monster' }, n: 1, all: false, upTo: false, target: true } }],
      note: null, from: ['spelltraps'], trigger: 'attackDeclared', onYourMonster: true }],
  },
  'Shift': {
    // Against an attack; against a Spell or Trap that targets, activation-responses.js.
    effects: [{ text: 'When your opponent targets 1 monster you control for an attack: Target another monster you control; the attack goes to it.',
      steps: [{ do: 'redirectAttack', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false, target: true } }],
      note: null, from: ['spelltraps'], trigger: 'attackDeclared', onYourMonster: true }],
  },
  'Astral Barrier': {
    effects: [{ text: "If your opponent's monster attacks a monster you control: You can make the attack a direct attack.", steps: [{ do: 'redirectAttack', direct: true }], note: null, from: ['spelltraps'], trigger: 'attackDeclared', onYourMonster: true }],
  },
  'Dreamsprite': {
    effects: [{ text: "When attacked by your opponent's monster: The attack goes to another monster you control.",
      steps: [{ do: 'redirectAttack', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 1, all: false, upTo: false, notSelf: true } }], note: null, from: ['monsters'], trigger: 'attackTargeted' }],
  },
  'Crystal Beast Amber Mammoth': {
    // Going to the Spell & Trap Zone instead of the graveyard stays with the player.
    keepText: true,
    sample: 'When another face-up "Crystal Beast" monster you control is targeted for an attack: You can make this card the attack target instead.',
    covers: [/^When another face-up "Crystal Beast" monster you control is targeted for an attack/i],
    effects: [{ text: 'When another face-up "Crystal Beast" monster you control is targeted for an attack: You can make this card the attack target.', steps: [{ do: 'redirectAttack', self: true }], note: null, from: ['monsters'], trigger: 'attackDeclared', otherTargeted: { named: 'Crystal Beast', kind: 'monster' } }],
  },
};
