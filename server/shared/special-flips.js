// FLIP effects that work in a way of their own, often on both players' Decks, which only the
// server can reach. parseActions reads each as one step, { do: 'special', name }; the duel screen
// and the bot carry it out by asking the server (POST /duel/deck, op 'special'), and
// server/src/special-effects.js does it.
export const SPECIAL_FLIPS = {
  'Morphing Jar': 'Both players discard their hands, then each draws 5 cards',
  'Cyber Jar': 'Destroy all monsters on the field, then each player reveals the top 5 cards of their Deck: their Level 4 or lower monsters are Special Summoned, the rest added to the hand',
  'Morphing Jar #2': 'Shuffle all monsters on the field into the Deck, then each player excavates until as many monsters as they shuffled in: Level 4 or lower ones are Special Summoned face-down, the rest sent to the graveyard',
  'Magical Merchant': 'Excavate cards from the top of your Deck until a Spell/Trap: add it to your hand and send the rest to the graveyard',
  'Dekoichi the Battlechanted Locomotive': 'Draw 1 card, plus 1 for each face-up "Bokoichi the Freightening Car" you control',
  'A Cat of Ill Omen': 'Put 1 Trap from your Deck on top of it (into your hand instead, with "Necrovalley" on the field)',
  'Big Eye': 'Look at the top 5 cards of your Deck and put them back in any order',
  'Dice Jar': 'Both players roll a die: the lower roll takes 500 damage for each pip of the higher one (6000 against a 6)',
};

export const isSpecialFlip = (card) => !!(card && Object.prototype.hasOwnProperty.call(SPECIAL_FLIPS, card.name));

export function specialFlipEffect(card) {
  return { text: `FLIP: ${SPECIAL_FLIPS[card.name]}.`, steps: [{ do: 'special', name: card.name }], note: null, from: ['monsters'], trigger: 'flip' };
}
