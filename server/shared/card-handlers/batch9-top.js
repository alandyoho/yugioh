// Handlers for some of the most-viewed cards left over, batch 9 (see index.js).
// Written by a helper agent, to be reviewed. Sentences other code reads from the card's own text
// (restrictions.js, stats.js, turn-locks.js, substitutes.js, server/src/rules.js) and Summon
// conditions are left out of the handler text.
const RAINBOW_SAMPLE = '(This card is always treated as an "Ultimate Crystal" card.) Cannot be Normal Summoned/Set. Must be Special Summoned (from your hand) by having 7 "Crystal Beast" cards with different names on your field and/or GY. This card cannot activate the following effects the turn it is Special Summoned. (Quick Effect): You can send all face-up "Crystal Beast" monsters you control to the GY; this card gains 1000 ATK for each monster sent to the GY. You can banish all "Crystal Beast" monsters from your GY; shuffle all cards on the field into the Deck.';

export default {
  'Rainbow Dragon': {
    sample: RAINBOW_SAMPLE,
    // Its Summon condition (Special Summon from the hand) reads from the card. "This card cannot
    // activate the following effects the turn it is Special Summoned": both effects
    // (ownNeeds.notSpecialTurn). The first is the reader's "for each card sent" (the cost's count);
    // the second banishes all "Crystal Beast" monsters from your GY as the cost, then shuffles every
    // card on the field into the Deck, this card included (the reader has no wording for "shuffle
    // all cards on the field into the Deck").
    keepText: true,
    covers: [/^(?:\(Quick Effect\))?\s*:?\s*You can send all face-up "Crystal Beast" monsters you control to the GY; this card gains 1000 ATK for each monster sent to the GY\.?$/i,
      /^You can banish all "Crystal Beast" monsters from your GY; shuffle all cards on the field into the Deck\.?$/i],
    text: 'This card cannot activate the following effects the turn it is Special Summoned. (Quick Effect): You can send all face-up "Crystal Beast" monsters you control to the GY; this card gains 1000 ATK for each card sent.',
    effects: [{
      text: 'You can banish all "Crystal Beast" monsters from your GY; shuffle all cards on the field into the Deck.',
      steps: [
        { do: 'move', pick: { from: ['graveyard'], side: 'mine', filter: { named: 'Crystal Beast', kind: 'monster' }, n: 1, all: true, upTo: false }, to: 'banished', cost: true },
        { do: 'move', pick: { from: ['monsters', 'spelltraps'], side: 'either', filter: { kind: 'card' }, n: 1, all: true, upTo: false }, to: 'deck' },
      ],
      note: null, from: ['monsters'], ownNeeds: { notSpecialTurn: true },
    }],
  },
  'Photon Sanctuary': {
    sample: 'Special Summon 2 "Photon Tokens" (Thunder-Type/LIGHT/Level 4/ATK 2000/DEF 0) in Defense Position. These Tokens cannot attack or be used as Synchro Material Monsters. You cannot Summon other monsters the turn you activate this card, except for LIGHT monsters.',
    // "You cannot Summon other monsters the turn you activate this card, except for LIGHT monsters"
    // is turn-locks.js's ('noSummon', when 'activate', except LIGHT), read from the card's text. The
    // Tokens and their rules read from the card.
    keepText: true,
    covers: [/^You cannot Summon other monsters the turn you activate this card, except for LIGHT monsters\.?$/i],
  },
};
