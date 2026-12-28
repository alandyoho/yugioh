// Handlers for Quick Effects and response windows, batch 9 (see index.js). Written by a helper
// agent: only cards whose every unread sentence the reader can say the same way. Left out: the
// negating cards (negation-reader.js reads those from the card's own text), redirected attacks
// and targets, "Set as a Spell" (Artifacts), effect-damage locks and the like.
const SELF = { self: true, from: ['self'], side: 'mine', filter: {}, n: 1, all: false, upTo: false };

export default {
  'Winged Rhynos': {
    // "During either player's turn, when a Trap Card is activated (except during the Damage Step):
    // You can return this face-up card from the field to the hand": the player says when (whenText);
    // the bracket is dropped by the reader either way.
    text: 'When a Trap Card is activated: You can return this card to your hand.',
  },
  'Psychic Shockwave': {
    // "Discard 1 Spell/Trap Card to Special Summon ...": the discard is the cost.
    text: 'When your opponent activates a Trap Card: Discard 1 Spell/Trap; Special Summon 1 Level 6 DARK Machine monster from your Deck.',
  },
  'Cell Explosion Virus': {
    // "Activate only when an opponent's monster with an A-Counter declares an attack.": the player
    // says when (whenText).
    text: "When an opponent's monster with an A-Counter declares an attack: Destroy all Attack Position monsters your opponent controls.",
  },
  'Blast Held by a Tribute': {
    // "Destroy as many face-up Attack Position monsters they control as possible": all of them. The
    // Tribute Summoned attacker is the player's call (whenText).
    text: "When an opponent's monster that was Tribute Summoned declares an attack: Destroy all face-up Attack Position monsters your opponent controls, and if you do, inflict 1000 damage to your opponent.",
  },
  'Synchro Deflector': {
    // "Activate only when a face-up Synchro Monster you control is selected as an attack target.":
    // the player says when (whenText).
    text: 'When a face-up Synchro Monster you control is selected as an attack target: Negate the attack, then destroy 1 monster your opponent controls.',
  },
  'Ghostrick Jackfrost': {
    // "Cannot be Normal Summoned, unless you control a "Ghostrick" monster": restrictions.js.
    // "You can change that opponent's monster to face-down Defense Position": the attacker, not
    // targeted; then this card from the hand, set.
    text: 'Once per turn: You can change this card to face-down Defense Position.',
    effects: [{
      text: "When an opponent's monster declares a direct attack: You can change that monster to face-down Defense Position, and if you do, Special Summon this card from your hand in face-down Defense Position.",
      steps: [
        { do: 'position', pick: { attacker: true, from: ['monsters'], side: 'theirs', filter: {}, n: 1, all: false, upTo: false }, to: 'set' },
        { do: 'move', pick: SELF, to: 'field', position: 'set', ifDone: true },
      ],
      note: null, from: ['hand'], trigger: 'attackDeclared', direct: true,
    }],
  },
  'Evilswarm Thanatos': {
    // "this face-up card is unaffected by other monster effects this turn": card.unaffectedTurn
    // (its own effects aside: except).
    effects: [{
      text: 'Once per turn (Quick Effect): You can detach 1 material from this card; this card is unaffected by other monster effects this turn.',
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'unaffected', pick: SELF, kinds: ['monster'] },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
    }],
  },
  'Constellar Omega': {
    // '"Constellar" monsters you currently control are unaffected by Spell/Trap effects this turn':
    // the ones on the field when it resolves (card.unaffectedTurn on each).
    effects: [{
      text: 'Once per turn (Quick Effect): You can detach 1 material from this card; "Constellar" monsters you currently control are unaffected by Spell/Trap effects this turn.',
      steps: [
        { do: 'detach', n: 1, cost: true },
        { do: 'unaffected', pick: { from: ['monsters'], side: 'mine', filter: { named: 'Constellar', faceUp: true, kind: 'monster' }, n: 1, all: true, upTo: false }, kinds: ['spell', 'trap'] },
      ],
      note: null, from: ['monsters'], limit: { per: 'turn', index: 0 },
    }],
  },
};
