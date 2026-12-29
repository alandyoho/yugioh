// Shows which cards the readers now read differently from test/fixtures/card-steps.jsonl.
//
//   node scripts/card-steps.js [--all]     list the changed cards (--all: every one of them)
//   node scripts/card-steps.js --update    ...and save the new readings, to commit with the change
import { loadLibrary, NO_LIBRARY } from '../test/support/library.js';
import { FILE, load, save, readAll, compare, report } from '../test/support/card-steps.js';
import fs from 'node:fs';

const library = loadLibrary();
if (!library) { console.error(NO_LIBRARY); process.exit(1); }
const now = readAll(library);
const changed = compare(fs.existsSync(FILE) ? load() : [], now, library);
const first = !fs.existsSync(FILE);
if (first) console.log(`${now.length} cards read`);
else console.log(changed.length ? report(changed, process.argv.includes('--all') ? Infinity : 40) : 'Every card reads as it did.');
if (process.argv.includes('--update') && (changed.length || first)) { save(now); console.log(`Saved ${FILE}`); }
