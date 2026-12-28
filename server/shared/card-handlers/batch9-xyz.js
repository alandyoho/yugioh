// Handlers for Xyz detach effects and "if this card has X as Xyz Material" effects, batch 9: see
// index.js. Keyed by the card's exact name. Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
const self = { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false };

export default {
  'Number 22: Zombiestein': {
    // "Must be Xyz Summoned and cannot be Special Summoned by other ways" is the Summon rules'
    // (restrictions.js). "that face-up card has its effects negated": a monster or a Spell/Trap,
    // targeted (the reader's target negate reads monsters only, so the steps are written out).
    effects: [{
      text: "Once per turn, during either player's turn: You can detach 1 Xyz Material from this card and send 1 card from your hand to the GY, then target 1 face-up card your opponent controls; change this card to Defense Position, and if you do, negate that target's effects until the end of this turn.",
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'move', pick: { from: ['hand'], side: 'mine', filter: { kind: 'card' }, n: 1, all: false, upTo: false }, to: 'graveyard', cost: true },
        { do: 'position', pick: self, to: 'defense' },
        { do: 'negate', pick: { from: ['monsters', 'spelltraps'], side: 'theirs', filter: { faceUp: true, kind: 'card' }, n: 1, all: false, upTo: false, target: true }, untilEndOfTurn: true, ifDone: true },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
    }],
  },
  'Number 15: Gimmick Puppet Giant Grinder': {
    // "destroy it, then if it was an Xyz Monster, inflict damage ... equal to its original ATK": the
    // damage only if the destroyed card is an Xyz Monster (step.ifLastIs). Main Phase 1 only.
    effects: [{
      text: 'Up to twice per turn, during your Main Phase 1: You can detach 1 Xyz Material from this card, then target 1 Special Summoned monster your opponent controls; destroy that target, then if it was an Xyz Monster, inflict damage to your opponent equal to its original ATK.',
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { specialSummoned: true, kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'graveyard', destroy: true },
        { do: 'lp', who: 'opponent', amount: 0, equalTo: 'atk', original: true, sign: -1, needsPick: true, ifDone: true, ifLastIs: { frame: 'xyz', kind: 'monster' } },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', times: 2, index: 0 }, timing: { turn: 'mine', phases: ['main1'] },
    }],
  },
  "Number C105: Battlin' Boxer Comet Cestus": {
    // The gained effect, without its bullet (the reader reads the bullet's trigger only without it).
    text: "When this card destroys an opponent's monster by battle and sends it to the Graveyard: Inflict damage to your opponent equal to half the destroyed monster's original ATK. If this card has \"Number 105: Battlin' Boxer Star Cestus\" as an Xyz Material, it gains this effect. Once per turn: You can detach 1 Xyz Material from this card, then target 1 monster your opponent controls; destroy it, and if you do, inflict damage to your opponent equal to the destroyed monster's ATK on the field.",
  },
  'Inzektor Exa-Beetle': {
    // "This card gains ATK and DEF equal to half the original ATK and DEF of the monster equipped by
    // this effect" is stats.js's. "target 1 face-up card on each side of the field; send those
    // targets to the Graveyard": one of yours and one of your opponent's.
    text: "When this card is Xyz Summoned: You can target 1 monster in either player's Graveyard; equip that target to this card. Once per turn: You can detach 1 Xyz Material from this card, then target 1 face-up card you control and 1 face-up card your opponent controls; send the first target to the Graveyard, also send the second target to the Graveyard.",
  },
  'Evilswarm Bahamut': {
    // "detach 1 Xyz Material from this card to target": the detach is the cost, then the target.
    text: 'Once per turn: You can detach 1 Xyz Material from this card, then target 1 face-up monster your opponent controls; discard 1 "lswarm" monster, and if you do, take control of that target.',
  },
  'Xyz Gift': {
    text: 'If you control 2 or more face-up Xyz Monsters: Detach 2 Xyz Materials from a monster you control, then draw 2 cards.',
  },
  'Bujintei Susanowo': {
    // "This card can attack all monsters your opponent controls once each" and "You can only control
    // 1 "Bujintei Susanowo"" are restrictions.js's. "take 1 "Bujin" monster from your Deck, and
    // either add it to your hand or send it to the Graveyard": one effect, once per turn, either way.
    text: 'Once per turn, you can activate 1 of these effects.\n● You can detach 1 Xyz Material from this card; add 1 "Bujin" monster from your Deck to your hand.\n● You can detach 1 Xyz Material from this card; send 1 "Bujin" monster from your Deck to the Graveyard.',
  },
  'Tiras, Keeper of Genesis': {
    // "This card cannot be destroyed by card effects" is restrictions.js's.
    text: "This card's effects can only be applied/resolved while it has Xyz Material. At the end of the Battle Phase, if this card attacked or was attacked: Target 1 card your opponent controls; destroy that target. During each of your End Phases: Detach 1 Xyz Material from this card.",
  },
  'Heroic Champion - Gandiva': {
    // "when a Level 4 or lower monster(s) is Special Summoned to your opponent's side of the field":
    // the reader's Summon trigger has no wording with a Level, so it is written out (watched).
    covers: [/^Once per turn, when a Level 4 or lower monster(?:\(s\))? is Special Summoned to your opponent's side of the field(?: \(except during the Damage Step\))?\s*: You can detach 1 Xyz Material from this card; destroy that Special Summoned monster(?:\(s\))?\s*\.?$/i],
    effects: [{
      text: "Once per turn, when a Level 4 or lower monster is Special Summoned to your opponent's field: You can detach 1 Xyz Material from this card; destroy that monster.",
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'move', pick: { battled: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }, to: 'graveyard', destroy: true },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 }, trigger: 'otherSummoned', watched: { filter: { levelMax: 4, kind: 'monster' }, side: 'theirs', how: ['special'] },
    }],
  },
  'Wind-Up Carrier Zenmaity': {
    sample: 'When a face-up "Wind-Up" monster on the field is destroyed and sent to your Graveyard (except during the Damage Step): You can detach 1 Xyz Material from this card to target that monster; return that target to the hand.',
    // "When a face-up "Wind-Up" monster on the field is destroyed and sent to your Graveyard": one of
    // yours (watched.side); "detach ... to target that monster; return that target to the hand": the
    // destroyed monster, from the GY to the hand. Its first effect reads from the card.
    keepText: true,
    covers: [/^When a face-up "Wind-Up" monster on the field is destroyed and sent to your Graveyard(?: \(except during the Damage Step\))?\s*: You can detach 1 Xyz Material from this card to target that monster; return that target to the hand\.?$/i],
    effects: [{
      text: 'When a face-up "Wind-Up" monster is destroyed and sent to your GY: You can detach 1 Xyz Material from this card, then target that monster; add it to your hand.',
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'move', pick: { battled: true, from: ['monsters'], side: 'mine', filter: {}, n: 1, all: false, upTo: false, target: true }, to: 'hand' },
      ],
      note: null, from: ['monsters'], trigger: 'otherDestroyed', watched: { filter: { faceUp: true, named: 'Wind-Up', kind: 'monster' }, side: 'mine' },
    }],
  },
};
