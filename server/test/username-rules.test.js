import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nameProblem } from '../src/playerNames.js';

// The phone checks a new username itself (src/utils/usernameRules.js), by the server's rules.
// The Pi has only the server folder, so there it's skipped.
const file = new URL('../../src/utils/usernameRules.js', import.meta.url);
const skip = !fs.existsSync(file) && 'no app folder here';
const { usernameProblem } = skip ? {} : await import(`data:text/javascript,${encodeURIComponent(fs.readFileSync(file, 'utf8'))}`);

test('signing up has the same username rules as changing your name', { skip }, () => {
  for (const name of ['', 'ab', 'abc', 'Yugi_Moto1', '1abc', '_abc', 'a b c', 'yugi-moto', 'joey/../x', 'a'.repeat(16), 'a'.repeat(17), 'žluť']) {
    assert.equal(usernameProblem(name), nameProblem(name), name);
  }
});

test('a name that is only too short so far has no problem while typing', { skip }, () => {
  assert.equal(usernameProblem('yu', { typing: true }), null);
  assert.match(usernameProblem('1', { typing: true }), /characters|letter/);
  assert.equal(usernameProblem('yugi moto', { typing: true }), 'Use only letters, numbers and _.');
});
