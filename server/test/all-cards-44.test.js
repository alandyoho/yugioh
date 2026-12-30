// Round 44: Inzektor equips, a declared Level, a counted excavation and monsters that can only be some Materials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, candidates, boardNeedsProblem, ownNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { materialBlock } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';

let id = 43950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });

const slotOf = (r, i, b = 'hostBoard') => { const c = r[b].m1[i]; return c && c.card ? c.card : c; };

const lpBoth = (r) => { r.hostBoard.lifePoints ??= 8000; r.guestBoard.lifePoints ??= 8000; return r; };
const self = (c, zone = 'monsters') => ({ side: 'mine', zone, index: 1, card: c });
const count = (step, mine, picks = [], moved = 0, theirs = board(), me = null) => withCount(step, mine, picks, moved, null, { theirs, self: me, turn: 3 });

const last = (...cards) => cards.map((c, i) => ({ side: 'mine', zone: 'monsters', index: i + 1, card: c }));

test('Inzektor Hopper: equips an Inzektor, and leaves to let its monster attack directly', () => {
  const [equip, leave] = effectsOf('Inzektor Hopper');
  assert.deepEqual([equip.steps[0].do, equip.steps[0].pick.from], ['equipTo', ['hand', 'graveyard']]);
  assert.equal(!!ownNeedsProblem(leave, board(), card('Inzektor Hopper'), { turn: 3 }, board()), true);
  assert.deepEqual(leave.steps.map((s) => s.do), ['choose', 'move', 'attackDirect', 'turnLock']);
});

test('Neo-Spacian Marine Dolphin: only monsters no stronger than its own side, and its other name counts', () => {
  const step = effectsOf('Neo-Spacian Marine Dolphin')[0].steps[1], mine = board({ m: [card('A', { atk: 1600 })] });
  const f = withCount(step, mine, [], 1, null, { theirs: board(), turn: 3 }).pick.filter;
  assert.deepEqual([1600, 1700].map((atk) => matchesFilter(card('x', { atk }), f)), [true, false]);
  assert.equal(matchesFilter(card('Neo-Spacian Marine Dolphin'), { kind: 'monster', named: 'Neo-Spacian Aqua Dolphin' }), true);
});

test('Ally of Justice Decisive Armor: three choices, only against a face-up LIGHT monster', () => {
  const all = effectsOf('Ally of Justice Decisive Armor');
  assert.equal(all.length, 3);
  const why = (attribute) => !!boardNeedsProblem(all[0], board(), board({ m: [card('x', { attribute })] }), card('Ally of Justice Decisive Armor'));
  assert.deepEqual([why('LIGHT'), why('DARK')], [false, true]);
});

test('Sirenorca: a Level from 3 to 5, by choice', () => {
  const step = effectsOf('Sirenorca')[0].steps[1];
  assert.deepEqual([step.choose, step.chooseMin, step.optional], [5, 3, true]);
});

test('Vylon Disigma: only against the Attribute of a monster it wears', () => {
  const go = (attribute) => {
    const d = card('Vylon Disigma'), foe = card('Foe', { attribute, user: 'kaiba' });
    const worn = card('Worn', { attribute: 'FIRE', equipMonster: true, equippedTo: { side: 'mine', index: 1, id: d.id, uid: d.uid } });
    return damageStepOptions(room(board({ m: [d], s: [worn] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: { by: 'yugi', attackerId: d.id, attackerIndex: 1, attackerName: d.name, targetId: foe.id, targetIndex: 1, status: 'damageStep' } }), 'attacker').length;
  };
  assert.deepEqual([go('FIRE'), go('WATER')], [1, 0]);
});

test('Xyz Remora: what it Summons can only be Material for a WATER Xyz Monster', () => {
  const c = card('Fish', { onlyXyzFor: 'WATER' });
  assert.deepEqual(['WATER', 'FIRE'].map((attribute) => !!materialBlock(c, 'xyz', card('X', { attribute }))), [false, true]);
});

test('Trial of the Princesses: its monster destroyed a Level 5 or higher monster this turn', () => {
  const [pikeru, curran] = effectsOf('Trial of the Princesses');
  const host = card('White Magician Pikeru'), eq = spellCard('Trial of the Princesses', { equippedTo: { side: 'mine', index: 1, id: host.id, uid: host.uid } });
  const why = (e, level, turn) => !!ownNeedsProblem(e, board({ m: [host], s: [eq] }), eq, { turn: 3 }, board({ graveyard: [card('Dead', { level, killedBy: { id: host.id, uid: host.uid, turn } })] }));
  assert.deepEqual([why(pikeru, 5, 3), why(pikeru, 4, 3), why(pikeru, 5, 2), why(curran, 5, 3)], [false, true, true, true]);
});

test('Spellbook of Life: finds the monster it was only just equipped to', () => {
  const host = card('Summoner Monk'), was = spellCard('Spellbook of Life'), now = { ...was, equippedTo: { board: 'hostBoard', index: 1, id: host.id, uid: host.uid, bond: true } };
  const step = effectsOf('Spellbook of Life')[0].steps[3];
  assert.deepEqual(candidates({ mine: board({ m: [host], s: [now] }), theirs: board(), step, self: self(was, 'spelltraps') }).map((o) => o.card.name), ['Summoner Monk']);
});

test('Dark Scorpion Combination: goes by the names the card library uses', () => {
  const e = effectsOf('Dark Scorpion Combination')[0], names = ['Don Zaloog', 'Dark Scorpion - Cliff the Trap Remover', 'Dark Scorpion - Chick the Yellow', 'Dark Scorpion - Gorg the Strong', 'Dark Scorpion - Meanae the Thorn'];
  assert.equal(boardNeedsProblem(e, board({ m: names.map((n) => card(n)) }), board(), trap('Dark Scorpion Combination')), null);
});

test('World of Prophecy: its own Special Summon does not stop its effect, another one does', () => {
  const w = card('World of Prophecy', { desc: 'You cannot Special Summon other monsters during the turn you activate this effect.' });
  const snap = ({ name, type }) => ({ name, type }); // as duel.did keeps them
  const why = (...list) => lockProblems(room(board({ m: [w] }), board(), { did: { turn: 3, yugi: { specials: list.map(snap) } } }), 'yugi', { kind: 'activate', card: w }).length;
  assert.deepEqual([why(w), why(w, card('Other')), why(w, w)], [0, 1, 1]);
});
