// Batch 50: field-wide rules, negation by Tributes, and counts the server keeps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { countOf, withCount, boardNeedsProblem, levelOf } from '../shared/card-actions.js';
import { applyTopRules } from '../shared/top-rules.js';
import { activeLocks, lockOn } from '../shared/lockdown.js';
import { tributeBlock } from '../shared/restrictions.js';
import { findActivationResponses } from '../shared/activation-responses.js';

let id = 9000;
const mon = (name, more = {}) => ({ id: ++id, name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1000, def: 1000, desc: '', exists: true, ...more });
const row = (cards, n) => [null, ...Array.from({ length: n }, (_, i) => cards[i] || { exists: false })];
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: row(m, 5), st: row(s, 6), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const duel = { turn: 3, turnPlayer: 'yugi', phase: 'main1', log: [] };
const room = (host, guest = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard: board(host), guestBoard: board(guest), duel });
const after = (r) => applyTopRules(r, r).hostBoard;
const at = (b, i = 1) => (b.m1[i].card || b.m1[i]);

test('Silent Insect negates Continuous Spells and Traps, and nothing else', () => {
  const locks = activeLocks(room({ m: [mon('Silent Insect')] }));
  const by = (type, race) => lockOn(locks, mon('X', { type, race }), 'st', 'guestBoard');
  assert.deepEqual([by('Spell Card', 'Continuous'), by('Trap Card', 'Continuous'), by('Spell Card', 'Normal'), by('Trap Card', 'Counter')], ['Silent Insect', 'Silent Insect', null, null]);
});

test('Sky Scourge Invicil negates by what was Tributed for it', () => {
  const by = (tributes) => { const locks = activeLocks(room({ m: [mon('Sky Scourge Invicil', { tributes })] })); return ['Spell Card', 'Trap Card'].map((type) => !!lockOn(locks, mon('X', { type }), 'st', 'guestBoard')); };
  const fairy = { attribute: 'LIGHT', race: 'Fairy' }, fiend = { attribute: 'DARK', race: 'Fiend' };
  assert.deepEqual([by([fairy]), by([fiend]), by([fairy, fiend]), by([])], [[true, false], [false, true], [true, true], [false, false]]);
});

test('Apocatequil is Level 5 only while its controller has a Tuner', () => {
  const r = room({ m: [mon('Apocatequil'), mon('T', { type: 'Tuner Monster' })] });
  const five = after(r);
  assert.equal(levelOf(at(five)), 5);
  five.m1[2] = { exists: false };
  assert.equal(levelOf(at(after({ ...r, hostBoard: five }))), 4);
});

test('Zombie Mammoth needs a Zombie in its controller\'s graveyard', () => {
  const desc = 'Destroy this card if you do not have a Zombie-Type monster in your Graveyard.';
  const stays = (graveyard) => !!at(after(room({ m: [mon('Zombie Mammoth', { race: 'Zombie', desc })], graveyard }))).exists;
  assert.deepEqual([stays([mon('Z', { race: 'Zombie', exists: false })]), stays([mon('W', { exists: false })])], [true, false]);
});

test("Memory Crusher counts the opponent's Extra Deck", () => {
  assert.equal(countOf({ extraDeck: 'theirs' }, { mine: board({ extraDeckCount: 3 }), theirs: board({ extraDeckCount: 12 }) }), 12);
  assert.equal(HANDLERS['Memory Crusher'].effects[0].steps[0].per.extraDeck, 'theirs');
});

test("Grapple Blocker's monster can't be Tributed", () => {
  assert.match(tributeBlock(mon('Held', { chainedNoAttack: 'Grapple Blocker' }), 'summon', mon('Y')), /Grapple Blocker/);
  assert.equal(tributeBlock(mon('Free'), 'summon', mon('Y')), null);
});

test("Synchro Change offers only the banished monster's Level", () => {
  const step = withCount(HANDLERS['Synchro Change'].effects[0].steps[1], board(), [{ card: mon('S', { type: 'Synchro Monster', level: 7 }) }]);
  assert.equal(step.pick.filter.level, 7);
});

test("Shien's Daredevil needs another card that can hold the counter", () => {
  const effect = HANDLERS["Shien's Daredevil"].effects[0];
  const me = mon("Shien's Daredevil", { counters: 1, desc: 'When this card is Normal Summoned: Place 1 Bushido Counter on it (max. 1).' });
  const holder = mon('Holder', { counters: 0, desc: 'Place 1 Bushido Counter on this card (max. 1).' });
  assert.match(boardNeedsProblem(effect, board({ m: [me] }), board(), me), /There must be/);
  assert.equal(boardNeedsProblem(effect, board({ m: [me, holder] }), board(), me), null);
});

test('Obsidian Dragon answers Spells and Traps, not monsters', () => {
  const b = board({ m: [mon('Obsidian Dragon')] });
  const names = (kind) => findActivationResponses({ board: b, duel, pending: { by: 'joey', board: 'guestBoard', zone: 'spelltraps', index: 1, kind }, room: room({}) }).map((o) => o.card.name);
  assert.deepEqual([names('spell'), names('monster')], [['Obsidian Dragon'], []]);
});
