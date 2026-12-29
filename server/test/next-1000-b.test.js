// The second thousand cards: the pieces they share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates, withCount, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { simpleAttackProblems, simpleTwice } from '../shared/simple-rules.js';
import { lastingPiercing } from '../shared/lasting-rules.js';
import { shieldFor, swapFor } from '../shared/shields.js';
import { currentStats } from '../shared/stats.js';
import { fewerTributes } from '../shared/lasting-rules.js';
import { bonusNormalFits } from '../shared/special-flips.js';
import { findActivationResponses, payResponse, followUpEffect, describeActivationResponse, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';

// The phone's code is next to the server in the repository, not on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const make = (type) => (name, more = {}) => { const id = `c${nextId++}`; return { id, uid: `u${id}`, name, type, race: type === 'Effect Monster' ? 'Warrior' : 'Normal', desc: '', exists: true, set: false, ...more }; };
const monster = make('Effect Monster');
const mon = (name, atk = 1000, def = 1000, more = {}) => monster(name, { frameType: 'effect', attribute: 'DARK', level: 4, atk, def, ...more });
const st = make('Spell Card');
const trap = make('Trap Card');
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const effects = (name, extra = {}) => parseActions(mon(name, 1000, 1000, { desc: 'x', ...extra })).effects;
const attack = (attacker, mine, theirs, target = null) => simpleAttackProblems(attacker, { mine, theirs, target, attackerIndex: 1, turn: 3, duel: { turn: 3 } });

test('who can attack at all', () => {
  const a = mon('Celtic Guardian'), others = [mon('A'), mon('B')];
  const alone = board({ m: [mon('Heliosphere Dragon')] });
  assert.equal(attack(a, board({ m: [a] }), alone).length, 1);
  assert.equal(attack(a, board({ m: [a], hand: [1, 2, 3, 4, 5].map(() => mon('X')) }), alone).length, 0);
  assert.equal(attack(a, board({ m: [a] }), board({ s: [st('Swords of Burning Light')] })).length, 1);
  assert.equal(attack(a, board({ m: [a] }), board({ m: [mon('Y')], s: [st('Swords of Burning Light')] })).length, 0);
  const control = board({ s: [trap('Attraffic Control')] });
  assert.equal(attack(a, board({ m: [a, ...others] }), control).length, 1);
  assert.equal(attack(a, board({ m: [a, others[0]] }), control).length, 0);
  const alien = board({ m: [mon('Alien Psychic')] });
  assert.equal(attack({ ...a, counters: 1, aCounter: true }, board(), alien).length, 1);
  assert.equal(attack({ ...a, counters: 1 }, board(), alien).length, 0);
});

test('who can be attacked', () => {
  const a = mon('Celtic Guardian'), hits = (theirs, target) => attack(a, board({ m: [a] }), theirs, target).length;
  const zero = mon('Zero', 0), knight = mon('Valkyrian Knight'), warrior = mon('W'), fiend = mon('F', 1000, 1000, { race: 'Fiend' });
  assert.equal(hits(board({ m: [zero], s: [st('Zerozerock')] }), zero), 1);
  assert.equal(hits(board({ m: [{ ...zero, defensePosition: true }], s: [st('Zerozerock')] }), { ...zero, defensePosition: true }), 0);
  const court = board({ m: [knight, warrior, fiend] });
  assert.deepEqual([knight, warrior, fiend].map((t) => hits(court, t)), [0, 1, 0]);
  const rose = mon('Elemental HERO Poison Rose');
  assert.deepEqual([hits(board({ m: [rose, fiend] }), fiend), hits(board({ m: [rose, fiend] }), rose)], [1, 0]);
  const archer = mon('Arcane Archer of the Forest', 900, 1400, { race: 'Beast-Warrior' }), plant = mon('P', 1, 1, { race: 'Plant' });
  assert.deepEqual([hits(board({ m: [archer, plant] }), archer), hits(board({ m: [archer] }), archer)], [1, 0]);
  const magnen = mon('Morphtronic Magnen', 800, 800);
  assert.equal(attack(magnen, board({ m: [magnen] }), board({ m: [zero, fiend] }), zero).length, 1);
  assert.equal(attack(magnen, board({ m: [magnen] }), board({ m: [zero, fiend] }), fiend).length, 0);
  assert.equal(hits(board({ m: [{ ...magnen, defensePosition: true }, fiend] }), fiend), 1);
});

test('Dragunity Brandistock gives its monster a second attack', () => {
  const host = mon('Host'), b = { ...mon('Dragunity Brandistock'), equippedTo: host };
  assert.equal(!!simpleTwice(host, board({ m: [host], s: [b] }), board()), true);
  assert.equal(!!simpleTwice(mon('Other'), board({ m: [host], s: [b] }), board()), false);
});

test('Lion Alligator needs another Reptile for its piercing damage', () => {
  const desc = 'While you control a Reptile-Type monster (other than this card), if a Reptile-Type monster you control attacks a Defense Position monster, inflict piercing battle damage to your opponent.';
  const lion = mon('Lion Alligator', 1900, 200, { race: 'Reptile', desc }), snake = mon('Snake', 1, 1, { race: 'Reptile' });
  assert.equal(!!lastingPiercing(lion, [board({ m: [lion] }), board()]), false);
  assert.equal(!!lastingPiercing(lion, [board({ m: [lion, snake] }), board()]), true);
  assert.equal(!!lastingPiercing(mon('Knight'), [board({ m: [lion, snake] }), board()]), false);
});

test('shields: Infernity Guardian with an empty hand, Morphtronic Slingen in Defense Position', () => {
  const g = mon('Infernity Guardian');
  const x = (own) => ({ cause: 'effect', zone: 'monsters', own, other: board(), turn: 3 });
  assert.ok(shieldFor(g, x(board({ m: [g] }))));
  assert.equal(shieldFor(g, x(board({ m: [g], hand: [mon('H')] }))), null);
  const friend = mon('Morphtronic Radion', 1000, 900);
  const swap = (slingen, ...m) => swapFor({ hostBoard: board({ m: [slingen, ...m] }), guestBoard: board() }, { board: 'hostBoard', row: 'm1', index: 1 }, slingen, 'effect', {});
  const up = mon('Morphtronic Slingen'), down = { ...up, defensePosition: true };
  assert.deepEqual([swap(up, friend), swap(down)], [null, null]);
  const got = swap(down, friend);
  assert.deepEqual([got.ops[0].index, got.ops[0].destroyed], [2, true]);
  assert.match(got.line, /Morphtronic Radion was destroyed instead/);
});

test('stats that count what is on the field', () => {
  const wodan = mon('Wodan the Resident of the Forest', 900, 1200), plant = () => mon('P', 1, 1, { race: 'Plant' });
  const atkOf = (own, foe) => currentStats({ host: 'yugi', opponent: 'kaiba', hostBoard: own, guestBoard: foe, duel: { turn: 3 } }, 'hostBoard', 1).atk;
  assert.equal(atkOf(board({ m: [wodan, plant()] }), board({ m: [plant(), { ...plant(), set: true }] })), 1100);
  const deep = mon('Dweller in the Depths', 1300, 200);
  assert.equal(atkOf(board({ m: [deep], s: [st('A', { race: 'Continuous' }), st('B', { race: 'Continuous', set: true }), st('C')] }), board()), 1600);
});

test('one more Normal Summon can ask for a Type and a Level', () => {
  const [e] = effects('Pahunder').filter((x) => x.steps[0].do === 'bonusNormal');
  const fits = (c) => bonusNormalFits(e.steps[0], { name: 'Sishunder', race: 'Thunder', attribute: 'LIGHT', level: 4, ...c });
  assert.deepEqual([fits({}), fits({ level: 3 }), fits({ race: 'Fiend' }), fits({ attribute: 'DARK' }), fits({ name: 'Pahunder' })], [true, false, false, false, false]);
});

test('Morphtronic Datatron: which effect depends on its battle position', () => {
  const list = effects('Morphtronic Datatron'), at = (defensePosition) => { const c = mon('Morphtronic Datatron', 1200, 600, { defensePosition }); return list.map((e) => !ownNeedsProblem(e, board({ m: [c] }), c, { turn: 3 })); };
  assert.deepEqual(at(false), [true, false]);
  assert.deepEqual(at(true), [false, true]);
});

test("Viper's Rebirth needs a graveyard of Reptiles only", () => {
  const [e] = parseActions(st("Viper's Rebirth", { desc: 'x' })).effects;
  const ok = (...graveyard) => !boardNeedsProblem(e, board({ graveyard }), board(), null);
  assert.equal(ok(mon('R', 1, 1, { race: 'Reptile' })), true);
  assert.equal(ok(mon('R', 1, 1, { race: 'Reptile' }), mon('W')), false);
});

const options = (name, more, pending = {}) => {
  const own = board({ ...more, s: [trap(name, { set: true, setTurn: 1, race: 'Counter' })] });
  const p = { by: 'yugi', board: 'hostBoard', at: 9, turn: 3, kind: 'spell', name: 'Raigeki', id: 'r', zone: 'spelltraps', index: 1, ...pending };
  const duel = { turn: 3, turnPlayer: 'yugi', phase: 'main1' };
  return { own, found: findActivationResponses({ board: own, duel, pending: p, room: { host: 'yugi', opponent: 'kaiba', hostBoard: board(), guestBoard: own, duel } }).filter((o) => o.card.name === name) };
};

test('negations that need something on the field, in the hand or in the graveyard', () => {
  const n = (...a) => options(...a).found.length;
  assert.deepEqual([n('Bending Destiny', {}), n('Bending Destiny', { m: [mon('Fortune Lady Light')] }), n('Bending Destiny', { m: [mon('Fortune Lady Light'), mon('W')] })], [0, 1, 0]);
  assert.deepEqual([n("Snake Deity's Command", {}), n("Snake Deity's Command", { hand: [mon('Venom Cobra')] })], [0, 1]);
  assert.deepEqual([n('Madolche Nights', {}, { kind: 'monster', name: 'M' }), n('Madolche Nights', { graveyard: [mon('W')] }, { kind: 'monster', name: 'M' })], [1, 0]);
  assert.deepEqual([n('Anti Raigeki', {}), n('Anti Raigeki', {}, { name: 'Dark Hole' }), n('Call of the Grave', {})], [1, 0, 0]);
});

test('Disarm shuffles a Gladiator Beast card from the hand into the Deck', () => {
  assert.equal(options('Disarm', {}).found.length, 0);
  const beast = mon('Gladiator Beast Laquari'), { own, found: [option] } = options('Disarm', { hand: [mon('W'), beast] });
  const paid = payResponse({ option, responder: own, tribute: beast, turn: 3 });
  assert.deepEqual(paid.hand.map((c) => c.name), ['W']);
  assert.deepEqual(paid.returning.map((r) => [r.pile, r.card.name]), [['mainDeck', 'Gladiator Beast Laquari']]);
  assert.match(describeActivationResponse(ACTIVATION_RESPONSES.Disarm), /shuffle 1 "Gladiator Beast" card from your hand into the Deck/);
});

test('Anti Raigeki destroys the monsters itself after negating', () => {
  const e = ACTIVATION_RESPONSES['Anti Raigeki'];
  assert.deepEqual([e.thenSteps[0].pick.side, e.thenSteps[0].pick.all, e.thenSteps[0].destroy], ['theirs', true, true]);
  assert.equal(typeof followUpEffect, 'function');
});

test('the Sylvans excavate: Plants go to the graveyard, the rest under the Deck', () => {
  const step = (name) => effects(name).flatMap((e) => e.steps).find((s) => s.do === 'excavateTop');
  assert.deepEqual(['Sylvan Sagequoia', 'Sylvan Cherubsprout', 'Sylvan Guardioak', 'Sylvan Komushroomo'].map((n) => [step(n).n, !!step(n).chooseN]), [[1, false], [2, true], [3, true], [5, true]]);
  assert.deepEqual([step('Sylvan Sagequoia').to, step('Sylvan Sagequoia').rest, step('Sunlight Unicorn').to], ['graveyard', 'bottom', 'hand']);
});

test('Tribute Summons with one Tribute', { skip: !tribute && 'the phone code is not here' }, () => {
  const { tributeWorth, canSkipTributes } = tribute;
  const desc = (d) => mon('X', 2700, 1000, { level: 8, desc: d });
  const dino = desc('You can Tribute Summon this card in face-up Attack Position by Tributing 1 Dinosaur monster.');
  assert.deepEqual([tributeWorth(mon('D', 1, 1, { race: 'Dinosaur' }), dino), tributeWorth(mon('W'), dino)], [2, 1]);
  const worm = desc('This card can be Tribute Summoned in face-up Attack Position by Tributing 1 Reptile-Type "Worm" monster.');
  assert.deepEqual([mon('Worm Xex', 1, 1, { race: 'Reptile' }), mon('Snake', 1, 1, { race: 'Reptile' })].map((t) => tributeWorth(t, worm)), [2, 1]);
  assert.equal(fewerTributes({ hostBoard: board(), guestBoard: board() }, desc('You can Tribute Summon this card with 1 Tribute. If Summoned this way, during the End Phase: Send it to the Graveyard.'), 'hostBoard'), 1);
  const parsec = desc('If you control a Level 8 monster, you can Normal Summon this card without Tributing.');
  assert.deepEqual([canSkipTributes(parsec, board({ m: [mon('Big', 1, 1, { level: 8 })] }), board()), canSkipTributes(parsec, board({ m: [mon('Small')] }), board())], [true, false]);
});

const spellEffect = (name, i = 0) => parseActions(st(name, { desc: 'x' })).effects[i];
test('Geargiagear raises the Levels of the two it Summons, not of others', () => {
  const step = spellEffect('Geargiagear').steps[0], there = mon('Geargiano', 500, 1000, { level: 3 }), next = mon('Geargiano', 500, 1000, { level: 3, exists: false });
  const r = applyStep({ mine: board({ m: [there] }), theirs: board(), step, picks: [{ key: 'deck:0', card: next, side: 'mine', zone: 'taken', index: 0 }], me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual(r.mine.m1.map((z) => z.card || z).filter((c) => c.exists).map((c) => c.levelNow || c.level), [3, 4]);
});

test('Burst Breath: only monsters with DEF up to the ATK the Tribute had', () => {
  const [cost, hit] = spellEffect('Burst Breath').steps;
  const theirs = board({ m: [mon('Low', 1, 1500), mon('High', 1, 2000)] });
  const paid = { key: 'mine:monsters:1', card: mon('Dragon', 1600, 1, { race: 'Dragon' }), side: 'mine', zone: 'monsters', index: 1 };
  assert.equal(cost.cost, true);
  const now = withCount(hit, board(), [paid], 1, null, { theirs });
  assert.deepEqual(candidates({ mine: board(), theirs, step: now }).map((o) => o.card.name), ['Low']);
});

test('Token Sundae destroys as many cards as Tokens destroyed', () => {
  const [tokens, cards] = spellEffect('Token Sundae').steps, token = (n) => mon(n, 0, 0, { isToken: true, frameType: 'token', type: 'Token' });
  const found = candidates({ mine: board({ m: [token('A'), token('B'), mon('C')] }), theirs: board(), step: tokens });
  assert.equal(found.length, 2);
  assert.equal(withCount(cards, board(), found, found.length).pick.n, 2);
});

test('Tokens are monsters: effects on monsters reach them, and they never go to the graveyard', () => {
  const made = applyStep({ mine: board(), theirs: board(), step: { do: 'token', n: 2, side: 'mine', token: { name: 'Sheep Token', race: 'Beast', attribute: 'EARTH', level: 1, atk: 0, def: 0 } }, picks: [], me: 'yugi', opponent: 'kaiba', turn: 3 });
  const step = { do: 'move', to: 'graveyard', destroy: true, pick: { from: ['monsters'], side: 'either', filter: { kind: 'monster' }, n: 1, all: true, upTo: false } };
  const old = { ...mon('Old Token', 0, 0), type: 'Token', frameType: 'token', isToken: true };
  const found = candidates({ mine: made.mine, theirs: board({ m: [old] }), step });
  assert.equal(found.length, 3);
  assert.equal(candidates({ mine: made.mine, theirs: board(), step: { ...step, pick: { ...step.pick, filter: { kind: 'monster', effectMonster: true } } } }).length, 0);
});
