// The downloaded card library, for the tests that need real cards. It isn't in the repo (the card
// texts aren't ours to publish): node scripts/fetch-card-library.js downloads it to
// data/card-library/cards.json.
//
// Without it those tests are skipped, and a run that skipped them used to look like a run that
// passed. Now one test fails and says so (test/card-checks.test.js, "the card library is here"),
// unless the run says it is without the library on purpose: NO_CARD_LIBRARY=1.
// (The older all-cards-*.test.js files read the file themselves and fail without it either way.)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT = fileURLToPath(new URL('../../data/card-library/cards.json', import.meta.url));
// CARD_LIBRARY: another place to read it from (only the tests that go through this file do).
export const LIBRARY_FILE = process.env.CARD_LIBRARY || DEFAULT;
export const WITHOUT_LIBRARY = process.env.NO_CARD_LIBRARY === '1';
export const NO_LIBRARY = 'needs data/card-library/cards.json';
export const MISSING = `The card library is missing (${LIBRARY_FILE}), so the tests that need real cards were skipped. `
  + (process.env.CARD_LIBRARY ? 'CARD_LIBRARY names a file that is not there. ' : 'Download it with: node scripts/fetch-card-library.js. ')
  + 'To run without it on purpose, set NO_CARD_LIBRARY=1.';

// The cards, as a list, or null without the library.
export function loadLibrary() {
  if (!fs.existsSync(LIBRARY_FILE)) return null;
  const raw = JSON.parse(fs.readFileSync(LIBRARY_FILE, 'utf8'));
  return Array.isArray(raw) ? raw : raw.data || raw.cards || Object.values(raw);
}
