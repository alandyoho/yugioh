// Round 52: monsters Summoned with fewer Tributes, cards that follow one chosen monster, answers to an attack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, countOf, ownNeedsProblem } from '../shared/card-actions.js';
import { attackProblems, tributeBlock, applyRestrictions } from '../shared/restrictions.js';
import { fewerTributes, lastingLockProblems } from '../shared/lasting-rules.js';
import { applyModifiers, battleModWrite } from '../shared/attack-responses.js';
import { battleStats, currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTopRules } from '../shared/top-rules.js';
let id = 51950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;

const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });



const at = (r, i) => { const c = r.hostBoard.m1[i]; return c.card || c; };
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const phaseOf = (mine, theirs, name, duel = {}) => {
  const before = room(mine, theirs, { phase: 'main2', ...duel });
  return findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.steps[0].to || t.effect.steps[0].do);
};

const spellNamed = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Continuous', atk: null, ...more });
const foeCard = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const attackBy = (by, a, t, more = {}) => ({ by, attackerId: a.id, attackerIndex: 1, attackerName: a.name, targetId: t ? t.id : null, targetIndex: t ? 1 : null, status: 'declared', ...more });
const inBattle = (more) => ({ phase: 'battle', turnPlayer: 'kaiba', ...more });
const declared = (mine, foe, target, name) => findTriggers(room(mine, board({ m: [foe] }), inBattle()), room(mine, board({ m: [foe] }), inBattle({ pendingAttack: attackBy('kaiba', foe, target) })), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name);

test('Dododo Warrior and Behemoth: fewer Tributes, and a lower original ATK', () => {
  const fits = (name, tributes) => effectsOf(name).map((e) => !ownNeedsProblem(e, board(), card(name, { summonedTurn: 3, tributes }), { turn: 3 }, board()));
  const a = { name: 'A', type: 'Effect Monster' };
  assert.deepEqual([fits('Dododo Warrior', []), fits('Dododo Warrior', [a]), fits('Behemoth the King of All Animals', [a]), fits('Behemoth the King of All Animals', [a, a])], [[true], [false], [true, true, false], [false, false, true]]);
  assert.equal(fewerTributes(room(board(), board()), { desc: 'This card can be Normal Summoned or Set with 1 Tribute. In that case, the original ATK of this card becomes 2000.' }), 1);
});

test("Dododo Warrior: nothing in the defender's graveyard works while it attacks", () => {
  const d = card('Dododo Warrior'), r = room(board({ m: [d] }), board(), { phase: 'battle', pendingAttack: attackBy('yugi', d, null) });
  assert.deepEqual([['kaiba', 'graveyard'], ['yugi', 'graveyard'], ['kaiba', 'hand']].map(([u, zone]) => lastingLockProblems(r, u, { kind: 'activate', zone, card: foeCard('X') }).length), [1, 0, 0]);
});

test('Future Glow, Impenetrable Formation, Power Frame and Excelion change ATK or DEF', () => {
  const p = card('P', { race: 'Psychic' }), f = card('F'), w = card('W', { defensePosition: true });
  assert.deepEqual([1, 2].map((i) => currentStats(room(board({ m: [p, f], s: [spellNamed('Future Glow', { glowLevel: 4 })] }), board()), 'hostBoard', i).atk - p.atk), [800, 0]);
  const wall = (other) => currentStats(room(board({ m: [w, ...other], s: [spellNamed('Impenetrable Formation', { wallOf: w.uid })] }), board()), 'hostBoard', 1).def - w.def;
  assert.deepEqual([wall([]), wall([card('G', { defensePosition: true })]), wall([card('G')])], [0, 700, 0]);
  const frame = spellNamed('Power Frame', { type: 'Trap Card', frameGap: 900, equippedTo: { board: 'hostBoard', index: 1, id: f.id, uid: f.uid } });
  assert.equal(currentStats(room(board({ m: [f], s: [frame] }), board()), 'hostBoard', 1).atk - f.atk, 900);
  assert.equal(currentStats(room(board({ m: [card('Divine Dragon - Excelion', { excelAtk: true })] }), board()), 'hostBoard', 1).atk - f.atk, 1000);
});

test('Impenetrable Formation and the Mirage Tokens are destroyed once their monster is gone', () => {
  const w = card('W'), s = spellNamed('Impenetrable Formation', { wallOf: w.uid }), tok = card('Umbral Horror Mirage Token', { isToken: true, type: 'Token Monster', keysOf: w.uid });
  const go = (m) => { const r = applyTopRules(room(board({ m: [w, tok], s: [s] }), board()), room(board({ m, s: [s] }), board()), 'yugi'); return [r.hostBoard.graveyard.length, r.hostBoard.m1.filter((z) => { const c = (z && z.card) || z; return c && c.exists; }).length]; };
  assert.deepEqual([go([w, tok]), go([null, tok])], [[0, 2], [1, 0]]);
  assert.deepEqual([!!tributeBlock(tok, 'summon', card('Big')), !!tributeBlock(tok, 'effect')], [false, true]);
  assert.ok(attackProblems({ attacker: tok, target: null, mine: board({ m: [tok] }), theirs: board(), duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi' } }).some((x) => /directly/.test(x)));
});

test('Corrupted Keys gives its Tokens the ATK the Xyz Monster has now', () => {
  const x = card('X', { type: 'XYZ Monster', frameType: 'xyz', atk: 2000, gained: { atk: 500, def: 0 } });
  const step = withCount(effectsOf('Corrupted Keys')[0].steps[1], board({ m: [x] }), [{ side: 'mine', zone: 'monsters', index: 1, card: x }], 1, null, { theirs: board(), turn: 3 });
  assert.deepEqual([step.token.atk, step.keysOf], [2500, x.uid]);
});

test('Power Frame, Heroic Advance, Cross Counter and Cyber Ogre answer the right attacks', () => {
  const weak = card('Heroic Challenger', { atk: 1000, def: 500 }), foe = foeCard('F', { atk: 1500 }), tiny = foeCard('T', { atk: 900 });
  const trap = (name) => spellNamed(name, { type: 'Trap Card', set: true, setTurn: 1 });
  const n = (name, own, by) => declared(board({ m: [own, card('Heroic B', { level: 4 })], s: [trap(name)] }), by, own, name).length;
  assert.deepEqual([n('Power Frame', weak, foe), n('Power Frame', weak, tiny), n('Heroic Advance', weak, foe)], [1, 0, 1]);
  const wall = card('Wall', { atk: 0, def: 2000, defensePosition: true });
  assert.deepEqual([n('Cross Counter', wall, foe), n('Cross Counter', { ...wall, defensePosition: false }, foe)], [1, 0]);
  const at = declared(board({ m: [weak], s: [trap('Power Frame')] }), foe, weak, 'Power Frame')[0].self.battled;
  assert.equal(withCount(effectsOf('Power Frame')[0].steps[3], board(), [], 0, null, { theirs: board(), self: { battled: at }, turn: 3 }).set.frameGap, 500);
  const ogre = card('Cyber Ogre');
  assert.deepEqual([ogre, card('Other')].map((t) => declared(board({ m: [t], hand: [off(card('Cyber Ogre'))] }), foe, t, 'Cyber Ogre').length), [1, 0]);
});

test('Cross Counter and Heroic Advance change the battle', () => {
  const pend = { duel: { pendingAttack: { by: 'kaiba' } } }, mods = (mod) => battleModWrite(pend.duel, mod, 'yugi')['duel.pendingAttack.modifiers'];
  assert.deepEqual((({ damageToAttacker, attackerDestroyed }) => [damageToAttacker, attackerDestroyed])(applyModifiers({ damageToAttacker: 500, attackerDestroyed: false }, mods('crossCounter'))), [1000, true]);
  const both = applyModifiers({ attackerDestroyed: true, targetDestroyed: true }, mods('bothSafe'));
  assert.equal(both.targetDestroyed, false);
  assert.equal(both.attackerDestroyed, false);
});

test('Gaia Plate halves what battles it; Ebon Arrow pierces', () => {
  const g = card('Gaia Plate the Earth Giant', { atk: 2800, def: 1000 }), f = foeCard('F', { atk: 3000, def: 2000 });
  const r = battleStats(room(board({ m: [g] }), board({ m: [f] })), { attackerBoard: 'guestBoard', attackerIndex: 1, defenderBoard: 'hostBoard', targetIndex: 1 });
  assert.deepEqual([r.attacker.atk, r.target.atk], [1500, 2800]);
  const e = card('E', { atk: 2000, pierceTurn: 3 }), d = foeCard('D', { def: 500, defensePosition: true });
  const hit = (a) => applyRestrictions({ defending: true, attackerDestroyed: false, targetDestroyed: true, damageToAttacker: 0, damageToDefender: 0, notes: [] }, a, d, { attackerBoard: board({ m: [a] }), defenderBoard: board({ m: [d] }), turn: 3 }).damageToDefender;
  assert.deepEqual([hit(e), hit({ ...e, pierceTurn: 2 })], [1500, 0]);
});

test('After a battle: Ebon Arrow, Excelion, Staplen and the boosts that end', () => {
  const fight = (own, foe, ownStays) => { const pendingAttack = attackBy('yugi', own, foe, { status: 'damageStep' }), on = { phase: 'battle' }; return applyTopRules(room(board({ m: [own] }), board({ m: [foe] }), { ...on, pendingAttack }), room(ownStays ? board({ m: [own] }) : board({ graveyard: [off(own)] }), ownStays ? board({ graveyard: [off(foe)] }) : board({ m: [foe] }), on), 'yugi'); };
  const foe = foeCard('F', { atk: 1200, def: 700 });
  assert.equal(fight(card('E', { ebonTurn: 3 }), foe, true).guestBoard.lifePoints, 8000 - 700);
  assert.equal(fight(card('Divine Dragon - Excelion', { excelBurn: true }), foe, true).guestBoard.lifePoints, 8000 - 1200);
  assert.equal(currentStats(fight(card('Morphtronic Staplen'), foe, false), 'guestBoard', 1).atk, 900);
  const w = card('W', { gained: { atk: 2500, def: 500 }, gauntlets: 1, ogres: 1 }), after = fight(w, foe, true);
  assert.deepEqual([currentStats(after, 'hostBoard', 1).atk - w.atk, at(after, 1).gauntlets], [0, undefined]);
});

test('Blockman: a Token for each of your turns it was face-up', () => {
  const step = effectsOf('Blockman')[0].steps[1], n = (from, turn, myTurn) => countOf(withCount(step, board(), [], 0, null, { theirs: board(), self: { card: card('Blockman', { summonedTurn: from }) }, turn, myTurn }).upToCount, {});
  assert.deepEqual([n(3, 3, true), n(3, 5, true), n(3, 6, false), n(4, 5, true)], [1, 2, 2, 1]);
});

test('Alien Skull goes to the other field with an A-Counter; Gaia Plate comes for 2 Rock monsters', () => {
  const s = off(card('Alien Skull')), r = applyStep({ mine: board({ hand: [s] }), theirs: board(), me: 'yugi', opponent: 'kaiba', turn: 3, step: effectsOf('Alien Skull')[0].steps[1], picks: [{ side: 'mine', zone: 'hand', index: 0, card: s }], position: 'attack' });
  const c = r.theirs.m1.map((z) => (z && z.card) || z).find((x) => x && x.exists);
  assert.deepEqual([c.name, c.counters, c.aCounter], ['Alien Skull', 1, true]);
  assert.equal(effectsOf('Gaia Plate the Earth Giant')[0].steps[0].pick.n, 2);
  assert.equal(GONE.exists, false);
});
