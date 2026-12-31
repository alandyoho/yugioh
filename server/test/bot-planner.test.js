import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { botAttacks, chooseMove, endValue, hidden, planAttacks } from '../scripts/bot-planner.js';
import { planEffect } from '../scripts/bot-brain.js';
import { parseActions } from '../shared/card-actions.js';
import { deckProblems } from '../shared/banlist.js';

const monster = (name, atk, def = 0, more = {}) => ({ id: name.length * 1000 + atk, uid: `${name}-${atk}`, name, type: 'Normal Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', ...more });
const up = (c, more = {}) => ({ ...c, exists: true, set: false, defensePosition: false, ...more });
const empty = () => ({ card: { exists: false } });
const board = ({ m1 = [], hand = [], st = [], graveyard = [], lifePoints = 8000 } = {}) => ({
  m1: [null, ...[0, 1, 2, 3, 4].map((i) => m1[i] || empty())], st: [null, ...[0, 1, 2, 3, 4, 5].map((i) => st[i] || empty())], hand, graveyard, banishedZone: [], lifePoints,
});
const duel = { turn: 3, turnPlayer: 'bot', phase: 'main1', attacks: [], locks: [] };
const rules = { canUse: () => true, canSummon: () => true, canPlay: () => true, canKeep: () => true, materials: (s, c, zones) => zones };
const think = (mine, theirs, more = {}) => chooseMove({ mine, theirs, duel, bot: 'bot', host: 'you', rules, attacks: true, budget: 5000, ...more });
const DARK_HOLE = { id: 53129443, uid: 'hole', name: 'Dark Hole', type: 'Spell Card', race: 'Normal', desc: 'Destroy all monsters on the field.' };

test('it Summons for the win, and switches a monster back to Attack Position when that wins', async () => {
  const summon = await think(board({ hand: [monster('Ox', 1700), monster('Elf', 800, 2000)] }), board({ lifePoints: 1500 }));
  assert.equal(summon.action.kind, 'summon');
  assert.equal(summon.action.card.name, 'Ox');
  assert.equal(summon.action.set, false);
  const turned = await think(board({ m1: [up(monster('Ox', 1700), { defensePosition: true })] }), board({ lifePoints: 1500 }));
  assert.deepEqual([turned.action.kind, turned.action.flip], ['position', false]);
});

test('it strings cards together: clears the field, then Summons', async () => {
  const mine = board({ hand: [monster('Ox', 1700), DARK_HOLE] });
  const theirs = board({ m1: [up(monster('Big', 2500)), up(monster('Bigger', 2800))], lifePoints: 1600 });
  const move = await think(mine, theirs);
  assert.equal(move.action.card.name, 'Dark Hole');
  assert.deepEqual(move.line, ['spell Dark Hole', 'summon Ox']);
});

test('a weak monster is Set, not left in Attack Position against a stronger one', async () => {
  const move = await think(board({ hand: [monster('Elf', 800, 2000)] }), board({ m1: [up(monster('Big', 1900))] }));
  assert.deepEqual([move.action.kind, move.action.set], ['summon', true]);
});

test('it leaves a monster that arrived or attacked this turn in its position', async () => {
  const mine = (more) => board({ m1: [up(monster('Ox', 1700), { defensePosition: true, ...more })] });
  assert.equal(await think(mine({ summonedTurn: 3 }), board({ lifePoints: 1500 })), null);
  assert.equal(await think(mine({ positionTurn: 3 }), board({ lifePoints: 1500 })), null);
});

test('attacks: the win first, and otherwise the best trade with no losing battles', () => {
  const state = (mine, theirs) => ({ mine, theirs: hidden(theirs), duel: { ...duel, phase: 'battle' }, bot: 'bot', host: 'you' });
  const win = botAttacks(state(board({ m1: [up(monster('A', 1900)), up(monster('B', 1500))] }), board({ m1: [up(monster('C', 1400))], lifePoints: 1900 })));
  assert.equal(win.lethal, true);
  assert.deepEqual(win.steps.map((s) => s.t && s.t.c.name), ['C', null]);
  assert.equal(botAttacks(state(board({ m1: [up(monster('A', 1000))] }), board({ m1: [up(monster('C', 2000))] }))).steps.length, 0);
});

test('your face-down cards are unknown to it', async () => {
  const theirs = (def) => board({ m1: [up(monster('Wall', 0, def), { set: true, defensePosition: true })] });
  const attack = (def) => botAttacks({ mine: board({ m1: [up(monster('A', 1700))] }), theirs: hidden(theirs(def)), duel, bot: 'bot', host: 'you' }).steps.length;
  assert.equal(attack(0), attack(3000));
  const masked = hidden(theirs(3000)).m1[1];
  assert.equal(masked.def, 1200);
});

test("a borrowed monster isn't counted as kept", () => {
  const state = (more) => ({ mine: board({ m1: [up(monster('Yours', 2500), more)] }), theirs: board(), duel, bot: 'bot', host: 'you' });
  assert.ok(endValue(state({ controlUntil: true, controlTaken: true })) < endValue(state({})) - 1500);
});

test('planAttacks never sends a monster to lose the bot the duel', () => {
  const plan = planAttacks({ attackers: [{ i: 1, c: up(monster('A', 1000)) }], targets: [{ i: 1, c: up(monster('B', 2000)) }], ownLife: 500 });
  assert.equal(plan.steps.length, 0);
});

test('a cost it can\'t pay in full stops the effect (Machina Fortress), and it pays no more than it must', async () => {
  const fortress = { id: 5556499, uid: 'f', name: 'Machina Fortress', type: 'Effect Monster', race: 'Machine', attribute: 'EARTH', level: 7, atk: 2500, def: 1600,
    desc: 'You can discard Machine monster(s) whose total Levels equal 8 or more, then Special Summon this card (from your hand or GY).' };
  const effect = parseActions(fortress).effects.find((e) => e.from.includes('hand'));
  const machine = (n) => monster(`Gadget ${n}`, 1300 + n, 1200, { race: 'Machine' });
  const go = (hand) => planEffect({ card: fortress, effect, mine: board({ hand: [fortress, ...hand] }), theirs: board(), self: { card: fortress, side: 'mine', zone: 'hand', index: 0, id: fortress.id }, me: 'bot', opponent: 'you', turn: 3 });
  assert.equal(await go([machine(1)]), null);
  const done = await go([machine(1), machine(2), machine(3)]);
  assert.equal(done.after.mine.hand.length, 1);
  assert.ok(done.after.mine.m1.some((c) => c && c.exists && c.name === 'Machina Fortress'));
});

test("Hard's Decks are legal", (t) => {
  const file = new URL('../data/card-library/cards.json', import.meta.url);
  if (!fs.existsSync(file)) return t.skip('no card library here');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const byName = new Map((Array.isArray(raw) ? raw : raw.data || raw.cards || Object.values(raw)).map((c) => [c.name, c]));
  for (const deck of JSON.parse(fs.readFileSync(new URL('../src/bot-decks.json', import.meta.url), 'utf8')).decks) {
    const pile = (extra) => deck.cards.filter((c) => !!c.extra === extra).map((c) => ({ ...byName.get(c.name), quantity: c.qty }));
    assert.deepEqual(deckProblems({ mainDeck: pile(false), extraDeck: pile(true) }), [], deck.title);
  }
});
