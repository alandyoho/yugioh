// Handlers for Main Deck monsters, batch 7 (part A) (see index.js). Written by a helper agent, to be reviewed.
// Sentences other code reads from the card's own text (restrictions.js, stats.js, turn-locks.js,
// substitutes.js, server/src/rules.js) and Summon conditions are left out of the handler text.
export default {
  'Evil Thorn': {
    // "but their effects cannot be activated": Evil Thorn's only effect is this activated one, so
    // Summoning them with their effects negated keeps them from using it.
    text: 'You can Tribute this card; inflict 300 damage to your opponent, and if you do, you can Special Summon up to 2 "Evil Thorn" from your Deck in Attack Position, but negate their effects.',
  },
  'Reign-Beaux, Overlord of Dark World': {
    // "Destroy all monsters your opponent controls OR all Spell/Trap Cards they control": one of the
    // two, the player's choice, after it is Special Summoned by its own effect.
    text: "If this card is discarded from your hand to your Graveyard by an opponent's card effect: Special Summon this card from the Graveyard. When this card is Special Summoned this way: Activate 1 of these effects.\n● Destroy all monsters your opponent controls.\n● Destroy all Spell/Trap Cards your opponent controls.",
  },
  'Reptilianne Viper': {
    // The current wording ("select" is the older word for target).
    text: 'When this card is Normal Summoned: You can target 1 face-up monster with 0 ATK your opponent controls; take control of that target.',
  },
  'Dark Bug': {
    // The current wording of "select and Special Summon ... The effect(s) of that monster is negated".
    text: 'When this card is Normal Summoned: Target 1 Level 3 Tuner monster in your GY; Special Summon that target, but its effects are negated.',
  },
  'Scrap Breaker': {
    // The current wording of "select 1 face-up "Scrap" monster you control, and destroy it".
    text: 'If your opponent controls a monster, you can Special Summon this card (from your hand). When this card is Special Summoned this way: Target 1 face-up "Scrap" monster you control; destroy that target.',
  },
  'Scrap Kong': {
    // "When this card is Normal Summoned, destroy it." (mandatory). Its other effect reads from the card.
    keepText: true,
    covers: [/^When this card is Normal Summoned[,:] destroy it\.?$/i],
    sample: 'When this card is Normal Summoned, destroy it. If this card is destroyed by the effect of a "Scrap" card and sent to the Graveyard, you can select 1 "Scrap" monster in your Graveyard, except "Scrap Kong", and add it to your hand.',
    text: 'When this card is Normal Summoned: Destroy this card.',
  },
  'Ally of Justice Enemy Catcher': {
    // The current wording (it targets the face-down monster).
    text: 'When this card is Normal Summoned: You can target 1 face-down Defense Position monster your opponent controls; take control of that target until the End Phase.',
  },
  'Mecha Bunny': {
    // "When this card is flipped face-up, select 1 card on the field and inflict 500 damage to its
    // controller" (now "FLIP: Target 1 card on the field; inflict 500 damage to its controller"):
    // the target is chosen, then its controller takes the damage (Stamping Destruction's
    // controllerOfLast). Its other effect reads from the card.
    keepText: true,
    covers: [/^When this card is flipped face-up[,:] select 1 card on the field and inflict 500 damage to its controller\.?$/i],
    sample: 'When this card is flipped face-up, select 1 card on the field and inflict 500 damage to its controller. When this card is destroyed by battle and sent to the Graveyard, you can Special Summon 1 "Mecha Bunny" from your Deck in face-down Defense Position.',
    effects: [{
      text: 'FLIP: Target 1 card on the field; inflict 500 damage to its controller.',
      steps: [
        { do: 'choose', pick: { from: ['monsters', 'spelltraps'], side: 'either', filter: { kind: 'card' }, n: 1, all: false, upTo: false, target: true } },
        { do: 'lp', who: 'controllerOfLast', amount: -500 },
      ],
      note: null,
      from: ['monsters'],
      trigger: 'flip',
    }],
  },
  'The Fabled Peggulsus': {
    // The reveal is the cost (Core Compression's reveal step), then the send. Its discard effect
    // reads from the card.
    keepText: true,
    covers: [/^When this card is flipped face-up: You can reveal 1 "Fabled" monster in your hand; send 1 "Fabled" monster from your Deck to the (?:GY|Graveyard)\.?$/i],
    sample: 'When this card is discarded to the GY: You can Special Summon it in face-down Defense Position. When this card is flipped face-up: You can reveal 1 "Fabled" monster in your hand; send 1 "Fabled" monster from your Deck to the GY.',
    effects: [{
      text: 'FLIP: You can reveal 1 "Fabled" monster in your hand; send 1 "Fabled" monster from your Deck to the GY.',
      steps: [
        { do: 'choose', pick: { from: ['hand'], side: 'mine', filter: { named: 'Fabled', kind: 'monster' }, n: 1, all: false, upTo: false }, cost: true, reveal: true },
        { do: 'move', pick: { from: ['deck'], side: 'mine', filter: { named: 'Fabled', kind: 'monster' }, n: 1, all: false, upTo: false }, to: 'graveyard' },
      ],
      note: null,
      from: ['monsters'],
      trigger: 'flip',
    }],
  },
};
