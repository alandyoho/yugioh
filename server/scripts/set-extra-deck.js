// Gives a stored deck the Extra Deck cards of its list in structure-decks.json, taken from the
// card library (data/card-library/cards.json), so it never asks YGOPRODeck:
//
//   node scripts/set-extra-deck.js [player] [deck]
//
// Defaults: the duel bot ("kaiba-bot") and "Kaiba Reloaded Starter Deck". The Main Deck is left
// as it is. Like import-structure-decks.js this writes straight into the database, so run it on
// the server's own machine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isExtraDeckCard, DATA_DIR } from './lib.js';
import { openDatabase } from '../src/db.js';
import { deckProblems } from '../shared/banlist.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const LISTS = JSON.parse(fs.readFileSync(path.join(here, 'structure-decks.json'), 'utf8'));
const [owner = 'kaiba-bot', deckName = 'Kaiba Reloaded Starter Deck'] = process.argv.slice(2);
const dataDir = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DATA_DIR;

const list = LISTS[deckName];
if (!list) throw new Error(`structure-decks.json has no "${deckName}"`);
const raw = JSON.parse(fs.readFileSync(path.join(dataDir, 'card-library', 'cards.json'), 'utf8'));
const byName = new Map((Array.isArray(raw) ? raw : raw.data || []).map((c) => [c.name, c]));

const db = openDatabase(path.join(dataDir, 'yugioh.sqlite'));
try {
  const deckId = `${owner}-${deckName}`;
  const stored = db.getDocument('decks', deckId);
  if (!stored) throw new Error(`${owner} has no "${deckName}"`);
  const extraDeck = [];
  for (const name of list.cards) {
    const source = byName.get(name);
    if (!source) throw new Error(`The card library has no "${name}"`);
    if (!isExtraDeckCard(source)) continue;
    const { card_sets, card_prices, ...card } = structuredClone(source);
    // The picture this server already keeps for the card, if a player saved it before.
    const saved = db.getDocument('cards', String(card.id));
    if (saved && saved.card_images && saved.card_images[0]) {
      card.card_images[0].image_url = saved.card_images[0].image_url;
      card.card_images[0].image_url_small = saved.card_images[0].image_url_small;
    }
    card.quantity = 1;
    card.set = false;
    extraDeck.push(card);
  }
  const deck = { ...stored, extraDeck };
  const problems = deckProblems(deck);
  if (problems.length) throw new Error(`"${deckName}" wouldn't be legal: ${problems.join(' ')}`);
  db.putDocument('decks', deckId, deck);
  console.log(`${owner}: "${deckName}" now has ${extraDeck.length} Extra Deck cards: ${extraDeck.map((c) => c.name).join(', ')}`);
} finally {
  db.close();
}
