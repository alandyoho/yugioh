// Round 42: Ranks changed by a card, Synchro materials' Attributes, and effects that count different cards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { applyRestrictions } from '../shared/restrictions.js';
import { attackLockOf, notTargetedBy } from '../shared/simple-rules.js';
import { markQuieted } from '../shared/lockdown.js';

let id = 41950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const clash = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });






const xyz = (name, more = {}) => card(name, { type: 'XYZ Monster', frameType: 'xyz', ...more });
const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));
const from = (step, picks, extraDeck, mine = board()) => candidates({ mine, theirs: board(), step: withCount(step, mine, picks, picks.length, null, { theirs: board(), turn: 3 }), extraDeck, mainDeck: [] }).map((x) => x.card.name);

test('Xyz Shift: same Type, Attribute and Rank, another name', () => {
  const was = xyz('Was', { level: 4, race: 'Dragon', attribute: 'WIND' });
  const deck = [was, xyz('Yes', { level: 4, race: 'Dragon', attribute: 'WIND' }), xyz('Rank', { level: 5, race: 'Dragon', attribute: 'WIND' }), xyz('Type', { level: 4, race: 'Fiend', attribute: 'WIND' }), xyz('Attr', { level: 4, race: 'Dragon', attribute: 'FIRE' })];
  assert.deepEqual(from(effectsOf('Xyz Shift')[0].steps[1], last(was), deck), ['Yes']);
});

test('Xyz Universe: the Ranks added together, or 1 less, and no "Number"', () => {
  const deck = [5, 6, 7, 8].map((level) => xyz(`R${level}`, { level })).concat(xyz('Number 7: X', { level: 7, archetype: 'Number' }));
  assert.deepEqual(from(effectsOf('Xyz Universe')[0].steps[1], last(xyz('A', { level: 3 }), xyz('B', { level: 4 })), deck), ['R6', 'R7']);
});

test('Excaliburn and Numeron Fall: which Ranks fit', () => {
  const knight = (name, level) => xyz(`Noble Knight ${name}`, { level }), utopia = (name, level) => xyz(`Utopia ${name}`, { level });
  const a = knight('A', 4), u = utopia('U5', 5);
  assert.deepEqual(from(effectsOf('Noble Arms - Excaliburn').find((e) => e.from.includes('graveyard')).steps[2], last(a), [a, knight('B', 5), knight('C', 3)], board({ m: [a] })), ['Noble Knight B', 'Noble Knight C']);
  assert.deepEqual(from(effectsOf('Rank-Down-Magic Numeron Fall')[0].steps[1], last(u), [utopia('U5b', 5), utopia('U4', 4), utopia('U1', 1)], board({ m: [u] })), ['Utopia U4', 'Utopia U1']);
});

test('Numeron Fall: what the Summoned monster battles loses its effects for the Battle Phase', () => {
  const u = card('U', { fallen: true }), foe = card('Foe', { user: 'kaiba' });
  const go = (x) => markQuieted(room(board({ m: [x] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: x.id, attackerUid: x.uid, targetId: foe.id, targetUid: foe.uid } }));
  assert.equal(!!slotOf(go(u), 1, 'guestBoard').quietBattle, true);
  assert.equal(!!slotOf(go(card('Plain')), 1, 'guestBoard').quietBattle, false);
});

test('Genex Ally Triarm and Triforce: the Attributes they were made with', () => {
  const made = (name, ...attrs) => card(name, { type: 'Synchro Monster', materialsUsed: [{ name: 'Genex Controller', attribute: 'DARK', tuner: true }, ...attrs.map((attribute) => ({ name: 'x', attribute }))] });
  const which = (...attrs) => effectsOf('Genex Ally Triarm').map((e) => !ownNeedsProblem(e, board(), made('Genex Ally Triarm', ...attrs), { turn: 3 }));
  assert.deepEqual([which('WIND'), which('WATER', 'DARK')], [[true, false, false], [false, true, true]]);
  assert.deepEqual([attackLockOf(made('Genex Ally Triforce', 'EARTH'), board(), board()), attackLockOf(made('Genex Ally Triforce', 'FIRE'), board(), board())], ['spelltrap', null]);
});

test('Noble Knights of the Round Table: different names in the graveyard and face-up', () => {
  const k = (name, more) => card(`Noble Knight ${name}`, { ...more });
  const e = effectsOf('Noble Knights of the Round Table')[0], why = (mine) => !!boardNeedsProblem(e, mine, board(), null);
  assert.equal(why(board({ m: [k('A')], graveyard: [k('B'), k('C')] })), false);
  assert.equal(why(board({ m: [k('A')], graveyard: [k('A'), k('C')] })), true);
  assert.equal(why(board({ m: [k('A', { set: true })], graveyard: [k('B'), k('C')] })), true);
});

test("Sacred Serpent's Wake: 2 kinds to activate, 3 for the Trap", () => {
  const kinds = [card('R', { type: 'Ritual Monster', frameType: 'ritual' }), card('F', { type: 'Fusion Monster', frameType: 'fusion' }), xyz('X')];
  const e = effectsOf("Sacred Serpent's Wake")[0], traps = (m) => { const mine = board({ m, graveyard: [trap('T')] }); return candidates({ mine, theirs: board(), step: withCount(e.steps[1], mine, [], 0, null, { theirs: board(), turn: 3 }), mainDeck: [], extraDeck: [] }).length; };
  assert.deepEqual([1, 2].map((n) => !!boardNeedsProblem(e, board({ m: kinds.slice(0, n) }), board(), null)), [true, false]);
  assert.deepEqual([traps(kinds.slice(0, 2)), traps(kinds)], [0, 1]);
});

test('Gagagaback: only monsters destroyed by battle this turn', () => {
  const e = effectsOf('Gagagaback')[0], g = (turn) => card('Gagaga Magician', { archetype: 'Gagaga', killedBy: { turn } });
  const why = (turn) => !!ownNeedsProblem(e, board({ graveyard: [g(turn)] }), spellCard('Gagagaback'), { turn: 3 });
  assert.deepEqual([why(3), why(2)], [false, true]);
});

test('Core Blast: down to as many cards as you control monsters', () => {
  const step = effectsOf('Core Blast')[0].steps[0], mine = board({ m: [card('A')] }), theirs = board({ m: [card('B'), card('C')], s: [trap('D')] });
  assert.equal(withCount(step, mine, [], 0, null, { theirs, turn: 3 }).pick.n, 2);
});

test('Dark Scorpion Combination: 400 for a direct attack, this turn only', () => {
  const go = (scorpionTurn) => applyRestrictions({ damageToDefender: 1400, damageToAttacker: 0, notes: [] }, card('Don Zaloog', { scorpionTurn }), null, { attackerBoard: board(), defenderBoard: board(), turn: 3 }).damageToDefender;
  assert.deepEqual([go(3), go(2)], [400, 1400]);
});

test("Excaliburn: the opponent can't target the monster it's equipped to", () => {
  const k = card('K'), own = board({ m: [k, card('Other')], s: [card('Noble Arms - Excaliburn', { type: 'Spell Card', race: 'Equip', equippedTo: { id: k.id, uid: k.uid } })] });
  const by = spellCard('Snatch Steal');
  assert.deepEqual([notTargetedBy(k, { by, own, foe: board() }), notTargetedBy(k, { by, own, foe: board(), byOwner: true }), notTargetedBy(slotOf({ hostBoard: own }, 2, 'hostBoard'), { by, own, foe: board() })], ['Noble Arms - Excaliburn', null, null]);
});

test('Noble Knights of the Round Table: the equip goes on the monster just Summoned', () => {
  const step = effectsOf('Noble Knights of the Round Table')[1].steps[1], k = card('K');
  const host = (mine) => withCount(step, mine, [{ side: 'mine', zone: 'hand', index: 0, card: { ...k, exists: false } }], 1, null, { theirs: board(), turn: 3 }).host.index;
  assert.deepEqual([host(board({ m: [card('A'), k] })), host(board({ m: [card('A')] }))], [2, -1]);
});
