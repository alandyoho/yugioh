// The TCG Forbidden & Limited list in effect from April 1 to July 13, 2014: the one that
// applied on the last day of this app's card pool (cards released in English before 2014-07-10).
// Source: Konami's list for that period, as transcribed on Yugipedia ("April 2014 Lists (TCG)").
// Names are as the card data spells them ("Morphing Jar #2").
//
// Shared by the app (deck builder, deck choice) and the server (dealing a duel's Deck), so both
// apply the same rules.

import { SIDE_MAX } from './side-deck.js';

export const LIST_NAME = 'April 2014 TCG Forbidden & Limited list';

const FORBIDDEN = [
  "Brionac, Dragon of the Ice Barrier",
  "Burner, Dragon Ruler of Sparks",
  "Chaos Emperor Dragon - Envoy of the End",
  "Cyber Jar",
  "Cyber-Stein",
  "Dark Magician of Chaos",
  "Dark Strike Fighter",
  "Destiny HERO - Disk Commander",
  "Elemental HERO Stratos",
  "Fiber Jar",
  "Fishborg Blaster",
  "Glow-Up Bulb",
  "Goyo Guardian",
  "Lightning, Dragon Ruler of Drafts",
  "Magical Scientist",
  "Makyura the Destructor",
  "Mind Master",
  "Morphing Jar",
  "Morphing Jar #2",
  "Number 16: Shock Master",
  "Reactan, Dragon Ruler of Pebbles",
  "Rescue Cat",
  "Sangan",
  "Sinister Serpent",
  "Stream, Dragon Ruler of Droplets",
  "Substitoad",
  "Thousand-Eyes Restrict",
  "Tribe-Infecting Virus",
  "Trishula, Dragon of the Ice Barrier",
  "Victory Dragon",
  "Wind-Up Carrier Zenmaity",
  "Witch of the Black Forest",
  "Yata-Garasu",
  "Brain Control",
  "Butterfly Dagger - Elma",
  "Card Destruction",
  "Card of Safe Return",
  "Change of Heart",
  "Cold Wave",
  "Confiscation",
  "Delinquent Duo",
  "Dimension Fusion",
  "Dragon Ravine",
  "Future Fusion",
  "Gateway of the Six",
  "Giant Trunade",
  "Graceful Charity",
  "Harpie's Feather Duster",
  "Heavy Storm",
  "Last Will",
  "Mass Driver",
  "Metamorphosis",
  "Mirage of Nightmare",
  "Monster Reborn",
  "Painful Choice",
  "Pot of Avarice",
  "Pot of Greed",
  "Premature Burial",
  "Raigeki",
  "Snatch Steal",
  "Spellbook of Judgment",
  "Super Rejuvenation",
  "Temple of the Kings",
  "The Forceful Sentry",
  "Crush Card Virus",
  "Exchange of the Spirit",
  "Imperial Order",
  "Last Turn",
  "Return from the Different Dimension",
  "Ring of Destruction",
  "Royal Oppression",
  "Self-Destruct Button",
  "Sixth Sense",
  "Solemn Judgment",
  "Time Seal",
  "Trap Dustshoot",
  "Ultimate Offering",
];

const LIMITED = [
  "Atlantean Dragoons",
  "Black Luster Soldier - Envoy of the Beginning",
  "Blackwing - Gale the Whirlwind",
  "Blaster, Dragon Ruler of Infernos",
  "Brotherhood of the Fire Fist - Spirit",
  "Coach Soldier Wolfbark",
  "Dandylion",
  "Dark Armed Dragon",
  "Debris Dragon",
  "Deep Sea Diva",
  "Dewloren, Tiger King of the Ice Barrier",
  "Evigishki Gustkraken",
  "Evigishki Mind Augus",
  "Exodia the Forbidden One",
  "Formula Synchron",
  "Genex Ally Birdman",
  "Gladiator Beast Bestiari",
  "Gorz the Emissary of Darkness",
  "Honest",
  "Inzektor Dragonfly",
  "Inzektor Hornet",
  "Left Arm of the Forbidden One",
  "Left Leg of the Forbidden One",
  "Legendary Six Samurai - Shi En",
  "Magician of Faith",
  "Mermail Abyssgunde",
  "Neo-Spacian Grand Mole",
  "Night Assailant",
  "Red-Eyes Darkness Metal Dragon",
  "Redox, Dragon Ruler of Boulders",
  "Rescue Rabbit",
  "Right Arm of the Forbidden One",
  "Right Leg of the Forbidden One",
  "T.G. Hyper Librarian",
  "Tempest, Dragon Ruler of Storms",
  "Thunder King Rai-Oh",
  "Tidal, Dragon Ruler of Waterfalls",
  "Wind-Up Magician",
  "Allure of Darkness",
  "Book of Moon",
  "Burial from a Different Dimension",
  "Charge of the Light Brigade",
  "Dark Hole",
  "Dimensional Fissure",
  "Divine Wind of Mist Valley",
  "Final Countdown",
  "Foolish Burial",
  "Gold Sarcophagus",
  "Infernity Launcher",
  "Limiter Removal",
  "Mind Control",
  "Monster Gate",
  "One Day of Peace",
  "One for One",
  "Reinforcement of the Army",
  "Rekindling",
  "Royal Tribute",
  "Sacred Sword of Seven Stars",
  "Spellbook of Fate",
  "Bottomless Trap Hole",
  "Ceasefire",
  "Compulsory Evacuation Device",
  "Eradicator Epidemic Virus",
  "Infernity Barrier",
  "Macro Cosmos",
  "Magical Explosion",
  "Solemn Warning",
  "Soul Drain",
  "The Transmigration Prophecy",
  "Torrential Tribute",
  "Wall of Revealing Light",
];

const SEMI_LIMITED = [
  "Card Trooper",
  "Chaos Sorcerer",
  "Lonefire Blossom",
  "Necroface",
  "Reborn Tengu",
  "Summoner Monk",
  "Tragoedia",
  "Advanced Ritual Art",
  "Chain Strike",
  "Hieratic Seal of Convocation",
  "Reasoning",
  "Dimensional Prison",
  "Mirror Force",
  "Ojama Trio",
];

const LIMITS = new Map([
  ...FORBIDDEN.map((name) => [name, 0]),
  ...LIMITED.map((name) => [name, 1]),
  ...SEMI_LIMITED.map((name) => [name, 2]),
]);

export const MAIN_MIN = 40;
export const MAIN_MAX = 60;
export const EXTRA_MAX = 15;
export const COPIES_MAX = 3;
export { SIDE_MAX };

// How many copies of a card a deck may hold: 0 (Forbidden), 1 (Limited), 2 (Semi-Limited) or 3.
export const limitOf = (card) => {
  const name = typeof card === 'string' ? card : card && card.name;
  return LIMITS.has(name) ? LIMITS.get(name) : COPIES_MAX;
};

// "Forbidden", "Limited", "Semi-Limited" or null.
export const statusOf = (card) => ['Forbidden', 'Limited', 'Semi-Limited'][limitOf(card)] || null;

const copies = (card) => Math.max(1, Number(card && card.quantity) || 1);
const total = (list) => (Array.isArray(list) ? list : []).reduce((n, card) => n + copies(card), 0);

// Everything wrong with a saved deck ({ mainDeck, extraDeck, sideDeck }, one entry per card with a
// quantity), as sentences. An empty list means the deck can be used in a duel.
export function deckProblems(deck) {
  const side = (deck && deck.sideDeck) || [];
  const sideCount = total(side);
  const main = (deck && deck.mainDeck) || [];
  const extra = (deck && deck.extraDeck) || [];
  const problems = [];
  const mainCount = total(main);
  const extraCount = total(extra);
  if (mainCount < MAIN_MIN) problems.push(`The Main Deck has ${mainCount} cards: it needs at least ${MAIN_MIN}.`);
  if (mainCount > MAIN_MAX) problems.push(`The Main Deck has ${mainCount} cards: it can have at most ${MAIN_MAX}.`);
  if (extraCount > EXTRA_MAX) problems.push(`The Extra Deck has ${extraCount} cards: it can have at most ${EXTRA_MAX}.`);
  if (sideCount > SIDE_MAX) problems.push(`The Side Deck has ${sideCount} cards: it can have at most ${SIDE_MAX}.`);
  // Copies count by name, across the Main, Extra and Side Decks.
  const counts = new Map();
  for (const card of [...main, ...extra, ...side]) if (card && card.name) counts.set(card.name, (counts.get(card.name) || 0) + copies(card));
  for (const [name, n] of counts) {
    const limit = limitOf(name);
    if (n <= limit) continue;
    if (limit === 0) problems.push(`${name} is Forbidden.`);
    else problems.push(`${n} copies of ${name}: ${limit === COPIES_MAX ? 'a deck' : statusOf(name) + ' cards'} can have at most ${limit}.`);
  }
  return problems;
}
