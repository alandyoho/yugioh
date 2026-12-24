// Builds the practice decks (lists in structure-decks.json) in players' accounts:
//
//   node scripts/import-structure-decks.js [player] [--force]
//
// The game follows Master Rule 2, so these are the 2009 starter decks, whose cards all came out
// in English before Master Rule 3 (the deck builder only offers cards released before
// 2014-07-10). <player> (default "yugi") gets "Yugi Reloaded Starter Deck" (46 cards) and two
// decks with an Extra Deck, for trying Xyz and Synchro Summons: "Dawn of the Xyz Starter
// Deck" (40 main, 3 Xyz, 2011) and "5D's 2009 Starter Deck" (40 main, 3 Synchro). The duel
// bot's account gets "Kaiba Reloaded Starter Deck" (48 cards, plus cards added for the bot: see
// "extraNote" in structure-decks.json; deck-from-library.js rebuilds it). Card data comes from
// YGOPRODeck, like the app's search; pictures are copied to this server the same way the deck
// builder does. An existing deck of the same name is left alone unless --force is given.
//
// Players may only change their own decks through the server (src/access.js), so this writes
// the decks and profiles straight into the database: run it on the server's own machine.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { botLogin, getDoc, isExtraDeckCard, DATA_DIR } from './lib.js';
import { openDatabase } from '../src/db.js';
import { applyUpdate } from '../src/documents.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const LISTS = JSON.parse(fs.readFileSync(path.join(here, 'structure-decks.json'), 'utf8'));
const args = process.argv.slice(2);
const force = args.includes('--force');
const player = args.find((a) => !a.startsWith('--')) || 'yugi';

const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

async function fetchCards(names) {
  const url = 'https://db.ygoprodeck.com/api/v7/cardinfo.php?name=' + encodeURIComponent(names.join('|'));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YGOPRODeck: ${res.status}`);
  const byName = new Map((await res.json()).data.map((c) => [normalize(c.name), c]));
  return names.map((n) => {
    const card = byName.get(normalize(n));
    if (!card) throw new Error(`YGOPRODeck has no card named "${n}"`);
    return card;
  });
}

// Copies a card's pictures to this server once, and records it in "cards" like the deck builder.
async function storeCard(api, card) {
  const stored = await getDoc(api, 'cards', String(card.id));
  if (stored) {
    card.card_images[0].image_url = stored.card_images[0].image_url;
    card.card_images[0].image_url_small = stored.card_images[0].image_url_small;
    return;
  }
  const img = card.card_images[0];
  img.image_url = (await api.mirror(`${img.id}.jpg`, img.image_url)).url;
  img.image_url_small = (await api.mirror(`${img.id}_small.jpg`, img.image_url_small)).url;
  await api.set('cards', String(card.id), card);
}

async function buildDeck(api, db, owner, deckName) {
  const list = LISTS[deckName];
  const profile = db.getDocument('users', owner);
  if (!profile) throw new Error(`No player named "${owner}"`);
  const deckId = `${owner}-${deckName}`;
  if (db.getDocument('decks', deckId) && !force) {
    console.log(`${owner}: "${deckName}" already exists, left as is (use --force to rebuild it)`);
    return;
  }
  const cards = await fetchCards(list.cards);
  const mainDeck = [];
  const extraDeck = [];
  for (const card of cards) {
    await storeCard(api, card);
    card.quantity = 1;
    card.set = false;
    (isExtraDeckCard(card) ? extraDeck : mainDeck).push(card);
  }
  db.transaction(() => {
    db.putDocument('decks', deckId, { mainDeck, extraDeck });
    // hasUpdates makes the app save the new pictures on the phone at the next sign-in.
    db.putDocument('users', owner, applyUpdate(db.getDocument('users', owner), { decks: { __op: 'arrayUnion', values: [deckName] }, hasUpdates: true }));
  });
  console.log(`${owner}: "${deckName}" built from ${list.product}: ${mainDeck.length} main, ${extraDeck.length} extra`);
}

const bot = await botLogin();
const db = openDatabase(path.join(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : DATA_DIR, 'yugioh.sqlite'));
try {
  await buildDeck(bot.api, db, player, 'Yugi Reloaded Starter Deck');
  await buildDeck(bot.api, db, player, 'Dawn of the Xyz Starter Deck');
  await buildDeck(bot.api, db, player, "5D's 2009 Starter Deck");
  await buildDeck(bot.api, db, bot.username, 'Kaiba Reloaded Starter Deck');
} finally {
  db.close();
}
