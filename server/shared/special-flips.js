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
  'Crystal Seer': 'Excavate the top 2 cards of your Deck, add 1 of them to your hand, and place the other on the bottom of your Deck',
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
  'Exchange of the Spirit': { zone: 'st', text: 'Pay 1000 LP; each player swaps the cards in their graveyard with the cards in their Deck, then shuffles their Deck',
    more: { limit: { hard: true, per: 'duel', index: 0 }, boardNeeds: [{ pile: 'graveyard', side: 'mine', min: 15, filter: { kind: 'card' } }, { pile: 'graveyard', side: 'theirs', min: 15, filter: { kind: 'card' } }, { lpMin: 1000 }] } },
  'Card Destruction': { zone: 'st', text: 'Both players discard their hands, then each draws the same number of cards' },
  'Allure of Darkness': { zone: 'st', text: 'Draw 2 cards, then banish 1 DARK monster from your hand, or send your whole hand to the graveyard if you have none' },
  'Common Charity': { zone: 'st', text: 'Draw 2 cards, then banish 1 Normal Monster from your hand, or send your whole hand to the graveyard if you have none' },
  'Monster Gate': { zone: 'st', text: 'Tribute 1 monster; excavate until a monster that can be Normal Summoned: Special Summon it, and send the rest to the graveyard' },
  'Reasoning': { zone: 'st', text: 'Your opponent declares a Level; excavate until a monster that can be Normal Summoned: the same Level sends them all to the graveyard, otherwise Special Summon it and send the rest' },
  // Each player, and your opponent's hand and Deck (the server sees them; the phones don't).
  'Dark World Dealings': { zone: 'st', text: 'Each player draws 1 card, then each player discards 1 card' },
  'Hand Destruction': { zone: 'st', text: 'Each player sends 2 cards from their hand to the graveyard, then draws 2 cards' },
  'One Day of Peace': { zone: 'st', text: "Each player draws 1 card, and neither player takes damage until the end of the opponent's next turn" },
  'Nobleman of Crossout': { zone: 'st', text: 'Destroy and banish 1 face-down monster; if it was a Flip monster, each player banishes all cards with its name from their Deck' },
  'Nobleman of Extermination': { zone: 'st', text: 'Destroy and banish 1 face-down Spell/Trap; if it was a Trap, each player banishes all cards with its name from their Deck' },
  'Artifact Durendal': { zone: 'm1', oncePerTurn: true, text: 'Detach 1 material; each player with a hand shuffles their entire hand into the Deck, then draws the same number of cards', more: { limit: { per: 'turn', index: 0, withResponse: true } } },
  'Crush Card Virus': { zone: 'st', text: "Tribute 1 DARK monster with 1000 or less ATK; your opponent takes no damage until the end of the next turn, and the monsters with 1500 or more ATK in their hand and on their field are destroyed" },
  'Eradicator Epidemic Virus': { zone: 'st', text: "Tribute 1 DARK monster with 2500 or more ATK and declare Spell or Trap; destroy those in your opponent's hand and on their field, and in what they draw until the end of their 3rd turn" },
  'Deck Devastation Virus': { zone: 'st', text: "Tribute 1 DARK monster with 2000 or more ATK; destroy the monsters with 1500 or less ATK in your opponent's hand and on their field, and in what they draw until the end of their 3rd turn" },
  // Each player Special Summons the copies of a monster (shared/inferno.js: when it can be used).
  'Inferno Reckless Summon': { zone: 'st', text: "Special Summon every copy of the Special Summoned monster from your hand, Deck and graveyard in Attack Position; your opponent does the same for 1 of their face-up monsters" },
  // Your own draws and Summons this turn.
  'Double Summon': { zone: 'st', text: 'You can conduct 2 Normal Summons/Sets this turn' },
  'Reckless Greed': { zone: 'st', text: 'Draw 2 cards and skip your next 2 Draw Phases' },
  'Magical Mallet': { zone: 'st', text: 'Shuffle any number of cards from your hand into your Deck, then draw that many' },
  'Into the Void': { zone: 'st', text: 'With 3 or more cards in your hand: draw 1, then discard your whole hand in the End Phase' },
  'Trishula, Dragon of the Ice Barrier': { zone: 'm1', oncePerTurn: true, text: "When this card is Synchro Summoned: banish up to 1 card each from your opponent's hand (at random), field and graveyard" },
  // (offered as an ordinary effect now: batch17-top.js. Kept for phones that still ask for this one.)
  'Thestalos the Firestorm Monarch': { retired: true, zone: 'm1', oncePerTurn: true, text: "When this card is Tribute Summoned: discard 1 random card from your opponent's hand; a monster also inflicts its Level x 100 damage" },
  'Elemental HERO Prisma': { zone: 'm1', oncePerTurn: true, text: 'Reveal 1 Fusion Monster from your Extra Deck and send 1 of its listed Fusion Materials from your Deck to the graveyard: this card takes its name until the End Phase' },
};
// The viruses' Tribute: [attribute, ATK at least, ATK at most].
export const VIRUS_TRIBUTE = { 'Crush Card Virus': [0, 1000], 'Eradicator Epidemic Virus': [2500, Infinity], 'Deck Devastation Virus': [2000, Infinity] };
export const virusTributes = (name, board) => {
  const [lo, hi] = VIRUS_TRIBUTE[name] || [0, -1];
  return ((board && board.m1) || []).map((slot, index) => ({ c: slot && slot.card ? slot.card : slot, index }))
    .filter(({ c }) => c && c.exists && /Monster/.test(c.type || '') && c.attribute === 'DARK' && (Number(c.atk) || 0) >= lo && (Number(c.atk) || 0) <= hi);
};
// What a virus destroys among the cards it looks at.
export const virusHits = (kind, c) => !!c && (kind === 'spell' ? /Spell/.test(c.type || '') : kind === 'trap' ? /Trap/.test(c.type || '')
  : kind === 'strong' ? /Monster/.test(c.type || '') && (Number(c.atk) || 0) >= 1500 : kind === 'weak' ? /Monster/.test(c.type || '') && (Number(c.atk) || 0) <= 1500 : false);
// "neither player takes damage" (One Day of Peace) / "your opponent takes no damage" (Crush Card
// Virus): duel.noDamage = [{ user, until }], kept by the server (src/rules.js).
// Offerings to the Doomed: "skip your next Draw Phase". The fields to write: the player's next turn
// joins duel.skipDraws.
// by: who wrote it, when it's the other player's draw (Time Seal).
export function skipNextDraw(duel, user, by = null) {
  if (!duel) return {};
  const turn = Number(duel.turn) || 0;
  const next = duel.turnPlayer === user ? turn + 2 : turn + 1;
  const kept = (Array.isArray(duel.skipDraws) ? duel.skipDraws : []).filter((x) => x && x.turns.some((t) => t >= turn));
  return { skipDraws: [...kept, by && by !== user ? { user, turns: [next], by } : { user, turns: [next] }] };
}
// Reckless Greed: the turns whose Draw Phase this player skips (duel.skipDraws).
export const skipsDraw = (duel, user) => !!(duel && Array.isArray(duel.skipDraws) && duel.skipDraws.some((x) => x && x.user === user && x.turns.includes(duel.turn)));
// A second Normal Summon or Set this turn: Double Summon (duel.extraNormal, written by the
// server) or Swap Frog's for one "Frog" monster (duel.bonusNormal: { user, turn, name, except },
// written by the player's phone). With a card, whether that card may be the second one.
export const bonusNormalFits = (bonus, card) => !card || (String(card.name || '').includes(bonus.name) && card.name !== bonus.except && (!bonus.attribute || card.attribute === bonus.attribute) && (!bonus.race || card.race === bonus.race) && (!bonus.level || Number(card.level) === bonus.level) && (!bonus.normal || /Normal/.test(card.type || '')));
// How many more Normal Summons it gives (Ultimate Offering: one for each time it was used).
export const extraTimes = (duel, user) => (duel && duel.bonusNormal && duel.bonusNormal.user === user && duel.bonusNormal.turn === duel.turn ? Number(duel.bonusNormal.times) || 1 : 1);
export const extraNormalSummon = (duel, user, card = null) => !!(duel && (
  (duel.extraNormal && duel.extraNormal.user === user && duel.extraNormal.turn === duel.turn)
  || (duel.bonusNormal && duel.bonusNormal.user === user && duel.bonusNormal.turn === duel.turn && bonusNormalFits(duel.bonusNormal, card))));
// Future Fusion: carried out at your Standby Phases by the duel screen (maybeFutureFusion).
export const FUTURE_FUSION = /During your 1st Standby Phase after this card's activation: Show 1 Fusion Monster in your Extra Deck and send the Fusion Materials listed on it from your Main Deck to the (?:GY|Graveyard)/i;
// Exodia: the five pieces in one hand.
export const EXODIA = ['Exodia the Forbidden One', 'Right Leg of the Forbidden One', 'Left Leg of the Forbidden One', 'Right Arm of the Forbidden One', 'Left Arm of the Forbidden One'];
export const hasExodia = (hand) => EXODIA.every((n) => (hand || []).some((c) => c && c.name === n));
export const takesNoDamage = (duel, user) => !!(duel && Array.isArray(duel.noDamage) && duel.noDamage.some((x) => x && x.user === user && duel.turn <= x.until));
export const isSpecialCard = (card) => !!(card && Object.prototype.hasOwnProperty.call(SPECIAL_CARDS, card.name) && !SPECIAL_CARDS[card.name].retired);
export function specialCardEffect(card) {
  const s = SPECIAL_CARDS[card.name];
  return { text: `${s.text}.`, steps: [{ do: 'special', name: card.name }], note: null, from: [s.zone === 'st' ? 'spelltraps' : 'monsters'], ...(s.oncePerTurn ? { limit: { per: 'turn', index: 0 } } : {}), ...(s.more || {}) };
}
// A monster that can be Normal Summoned/Set (what Monster Gate and Reasoning excavate for).
export const normalSummonable = (c) => /Monster/.test((c && c.type) || '') && !/Fusion|Synchro|Xyz|Link|Ritual|Token/.test(c.type || '')
  && !/Cannot be Normal Summoned/i.test(c.desc || '');
// The Fusion Materials named on a Fusion Monster ('"A" + "B"', the first line).
export const namedMaterials = (fusion) => [...String((fusion && fusion.desc) || '').split(/\r?\n/)[0].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
// Conscription: a monster that can be Normal Summoned or Set.
export const canConscript = (card) => /Monster/.test(card.type || '') && !/Fusion|Synchro|XYZ|Link|Ritual|Token/i.test(card.type || '') && !/cannot be Normal Summoned/i.test(String(card.desc || ''));
