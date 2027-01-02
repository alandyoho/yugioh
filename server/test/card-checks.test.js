// Checks on the card code as a whole, so a quiet mistake fails loudly:
//   1. the card library is here (without it, hundreds of card tests are skipped);
//   2. no name is written twice in a table (in JavaScript the later entry silently replaces the
//      earlier one), no card has a handler in two files, every handler file is wired in, and no
//      handler has gone missing;
//   3. against the real cards: every name in a table of cards is a real card; every handler is
//      used and gives an effect; the patterns written for a card still match something in it;
//      and every card with an effect is carried out in full.
//
// Card texts aren't ours to publish, so nothing here quotes one: what is known not to hold is
// kept by card name in test/fixtures/card-checks-known.json. Each list there may only get
// shorter: a new name fails the test, and so does a name that no longer belongs (take it out).
// test/fixtures/card-handler-names.json is the other way round: the cards that have a handler,
// which may only get longer (add the name with the handler).
//
// The checks that read the source use a parser the app's tooling installs (@babel/parser). On the
// server by itself (the Pi) it isn't there: tables written one entry per line are still read.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLibrary, LIBRARY_FILE, MISSING, WITHOUT_LIBRARY, NO_LIBRARY } from './support/library.js';
import { repeatedKeys, tablesOf, parser } from './support/repeated-keys.js';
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
const HANDLER_NAMES = JSON.parse(fs.readFileSync(new URL('./fixtures/card-handler-names.json', import.meta.url), 'utf8'));
const library = loadLibrary();
const here = !!library;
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

const walk = (dir) => fs.readdirSync(path.join(SERVER, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []));

const sources = () => [...walk('shared'), ...walk('src'), ...walk('scripts')].map((file) => ({ file, source: fs.readFileSync(path.join(SERVER, file), 'utf8') }));

test('the check for a name written twice sees one', () => {
  const twice = "export const T = {\n  'Card A': 1,\n  Other: 2,\n  \"Card A\": 3,\n};\nconst U = {\n  'Card A': 1,\n};\n";
  for (const babel of [parser(), null]) {
    assert.deepEqual(repeatedKeys(twice, babel), [{ table: 'T', key: 'Card A', line: 4, first: 2 }]);
    assert.deepEqual(repeatedKeys("export default {\n  'It\\'s': 1,\n  \"It's\": 2,\n};\n", babel).map((r) => r.key), ["It's"]);
    // Added to a table later in the file: the same table.
    assert.deepEqual(repeatedKeys("const T = {\n  'Card A': 1,\n};\nObject.assign(T, {\n  'Card B': 2,\n  'Card A': 3,\n});\n", babel).map((r) => [r.table, r.key, r.line, r.first]), [['T', 'Card A', 6, 2]]);
  }
  if (!parser()) return;
  // Only the parser sees these: a table on one line, two entries on a line, a table inside a
  // function or another table, one handed to Object.freeze.
  const keys = (source) => repeatedKeys(source).map((r) => r.key);
  assert.deepEqual(keys("const T = { 'Card A': 'x', 'Card A': 'y', 'Card B': 'z' };"), ['Card A']);
  assert.deepEqual(keys("const T = {\n  'A': 1, 'B': 2,\n  'B': 3, 'A': 4,\n};\n"), ['B', 'A']);
  assert.deepEqual(keys("function f() {\n    const inner = { a: 1, a: 2 };\n}\nconst T = Object.freeze({ b: { c: 1, c: 2 } });\nconst U = Object.freeze({ d: 1, d: 2 });"), ['a', 'c', 'd']);
  // Not the same table: two functions that each build their own, a pattern with a quote in it.
  assert.deepEqual(keys("function f() { const o = { a: 1 }; }\nfunction g() { const o = { a: 2 }; }\nconst T = { 'Card A': [/^\"x\": {/], 'Card B': 2 };"), []);
});

test('no name is written twice in a table', () => {
  let tables = 0;
  const found = [];
  for (const { file, source } of sources()) {
    tables += tablesOf(source).length;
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
    const as = new RegExp(`import (\\w+) from '\\./${f.replace('.', '\\.')}'`).exec(index);
    assert.ok(as, `${f} must be imported as: import NAME from './${f}'`);
    const name = as[1];
    assert.ok(new RegExp(`\\.\\.\\.${name}\\b`).test(index), `${f} is imported but not added to HANDLERS`);
    for (const k of Object.keys(mod.default)) where.set(k, [...(where.get(k) || []), f]);
  }
  assert.ok(files > 150, `read ${files} handler files`);
  const twice = [...where].filter(([, list]) => list.length > 1).map(([k, list]) => `${k}: ${list.join(', ')}`);
  assert.deepEqual(twice, [], 'a card with a handler in two files: only one of them is used');
  assert.equal(Object.keys(HANDLERS).length, where.size, 'HANDLERS holds every handler once');
});

test('no handler has gone missing', () => {
  // A card whose handler is deleted often still reads as carried out (its text is read some other
  // way, wrongly), so nothing else would notice. Add a name here with its handler.
  const gone = HANDLER_NAMES.filter((n) => !Object.prototype.hasOwnProperty.call(HANDLERS, n));
  assert.deepEqual(gone, [], 'cards that had a handler and have none now: put it back, or take the name out of test/fixtures/card-handler-names.json if that is meant');
  const unlisted = Object.keys(HANDLERS).filter((n) => !HANDLER_NAMES.includes(n));
  assert.deepEqual(unlisted, [], 'new handlers: add these names to test/fixtures/card-handler-names.json');
});

test('every handler is for a real card', { skip }, () => {
  const lost = (table) => Object.keys(table).filter((n) => !byName.has(n));
  assert.deepEqual(lost(HANDLERS), [], 'handlers for names that are not cards (a typo means the card has no handler)');
  assert.deepEqual(lost(PROMPTS), []);
  assert.deepEqual(lost(ADDED), []);
});

// A table of cards: at least two of its names are cards, and at least half of them.
test('every name in a table of cards is a real card', { skip: skip || (!parser() && 'needs @babel/parser (installed with the app)') }, () => {
  let tables = 0;
  const found = [];
  for (const { file, source } of sources()) {
    for (const t of tablesOf(source)) {
      const cards = t.keys.filter((k) => byName.has(k.key)).length;
      if (cards < 2 || cards * 2 < t.keys.length) continue;
      tables += 1;
      for (const k of t.keys) if (!byName.has(k.key)) found.push(`${file} ${t.name || `(table at line ${t.line})`}: ${k.key}`);
    }
  }
  assert.ok(tables > 150, `found ${tables} tables of cards: the check is not reading the files`);
  // A misspelt name means the card silently has no entry. Known: Tokens, which the library has
  // no card for, an entry for a card outside the library, and a few entries that aren't cards.
  assert.deepEqual(sorted(found), sorted(KNOWN.namesThatAreNotCards), 'entries under a name that is not a card in the library');
});

// A pattern, without writing it out (it is a piece of card text): the start of its hash.
const mark = (re) => createHash('sha1').update(re.source).digest('hex').slice(0, 8);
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
    // As shared/card-actions.js uses them: a pattern takes a left-over sentence of the card's own
    // text away, and, only for a handler that replaces, an effect read from it.
    const o = parseActions({ ...byName.get(name), handled: true });
    const alive = (re) => o.left.some((x) => re.test(String(x))) || (!!h.replaces && o.effects.some((e) => re.test(String(e.text || '')) || (!!e.note && re.test(String(e.note)))));
    for (const re of h.covers) if (!alive(re)) dead.push(`${name} ${mark(re)}`);
  }
  // A pattern that matches nothing does nothing: the sentence it was written for is read some
  // other way now, or was never worded like that. Most are harmless; some mean an effect is
  // carried out twice (once from the card's text, once from the handler). New ones fail here.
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
