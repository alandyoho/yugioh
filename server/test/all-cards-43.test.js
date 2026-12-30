// Round 43: borrowed Equips, counters to pay with, a declared Type, and one monster attacking everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, boardNeedsProblem, ownNeedsProblem } from '../shared/card-actions.js';
import { attacksAllowed } from '../shared/restrictions.js';
import { attackLockOf } from '../shared/simple-rules.js';
import { lockProblems } from '../shared/turn-locks.js';

let id = 42950;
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







const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));

test('Swords at Dawn: the equip goes on the chosen monster, on either side', () => {
  const e = effectsOf('Swords at Dawn')[0], sword = card('Sword', { type: 'Spell Card', race: 'Equip' }), foe = card('Foe', { user: 'kaiba' });
  const mine = board({ graveyard: [sword] }), theirs = board({ m: [foe] });
  const step = withCount(e.steps[1], mine, [{ side: 'theirs', zone: 'monsters', index: 1, card: foe }], 0, null, { theirs, turn: 3 });
  const out = run(step, mine, theirs, [{ side: 'mine', zone: 'graveyard', index: 0, card: sword }]);
  const on = out.mine.st.map((z) => (z && z.card) || z).find((c) => c && c.exists);
  assert.deepEqual([on.name, on.equippedTo.index, on.equippedTo.uid], ['Sword', 1, foe.uid]);
});

test('Dark Catapulter: banishes as many as its counters', () => {
  const c = card('Dark Catapulter', { counters: 3 }), step = effectsOf('Dark Catapulter')[1].steps[0], mine = board({ m: [c] });
  assert.equal(withCount(step, mine, [], 0, null, { theirs: board(), self: self(c), turn: 3 }).pick.n, 3);
});

test('Card of Sacrifice: 2 or more attackers, together weaker than their weakest', () => {
  const e = effectsOf('Card of Sacrifice')[0], m = (atk, more) => card('m', { atk, ...more });
  const why = (mine, theirs) => !!boardNeedsProblem(e, board({ m: mine }), board({ m: theirs }), trap('Card of Sacrifice'));
  assert.deepEqual([why([m(500), m(600)], [m(1200), m(3000)]), why([m(500), m(700)], [m(1200)]), why([m(500)], [m(3000)]), why([m(500), m(600, { defensePosition: true })], [m(3000)])], [false, true, true, true]);
});

test('Human-Wave Tactics: counts small Normal Monsters destroyed by battle this turn', () => {
  const e = effectsOf('Human-Wave Tactics')[0], n = (level, turn) => card('n', { type: 'Normal Monster', frameType: 'normal', level, killedBy: { turn } });
  const mine = board({ graveyard: [n(2, 3), n(1, 3), n(2, 2), n(4, 3)] });
  assert.equal(withCount(e.steps[0], mine, [], 0, null, { theirs: board(), turn: 3 }).pick.n, 2);
  assert.deepEqual([mine, board({ graveyard: [n(2, 2)] })].map((b) => !!ownNeedsProblem(e, b, trap('Human-Wave Tactics'), { turn: 3 })), [false, true]);
});

test('Hammer Bounzer: only while you have no Spells or Traps', () => {
  const b = card('Hammer Bounzer');
  assert.deepEqual([attackLockOf(b, board({ m: [b] }), board()), attackLockOf(b, board({ m: [b], s: [trap('T')] }), board())], ['spelltrap', null]);
});

test('Single Purchase: 3 cards and no monsters; then only that name', () => {
  const e = effectsOf('Single Purchase')[0], hand = (...cards) => !!boardNeedsProblem(e, board({ hand: cards }), board(), spellCard('Single Purchase'));
  const t = () => trap('T');
  assert.deepEqual([hand(t(), t(), t()), hand(t(), t()), hand(t(), t(), t(), card('M'))], [false, true, true]);
  const duel = { turn: 3, turnPlayer: 'yugi', locks: [{ by: 'yugi', turn: 3, kind: 'onlySummonNamed', names: ['Kuriboh'], source: 'Single Purchase' }] };
  const why = (name) => lockProblems({ ...room(board(), board()), duel }, 'yugi', { kind: 'normal', card: card(name) }).length;
  assert.deepEqual([why('Kuriboh'), why('Sangan')], [0, 1]);
});

test('Diffusion Wave-Motion: attacks everything, this turn only', () => {
  assert.deepEqual([3, 2].map((waveTurn) => attacksAllowed(card('DM', { waveTurn }), { turn: 3 })), [5, 1]);
});

test('Super-Transformation: Levels up to both together', () => {
  const step = effectsOf('Ninjitsu Art of Super-Transformation')[0].steps[2];
  assert.equal(withCount(step, board(), last(card('N', { level: 4 }), card('F', { level: 3 })), 2, null, { theirs: board(), turn: 3 }).pick.filter.levelMax, 7);
});
