// Round 39: Unions and equips from the other side, declared Types, webs and mirrors.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep, usedAlready } from '../shared/card-actions.js';
import { attackProblems, applyRestrictions } from '../shared/restrictions.js';
import { fieldRuleProblems } from '../shared/field-rules.js';
import { applyTopRules } from '../shared/top-rules.js';
import { findTriggers } from '../shared/triggers.js';

let id = 38950;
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



const names = (list) => list.map((x) => x.card.name);

test('Needle Soldier, Dragunity Angusticlavii: piercing', () => {
  const wall = card('Wall', { defensePosition: true, def: 500 });
  const dmg = (a, s = []) => applyRestrictions({ defending: true, attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 }, a, wall, { attackerBoard: board({ m: [a], s }), defenderBoard: board({ m: [wall] }), turn: 3 }).damageToDefender;
  assert.equal(dmg(card('S', { type: 'Synchro Monster', materialsUsed: [{ name: 'Needle Soldier' }] })), 1000);
  assert.equal(dmg(card('S', { type: 'Synchro Monster', materialsUsed: [{ name: 'Other' }] })), 0);
  const a = card('Dragunity Angusticlavii');
  const worn = (race) => card('Dragunity Phalanx', { race, equipMonster: true, equippedTo: { id: a.id, uid: a.uid } });
  assert.deepEqual([dmg(a), dmg(a, [worn('Dragon')]), dmg(a, [worn('Winged Beast')])], [0, 1000, 0]);
});

test("Shien's Advisor: the declared Type can't attack or be Special Summoned", () => {
  const adv = card("Shien's Advisor", { declared: { race: 'Dragon' }, user: 'kaiba', desc: 'monsters with the declared Monster Type cannot declare an attack or be Special Summoned.' });
  const why = (race, a = adv) => attackProblems({ attacker: card('A', { race }), target: a, mine: board(), theirs: board({ m: [a] }), duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi' } }).filter((p) => /Advisor/.test(p)).length;
  assert.deepEqual([why('Dragon'), why('Fiend'), why('Dragon', { ...adv, negated: true })], [1, 0, 0]);
  const special = (race, kind = 'special') => fieldRuleProblems(room(board(), board({ m: [adv] })), 'yugi', { kind, card: card('B', { race }) }).filter((p) => /Advisor/.test(p)).length;
  assert.deepEqual([special('Dragon'), special('Fiend'), special('Dragon', 'normal')], [1, 0, 0]);
});

test('Spider Web, Judgment of the Desert: positions that stay', () => {
  const a = card('A'), d = card('D', { user: 'kaiba' }), web = spellCard('Spider Web', { race: 'Field' });
  const pendingAttack = { by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: d.id, targetUid: d.uid, status: 'declared' };
  const before = lpBoth(room(board({ m: [a], s: [web] }), board({ m: [d] }), { phase: 'battle', pendingAttack }));
  const after = applyTopRules(before, { ...before, duel: { ...before.duel, pendingAttack: null } });
  assert.deepEqual([slotOf(after, 1).defensePosition, slotOf(after, 1).webTurn, !!slotOf(after, 1, 'guestBoard').defensePosition], [true, 5, false]);
  const noWeb = applyTopRules(after, { ...after, hostBoard: { ...after.hostBoard, st: board().st } });
  assert.equal(slotOf(noWeb, 1).webTurn, undefined);
  const down = card('Down', { set: true, defensePosition: true }), judge = trap('Judgment of the Desert');
  const r0 = lpBoth(room(board({ m: [down], s: [judge] }), board()));
  const r1 = applyTopRules(r0, { ...r0, hostBoard: { ...r0.hostBoard, m1: board({ m: [{ ...down, set: false, defensePosition: false }] }).m1 } });
  assert.equal(slotOf(r1, 1).noPosition, 'desert');
  const r2 = applyTopRules(r1, { ...r1, hostBoard: { ...r1.hostBoard, st: board().st } });
  assert.equal(slotOf(r2, 1).noPosition, undefined);
});

test('Dragunity Javelin: only when it was a face-up monster', () => {
  const host = card('Dragunity Host', { race: 'Winged Beast' });
  const go = (from) => {
    const j = card('Dragunity Javelin', { race: 'Dragon' });
    const before = lpBoth(room(board(from === 'm' ? { m: [host, j] } : { m: [host], s: [{ ...j, equipMonster: true, equippedTo: { id: host.id, uid: host.uid } }] }), board()));
    const after = { ...before, hostBoard: { ...board({ m: [host] }), lifePoints: 8000, graveyard: [{ ...j, exists: false, destroyedTurn: 3 }] } };
    return names(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }));
  };
  assert.deepEqual([go('m'), go('s')], [['Dragunity Javelin'], []]);
});

test('Xyz Revenge Shuffle: offered when a face-up Xyz Monster of yours is attacked', () => {
  const xyz = card('My Xyz', { type: 'XYZ Monster', frameType: 'xyz' }), foe = card('Foe', { user: 'kaiba' });
  const gy = card('Old Xyz', { type: 'XYZ Monster', frameType: 'xyz', exists: false });
  const go = (target) => {
    const before = lpBoth(room(board({ m: [target], s: [trap('Xyz Revenge Shuffle', { set: true, setTurn: 1 })], graveyard: [gy] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }));
    const after = { ...before, duel: { ...before.duel, pendingAttack: { by: 'kaiba', at: 1, attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: target.id, targetUid: target.uid, status: 'declared' } } };
    return names(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }));
  };
  assert.deepEqual([go(xyz), go(card('Plain'))], [['Xyz Revenge Shuffle'], []]);
});

test('Enlightenment: offered when a Spellcaster of yours destroys a monster', () => {
  const go = (race) => {
    const a = card('A', { race }), foe = card('Foe', { user: 'kaiba' });
    const before = lpBoth(room(board({ m: [a], s: [trap('Enlightenment', { set: true, setTurn: 1 })] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: { by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: foe.id, targetUid: foe.uid, status: 'declared' } }));
    const after = { ...before, guestBoard: { ...board(), lifePoints: 8000, graveyard: [{ ...foe, exists: false }] }, duel: { ...before.duel, pendingAttack: null } };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).map((t) => [t.card.name, t.self.battled && t.self.battled.index]);
  };
  assert.deepEqual([go('Spellcaster'), go('Warrior')], [[['Enlightenment', 1]], []]);
});

test('Perditious Puppeteer, D.D. Guide, Union Rider', () => {
  const taken = card('Kuriboh', { puppetTurn: 3 });
  assert.equal(usedAlready({ turn: 3 }, 'yugi', taken, { from: ['monsters'] }), true);
  assert.equal(!!usedAlready({ turn: 4 }, 'yugi', taken, { from: ['monsters'] }), false);
  const guide = effectsOf('D.D. Guide')[1].steps[0].step;
  assert.deepEqual(names(candidates({ mine: board(), theirs: board({ graveyard: [card('Lost', { exists: false })] }), step: guide })), ['Lost']);
  const rider = card('Union Rider');
  const step = effectsOf('Union Rider')[0].steps[0], union = card('U', { typeline: ['Machine', 'Union', 'Effect'], type: 'Union Effect Monster', user: 'kaiba' });
  assert.deepEqual(names(candidates({ mine: board({ m: [rider] }), theirs: board({ m: [union, card('N')] }), step, self: self(rider) })), ['U']);
});

test('A monster you were given or took: its effects are yours to use', () => {
  const guide = (more) => card('D.D. Guide', { user: 'kaiba', ...more });
  const go = (c) => {
    const before = lpBoth(room(board({ m: [c], graveyard: [card('Lost', { exists: false })] }), board()));
    return names(findTriggers(before, { ...before, duel: { ...before.duel, phase: 'end' } }, { me: 'yugi', board: 'hostBoard' }));
  };
  assert.deepEqual([go(guide({ controlTaken: true })), go(guide({}))], [['D.D. Guide'], []]);
});

test('Variable Form, Snowman Creator', () => {
  const a = card('Inzektor A'), b = card('Inzektor B'), form = trap('Variable Form');
  const mine = board({ m: [a, b], s: [form] });
  const step = withCount(effectsOf('Variable Form')[0].steps[1], mine, [{ side: 'mine', zone: 'monsters', index: 1, card: a }], 1, null, { theirs: board(), turn: 3 });
  const r = run(step, mine, board(), [{ side: 'mine', zone: 'monsters', index: 2, card: b }], { self: { ...self(form, 'spelltraps'), id: form.id, uid: form.uid } });
  const worn = r.mine.st.map((z) => (z.card ? z.card : z)).find((c) => c.name === 'Inzektor B');
  assert.deepEqual([r.moved, worn.equippedTo.uid, worn.equippedTo.index], [1, a.uid, 1]);
  const water = (n) => board({ m: Array.from({ length: n }, (_, i) => card(`W${i}`, { attribute: 'WATER' })) });
  assert.equal(count(effectsOf('Snowman Creator')[0].steps[0], water(4)).n, 4);
});
