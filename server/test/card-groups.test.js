import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { inGroup, matchesFilter } from '../shared/card-actions.js';
import { canEquip } from '../shared/equip-targets.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => ({ ...library.find((c) => c.name === name), ...more });
const is = (name, group, more) => matchesFilter(card(name, more), { named: group });

test('a card belongs to a group by its name or its own text, not by the database tag', { skip }, () => {
  for (const [name, group] of [['Judgment Dragon', 'Lightsworn'], ['Great Shogun Shien', 'Six Samurai'], ['ZW - Leo Arms', 'Utopia'], ['Mad Lobster', 'Dark World'], ['Justice of Prophecy', 'Spellbook'], ['Substitoad', 'Frog']]) assert.ok(!is(name, group), `${name} isn't "${group}"`);
  for (const [name, group] of [['Number 39: Utopia', 'Utopia'], ['XX-Saber Hyunlei', 'X-Saber'], ['Lumina, Lightsworn Summoner', 'Lightsworn'], ['Swap Frog', 'Frog']]) assert.ok(is(name, group), `${name} is "${group}"`);
});

test('a group written inside a longer name still counts', { skip }, () => {
  for (const [name, group] of [['Daigusto Phoenix', 'Gusto'], ['Evigishki Mind Augus', 'Gishki'], ['Unifrog', 'Frog'], ['Ignoble Knight of Black Laundsallyn', 'Noble Knight'], ['Kuriphoton', 'Photon'], ['Starduston', 'Duston']]) assert.ok(is(name, group), `${name} is "${group}"`);
});

test('Ronintoadin is a "Frog" on the field only, where its name is Des Frog', { skip }, () => {
  assert.ok(!is('Ronintoadin', 'Frog'));
  assert.ok(is('Ronintoadin', 'Frog', { exists: true }));
});

test('Equip Spells follow the same groups', { skip }, () => {
  assert.ok(!canEquip(card('Lightsworn Sabre'), card('Judgment Dragon', { exists: true })));
  assert.ok(canEquip(card('Lightsworn Sabre'), card('Lumina, Lightsworn Summoner', { exists: true })));
});

test('"always treated as" counts everywhere', { skip }, () => {
  const always = library.filter((c) => /always treated as an? "[^"]+" card/i.test(c.desc || ''));
  assert.ok(always.length > 10);
  for (const c of always) assert.ok(inGroup(c, c.desc.match(/always treated as an? "([^"]+)" card/i)[1]), c.name);
});
