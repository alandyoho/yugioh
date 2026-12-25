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

// Other cards that work in a way of their own on the Decks (server/src/special-effects.js), used
// from the Spell & Trap Zone ('st': a Spell, activated) or the Monster Zone ('m1'). The duel
// screen asks what the card needs first (a choice, the opponent's declared Level) and sends it in
// the request.
export const SPECIAL_CARDS = {
  'Pot of Duality': { zone: 'st', text: 'Excavate the top 3 cards of your Deck, add 1 of them to your hand, and shuffle the rest back' },
  'Card Destruction': { zone: 'st', text: 'Both players discard their hands, then each draws the same number of cards' },
  'Allure of Darkness': { zone: 'st', text: 'Draw 2 cards, then banish 1 DARK monster from your hand, or send your whole hand to the graveyard if you have none' },
  'Monster Gate': { zone: 'st', text: 'Tribute 1 monster; excavate until a monster that can be Normal Summoned: Special Summon it, and send the rest to the graveyard' },
  'Reasoning': { zone: 'st', text: 'Your opponent declares a Level; excavate until a monster that can be Normal Summoned: the same Level sends them all to the graveyard, otherwise Special Summon it and send the rest' },
  'Elemental HERO Prisma': { zone: 'm1', oncePerTurn: true, text: 'Reveal 1 Fusion Monster from your Extra Deck and send 1 of its listed Fusion Materials from your Deck to the graveyard: this card takes its name until the End Phase' },
};
export const isSpecialCard = (card) => !!(card && Object.prototype.hasOwnProperty.call(SPECIAL_CARDS, card.name));
export function specialCardEffect(card) {
  const s = SPECIAL_CARDS[card.name];
  return { text: `${s.text}.`, steps: [{ do: 'special', name: card.name }], note: null, from: [s.zone === 'st' ? 'spelltraps' : 'monsters'], ...(s.oncePerTurn ? { limit: { per: 'turn', index: 0 } } : {}) };
}
// A monster that can be Normal Summoned/Set (what Monster Gate and Reasoning excavate for).
export const normalSummonable = (c) => /Monster/.test((c && c.type) || '') && !/Fusion|Synchro|Xyz|Link|Ritual|Token/.test(c.type || '')
  && !/Cannot be Normal Summoned/i.test(c.desc || '');
// The Fusion Materials named on a Fusion Monster ('"A" + "B"', the first line).
export const namedMaterials = (fusion) => [...String((fusion && fusion.desc) || '').split(/\r?\n/)[0].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
