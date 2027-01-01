// A Fusion Summon takes the materials the Fusion Monster lists, and no others.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fusionProblem, fusionTerms, mayBeMaterial, canFuse } from '../shared/card-actions.js';
import { loadLibrary } from './support/library.js';

const library = loadLibrary(), named = (name) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return c; };
const skip = library.length ? false : 'needs the card library';
const wrong = (fusion, ...names) => fusionProblem(named(fusion), names.map(named));

test('named materials must be those monsters', { skip }, () => {
  assert.equal(wrong('Arcana Knight Joker', "Queen's Knight", "King's Knight", "Jack's Knight"), null);
  assert.match(wrong('Arcana Knight Joker', "Queen's Knight", "King's Knight", 'Summoned Skull'), /Fusion Materials are/);
  assert.equal(wrong('Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon', 'Blue-Eyes White Dragon', 'Blue-Eyes White Dragon'), null);
  assert.ok(wrong('Blue-Eyes Ultimate Dragon', 'Blue-Eyes White Dragon', 'Blue-Eyes White Dragon'));
});

test('kinds of monster, each counted once', { skip }, () => {
  assert.equal(wrong('Elemental HERO Nova Master', 'Elemental HERO Sparkman', 'Summoned Skull') === null, false);
  assert.equal(wrong('Elemental HERO Nova Master', 'Elemental HERO Burstinatrix', 'Elemental HERO Sparkman'), null, 'whichever way round');
  assert.ok(wrong('Gem-Knight Topaz', 'Gem-Knight Tourmaline', 'Summoned Skull'));
  assert.equal(wrong('Chimeratech Overdragon', 'Cyber Dragon', 'Jinzo', 'Jinzo', 'Jinzo'), null, 'one or more Machines');
  assert.ok(wrong('Chimeratech Overdragon', 'Cyber Dragon', 'Summoned Skull'));
  assert.equal(wrong('Pair Cycroid', 'Cycroid', 'Cycroid'), null);
  assert.ok(wrong('Pair Cycroid', 'Cycroid', 'Jinzo'), 'the same name');
});

test('a substitute stands in for one named material only', { skip }, () => {
  assert.equal(wrong('Arcana Knight Joker', 'King of the Swamp', "King's Knight", "Jack's Knight"), null);
  assert.ok(wrong('Arcana Knight Joker', 'King of the Swamp', 'Beastking of the Swamps', "Jack's Knight"));
  assert.ok(wrong('Elemental HERO Nova Master', 'King of the Swamp', 'Elemental HERO Burstinatrix'), 'not for "1 Elemental HERO monster"');
});

test('only fitting monsters are offered, and a Summon that cannot work is refused before choosing', { skip }, () => {
  const joker = named('Arcana Knight Joker');
  assert.equal(mayBeMaterial(joker, named("Queen's Knight")), true);
  assert.equal(mayBeMaterial(joker, named('Summoned Skull')), false);
  assert.equal(canFuse(joker, ["Queen's Knight", "King's Knight", 'Summoned Skull'].map(named)), false);
  assert.equal(canFuse(joker, ["Queen's Knight", "King's Knight", "Jack's Knight", 'Summoned Skull'].map(named)), true);
});

test("every Fusion Monster's materials are read, unless it lists none", { skip }, () => {
  const unread = library.filter((c) => /Fusion/.test(c.type || '') && !fusionTerms(c)).map((c) => c.name);
  assert.ok(unread.every((n) => /^(Masked HERO|Neo-Spacian) |^Elemental HERO Divine Neos$/.test(n)), unread.join(', '));
});
