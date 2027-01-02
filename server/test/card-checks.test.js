// Checks on the card code as a whole, so a quiet mistake fails loudly:
//   1. the card library is here (without it, hundreds of card tests can't check anything);
//   2. no card is written twice in a table of cards (in JavaScript the later entry silently
//      replaces the earlier one), and every handler file is wired in;
//   3. every per-card handler still fits the real card: the name is a real card, the handler is
//      used and gives an effect, the card is carried out in full, and the patterns written for a card still
//      match something in it.
//
// Card texts aren't ours to publish, so nothing here quotes one: the known exceptions are kept
// as card names in test/fixtures/card-checks-known.json. Each list there may only get shorter:
// a new name fails the test, and so does a name that no longer belongs (take it out).
//
// About forty older test files read the library file themselves: without it they fail at once
// (file not found), with NO_CARD_LIBRARY=1 too. The ones that go through test/support/library.js
// are skipped with NO_CARD_LIBRARY=1 and fail without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary, LIBRARY_FILE, MISSING, WITHOUT_LIBRARY, NO_LIBRARY } from './support/library.js';
import { repeatedKeys, tablesIn } from './support/repeated-keys.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { PROMPTS, ADDED } from '../shared/card-handlers/prompts.js';
import { parseActions } from '../shared/card-actions.js';
import { coverageOf } from '../scripts/coverage-report.js';
import { RESPONSES } from '../shared/attack-responses.js';
import { TRICKS, OWN_BATTLE_EFFECTS } from '../shared/battle-tricks.js';
import { SUMMON_RESPONSES } from '../shared/summon-responses.js';
import { ACTIVATION_RESPONSES } from '../shared/activation-responses.js';
import { LOCKS } from '../shared/lockdown.js';

const SERVER = fileURLToPath(new URL('..', import.meta.url));
const KNOWN = JSON.parse(fs.readFileSync(new URL('./fixtures/card-checks-known.json', import.meta.url), 'utf8'));
const here = fs.existsSync(LIBRARY_FILE);
const library = here ? loadLibrary() : null;
const skip = !library && NO_LIBRARY;
const byName = new Map((library || []).map((c) => [c.name, c]));
const sorted = (list) => [...list].sort();

test('the card library is here', () => {
  if (!here && WITHOUT_LIBRARY) return; // said on purpose: NO_CARD_LIBRARY=1
  assert.ok(here, MISSING);
  assert.ok(library.length > 6000, `the card library has only ${library.length} cards: download it again with node scripts/fetch-card-library.js`);
  for (const c of library) assert.ok(c && c.name && typeof c.type === 'string' && 'desc' in c, `a card in the library has no name, type or text (${c && c.id})`);
  assert.equal(new Set(library.map((c) => c.name)).size, library.length, 'two cards in the library have the same name');
});

test('without the library, the tests that need it fail unless the run says it is on purpose', () => {
  assert.match(MISSING, /fetch-card-library/);
  assert.match(MISSING, /NO_CARD_LIBRARY=1/);
  const source = fs.readFileSync(new URL('./support/library.js', import.meta.url), 'utf8');
  assert.match(source, /if \(WITHOUT_LIBRARY\) return null;\s*throw new Error\(MISSING\)/, 'loadLibrary throws when the library is missing');
});

const walk = (dir) => fs.readdirSync(path.join(SERVER, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));

test('the check for a name written twice sees one', () => {
  const twice = "export const T = {\n  'Card A': 1,\n  Other: 2,\n  \"Card A\": 3,\n};\nconst U = {\n  'Card A': 1,\n};\n";
  assert.deepEqual(repeatedKeys(twice), [{ table: 'T', key: 'Card A', line: 4, first: 2 }]);
  assert.equal(tablesIn(twice), 2);
  assert.deepEqual(repeatedKeys("export default {\n  'It\\'s': 1,\n  \"It's\": 2,\n};\n").map((r) => r.key), ["It's"]);
});

test('no card is written twice in a table', () => {
  let tables = 0;
  const found = [];
  for (const file of [...walk('shared'), ...walk('src'), ...walk('scripts')]) {
    const source = fs.readFileSync(path.join(SERVER, file), 'utf8');
    tables += tablesIn(source);
    for (const r of repeatedKeys(source)) found.push(`${file}:${r.line} ${r.table}: "${r.key}" is also on line ${r.first}; only the later one is used`);
  }
  assert.ok(tables > 200, `read ${tables} tables: the check is not reading the files`);
  assert.deepEqual(found, []);
});

test('no card has two handlers, and every handler file is used', async () => {
  const dir = path.join(SERVER, 'shared/card-handlers');
  const index = fs.readFileSync(path.join(dir, 'index.js'), 'utf8');
  const imported = new Set([...index.matchAll(/from '\.\/([\w-]+\.js)'/g)].map((m) => m[1]));
  const where = new Map();
  let files = 0;
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.js') && n !== 'index.js')) {
    const mod = await import(new URL(`../shared/card-handlers/${f}`, import.meta.url));
    if (!mod.default || typeof mod.default !== 'object') { assert.ok(KNOWN.notHandlerFiles.includes(f), `${f} has no handlers and is not a known helper file`); continue; }
    files += 1;
    assert.ok(imported.has(f), `${f} holds handlers but shared/card-handlers/index.js does not import it`);
    const name = new RegExp(`import (\\w+) from '\\./${f.replace('.', '\\.')}'`).exec(index)[1];
    assert.ok(new RegExp(`\\.\\.\\.${name}\\b`).test(index), `${f} is imported but not added to HANDLERS`);
    for (const k of Object.keys(mod.default)) where.set(k, [...(where.get(k) || []), f]);
  }
  assert.ok(files > 150, `read ${files} handler files`);
  const twice = [...where].filter(([, list]) => list.length > 1).map(([k, list]) => `${k}: ${list.join(', ')}`);
  assert.deepEqual(twice, [], 'a card with a handler in two files: only one of them is used');
  assert.equal(Object.keys(HANDLERS).length, where.size, 'HANDLERS holds every handler once');
});

test('every handler is for a real card', { skip }, () => {
  const lost = (table) => Object.keys(table).filter((n) => !byName.has(n));
  assert.deepEqual(lost(HANDLERS), [], 'handlers for names that are not cards (a typo means the card has no handler)');
  assert.deepEqual(lost(PROMPTS), []);
  assert.deepEqual(lost(ADDED), []);
  // The other tables of cards by name.
  const others = Object.entries({ RESPONSES, TRICKS, OWN_BATTLE_EFFECTS, SUMMON_RESPONSES, ACTIVATION_RESPONSES, LOCKS }).flatMap(([table, t]) => lost(t).map((n) => `${table}: ${n}`));
  assert.deepEqual(sorted(others), sorted(KNOWN.namesThatAreNotCards), 'entries under a name that is not a card in the library');
});

const texts = (read) => [...read.effects.flatMap((e) => [e.text, e.note]), ...read.left].filter(Boolean).map(String);
const own = (card) => texts(parseActions({ ...card, handled: true }));

test('every handler fits the real card text', { skip }, () => {
  const unused = [], empty = [];
  for (const [name, h] of Object.entries(HANDLERS)) {
    const read = parseActions({ ...byName.get(name) });
    if (!read.handler) unused.push(name);
    if (h.elsewhere ? read.effects.length !== 0 : read.effects.length === 0) empty.push(name);
  }
  assert.deepEqual(unused, [], 'cards whose handler is not used');
  assert.deepEqual(empty, [], 'cards whose handler gives no effect (or gives one though it is handled elsewhere)');
});

test("a handler's patterns still match the real card", { skip }, () => {
  const dead = [];
  for (const [name, h] of Object.entries(HANDLERS)) {
    if (!h.covers || !h.keepText) continue;
    const t = own(byName.get(name));
    h.covers.forEach((re, i) => { if (!t.some((x) => re.test(x))) dead.push(`${name} #${i}`); });
  }
  // A pattern that matches nothing does nothing: the sentence it was written for is read some
  // other way now, or was never worded like that. New ones fail here.
  assert.deepEqual(sorted(dead), sorted(KNOWN.patternsThatMatchNothing), 'handler patterns (covers) that match no sentence of the real card');
  // Every way the card is read: as the app reads it, its own text, its handler's text, and its
  // text under another name (so before anything written for the card by name is applied: an
  // entry that takes an effect away matches only there).
  const all = (card) => { const h = HANDLERS[card.name]; return [...texts(parseActions({ ...card })), ...own(card), ...texts(parseActions({ ...card, name: `${card.name} (as written)`, id: `written:${card.id}` })), ...(h && h.text ? texts(parseActions({ ...card, handled: true, id: `handler:${card.id}`, desc: h.text })) : [])]; };
  const lost = [];
  for (const [name, [re]] of Object.entries(PROMPTS)) if (!all(byName.get(name)).some((t) => re.test(t))) lost.push(`PROMPTS ${name}`);
  for (const [name, list] of Object.entries(ADDED)) list.forEach(([re], i) => { if (!all(byName.get(name)).some((t) => re.test(t))) lost.push(`ADDED ${name} #${i}`); });
  assert.deepEqual(sorted(lost), sorted(KNOWN.addedThatMatchNothing), 'entries in shared/card-handlers/prompts.js that match no effect of the real card');
});

test('every card with an effect is carried out in full, but the known few', { skip }, () => {
  const counts = {}, short = [];
  for (const card of library) {
    const row = coverageOf(card);
    counts[row.status] = (counts[row.status] || 0) + 1;
    if (row.status !== 'applied' && row.status !== 'none') short.push(`${row.status}: ${row.name}`);
    else assert.deepEqual(row.left, [], `${row.name} is counted as done with something left`);
  }
  assert.deepEqual(sorted(short), sorted(KNOWN.notInFull), 'cards the app does not carry out in full');
  assert.ok(counts.applied > 5600, `only ${counts.applied} cards are carried out in full`);
});
