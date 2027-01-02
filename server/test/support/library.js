// The downloaded card library, for the tests that need real cards. It isn't in the repo (the card
// texts aren't ours to publish): node scripts/fetch-card-library.js downloads it to
// data/card-library/cards.json.
//
// Without it those tests can't check anything, and a run that skipped them used to look like a
// run that passed. So a missing library is an error, said once and clearly, unless the run says
// it is without one on purpose: NO_CARD_LIBRARY=1 (those tests are then skipped, and
// test/card-checks.test.js says how to get the library).
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const LIBRARY_FILE = process.env.CARD_LIBRARY || fileURLToPath(new URL('../../data/card-library/cards.json', import.meta.url));
export const WITHOUT_LIBRARY = process.env.NO_CARD_LIBRARY === '1';
export const NO_LIBRARY = 'needs data/card-library/cards.json';
export const MISSING = `The card library is missing (${LIBRARY_FILE}), so the tests that need real cards can't run. `
  + 'Download it with: node scripts/fetch-card-library.js. To run without it on purpose, set NO_CARD_LIBRARY=1.';

// The cards, as a list. Without the library: an error, or null when the run is without one on purpose.
export function loadLibrary() {
  if (!fs.existsSync(LIBRARY_FILE)) {
    if (WITHOUT_LIBRARY) return null;
    throw new Error(MISSING);
  }
  const raw = JSON.parse(fs.readFileSync(LIBRARY_FILE, 'utf8'));
  return Array.isArray(raw) ? raw : raw.data || raw.cards || Object.values(raw);
}
