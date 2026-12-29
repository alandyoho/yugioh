import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary, NO_LIBRARY } from './support/library.js';
import { load, readAll, compare, report, differences } from './support/card-steps.js';

const library = loadLibrary();

test('every card reads as it did when test/fixtures/card-steps.jsonl was saved', { skip: !library && NO_LIBRARY }, () => {
  const changed = compare(load(), readAll(library), library).filter((c) => !c.reworded);
  assert.ok(!changed.length, `${report(changed)}\n\nIf that's what you meant to change: node scripts/card-steps.js --update`);
});

test('a difference names the card, the place and both values', () => {
  assert.deepEqual(differences({ a: [{ n: 1 }] }, { a: [{ n: 2, up: true }] }), ['a.0.n: 1 -> 2', 'a.0.up: (nothing) -> true']);
  const card = { id: 1, name: 'Pot of Greed', desc: 'Draw 2 cards.' };
  const [was] = readAll([card]);
  assert.equal(compare([was], [was], [card]).length, 0);
  const [found] = compare([was], [{ ...was, effects: [] }], [card]);
  assert.equal(found.name, 'Pot of Greed');
  assert.match(found.changes[0], /^effects/);
});
