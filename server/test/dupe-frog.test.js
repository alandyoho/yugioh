import test from 'node:test';
import assert from 'node:assert/strict';
import { attackProblems } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { activeLastingRules } from '../shared/lasting-rules.js';

const DUPE = 'This card\'s name becomes "Des Frog" while it is on the field. Monsters your opponent controls cannot target monsters for attacks, except this one.';
const empty = () => ({ card: { defenseMode: false, exists: false } });
const row = (cards) => [0, 1, 2, 3, 4, 5].map((i) => (cards[i] ? { card: cards[i] } : empty()));
const mon = (name, id, desc = '', extra = {}) => ({ id, name, desc, type: 'Effect Monster', race: 'Aqua', atk: 100, def: 2000, level: 2, exists: true, set: false, defensePosition: false, user: 'yugi', ...extra });
const attacker = { id: 9, name: 'Tiger Dragon', type: 'Effect Monster', atk: 2400, level: 6, exists: true, user: 'bot' };
const mine = { m1: row({ 1: attacker }), st: row({}) };
const tryAttack = (theirs, i) => attackProblems({ attacker, attackerIndex: 1, target: theirs.m1[i].card, mine, theirs, turn: 4 });

test('two Dupe Frogs: neither can be attacked, though copies share an id', () => {
  const theirs = { m1: row({ 3: mon('Dupe Frog', 46239604, DUPE), 4: mon('Dupe Frog', 46239604, DUPE), 2: mon('Swap Frog', 9126351) }), st: row({}) };
  assert.equal(tryAttack(theirs, 3).length, 1);
  assert.equal(tryAttack(theirs, 4).length, 1);
  assert.equal(tryAttack(theirs, 2).length, 1);
});

test('one Dupe Frog: only it can be attacked', () => {
  const theirs = { m1: row({ 3: mon('Dupe Frog', 46239604, DUPE), 2: mon('Swap Frog', 9126351) }), st: row({}) };
  assert.deepEqual(tryAttack(theirs, 3), []);
  assert.match(tryAttack(theirs, 2)[0], /Dupe Frog stops your monsters attacking any monster but itself/);
});

// A player's report: Dupe Frog equipped to Sea Lancer still made the opponent attack only it, though
// there it's an Equip Spell in the Spell & Trap Zone.
const worn = (card, to = { index: 2, id: 77 }) => ({ ...card, equipMonster: true, equippedTo: { board: 'guestBoard', ...to } });
const LANCER = mon('Sea Lancer', 77, '', { atk: 1400 });

test('Dupe Frog equipped to a monster: the other monsters can be attacked', () => {
  const frog = mon('Dupe Frog', 46239604, DUPE);
  const theirs = { m1: row({ 2: LANCER, 3: mon('Swap Frog', 9126351) }), st: row({ 1: worn(frog) }) };
  assert.deepEqual(tryAttack(theirs, 2), []);
  assert.deepEqual(tryAttack(theirs, 3), []);
  // Another Dupe Frog, in a Monster Zone, still has its effect, and can itself be attacked.
  theirs.m1[4] = { card: mon('Dupe Frog', 46239604, DUPE) };
  assert.equal(tryAttack(theirs, 2).length, 1);
  assert.deepEqual(tryAttack(theirs, 4), []);
});

test('an equipped monster gives up its own lasting effects, and keeps what it says about equipping', () => {
  const room = (equip, free) => ({ host: 'bot', opponent: 'yugi', hostBoard: mine, guestBoard: { m1: row({ 2: { ...LANCER, race: 'Warrior', attribute: 'EARTH' }, ...(free ? { 3: free } : {}) }), st: row(equip ? { 1: worn(equip) } : {}) }, duel: { turn: 4, turnPlayer: 'bot', phase: 'main1' } });
  const atk = (equip, free) => currentStats(room(equip, free), 'guestBoard', 2).atk;
  const knight = mon('Command Knight', 10375182, 'All Warrior-Type monsters you control gain 400 ATK.');
  const milus = mon('Milus Radiant', 7489323, 'Increase the ATK of all EARTH monsters by 500 points.');
  assert.deepEqual([atk(null, knight), atk(knight)], [1800, 1400]);
  assert.deepEqual([atk(null, milus), atk(milus)], [1900, 1400]);
  assert.equal(atk(mon('ZW - Lightning Blade', 45082499, 'You can target 1 "Number C39: Utopia Ray" you control; equip this monster from your hand or field to that target. It gains 1200 ATK.')), 2600);
  const noSearch = (slot) => activeLastingRules({ ...room(), guestBoard: { m1: row({ 2: LANCER }), st: row({}), ...slot } }).length;
  const raiOh = mon('Thunder King Rai-Oh', 71564252, 'Neither player can add cards from their Deck to their hand except by drawing them.');
  assert.equal(noSearch({ m1: row({ 3: raiOh }) }), 1);
  assert.equal(noSearch({ st: row({ 1: worn(raiOh) }) }), 0);
});
