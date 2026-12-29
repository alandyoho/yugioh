// The downloaded card library, for the tests that need real cards. It isn't in the repo (the card
// texts aren't ours to publish), so those tests are skipped on a machine without it:
// node scripts/fetch-card-library.js downloads it to data/card-library/cards.json.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = process.env.CARD_LIBRARY || fileURLToPath(new URL('../../data/card-library/cards.json', import.meta.url));

export function loadLibrary() {
  if (!fs.existsSync(FILE)) return null;
  const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  return Array.isArray(raw) ? raw : raw.cards || Object.values(raw);
}
export const NO_LIBRARY = 'needs data/card-library/cards.json';
