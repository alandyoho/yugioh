// Round 40: Relay Soul, The Wicked Avatar, Nimbusman, Invader "A", Mistral and Chow Len.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, candidates, boardNeedsProblem, turnNeedsProblem } from '../shared/card-actions.js';
import { applyTopRules, topWinners } from '../shared/top-rules.js';
import { currentStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { applyTurnRecord } from '../shared/turn-locks.js';

let id = 39950;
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




const hit = (r, b, n) => ({ ...r, [b]: { ...r[b], lifePoints: r[b].lifePoints - n } });

test('Relay Soul: no damage while its monster is up; the other player wins when it leaves', () => {
  const m = card('Kept', { relaySoul: true });
  const r = lpBoth(room(board({ m: [m] }), board(), { turnPlayer: 'kaiba' }));
  assert.equal(applyTopRules(r, hit(r, 'hostBoard', 800), 'kaiba').hostBoard.lifePoints, 8000);
  assert.equal(applyTopRules(r, hit(r, 'hostBoard', 800), 'yugi').hostBoard.lifePoints, 7200); // his own payment
  assert.deepEqual(topWinners(r), []);
  const gone = applyTopRules(r, { ...r, hostBoard: { ...r.hostBoard, m1: board().m1, graveyard: [{ ...m, exists: false }] } }, 'kaiba');
  assert.deepEqual(topWinners(gone), ['kaiba']);
});

test('The Wicked Avatar, Cloudian - Nimbusman: their ATK', () => {
  const a = card('The Wicked Avatar', { atk: -1, def: -1 });
  const at = (mine, foe) => { const s = currentStats(room(board({ m: mine }), board({ m: foe })), 'hostBoard', 1); return [s.atk, s.def]; };
  assert.deepEqual(at([a], []), [100, 100]);
  assert.deepEqual(at([a, card('X', { atk: 1200 })], [card('Y', { atk: 3000, user: 'kaiba' }), card('Z', { atk: 4000, set: true, user: 'kaiba' })]), [3100, 3100]);
  assert.deepEqual(at([a], [card('The Wicked Avatar', { atk: -1, user: 'kaiba' })]), [100, 100]);
  const n = card('Cloudian - Nimbusman', { atk: 1000, counters: 2, counterKind: 'Fog' });
  assert.equal(at([n], [])[0], 2000);
});

test('Nimbusman: a Fog Counter for each WATER monster Tributed', () => {
  const n = card('Cloudian - Nimbusman', { tributes: [{ attribute: 'WATER' }, { attribute: 'WATER' }, { attribute: 'FIRE' }] });
  const mine = board({ m: [n] });
  assert.equal(withCount(effectsOf('Cloudian - Nimbusman')[0].steps[0], mine, [], 0, null, { theirs: board(), self: self(n), turn: 3 }).n, 2);
});

test('Mistral: only the next battle damage this turn', () => {
  const base = lpBoth(room(board({ m: [card('Mine')] }), board({ m: [card('Foe', { user: 'kaiba' })] }), { phase: 'battle', turnPlayer: 'kaiba', locks: [{ by: 'yugi', turn: 3, kind: 'nextBattleZero', source: 'Blackwing - Mistral the Silver Shield' }] }));
  const foe = slotOf(base, 1, 'guestBoard'), mine = slotOf(base, 1);
  const pendingAttack = { by: 'kaiba', at: 1, attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: mine.id, targetUid: mine.uid, status: 'declared' };
  const before = { ...base, duel: { ...base.duel, pendingAttack } };
  const after = applyTopRules(before, hit({ ...before, duel: { ...before.duel, pendingAttack: null } }, 'hostBoard', 700), 'kaiba');
  assert.deepEqual([after.hostBoard.lifePoints, after.duel.locks.length], [8000, 0]);
});

test('Interplanetary Invader "A": takes what attacked it when the Battle Phase ends', () => {
  const go = (more) => {
    const inv = card('Interplanetary Invader "A"', { user: 'kaiba', ...more }), a = card('Raider');
    const pendingAttack = { by: 'yugi', at: 1, attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: inv.id, targetUid: inv.uid, status: 'declared' };
    const before = lpBoth(room(board({ m: [a] }), board({ m: [inv] }), { phase: 'battle', pendingAttack }));
    const fought = applyTopRules(before, { ...before, duel: { ...before.duel, pendingAttack: null } }, 'yugi');
    const end = applyTopRules(fought, { ...fought, duel: { ...fought.duel, phase: 'main2' } }, 'yugi');
    return ['hostBoard', 'guestBoard'].map((b) => end[b].m1.map((z) => (z.card ? z.card : z)).filter((c) => c.exists).map((c) => c.name));
  };
  assert.deepEqual(go({}), [[], ['Interplanetary Invader "A"', 'Raider']]);
  assert.deepEqual(go({ defensePosition: true }), [['Raider'], ['Interplanetary Invader "A"']]);
});

test('Branch!: a material of the Fusion Monster that was destroyed', () => {
  const a = card('Mat A', { exists: false }), b = card('Mat B', { exists: false }), other = card('Other', { exists: false });
  const fusion = card('My Fusion', { type: 'Fusion Monster', frameType: 'fusion', materialsUsed: [a, b].map((x) => ({ id: x.id, uid: x.uid, name: x.name })) });
  const go = (more) => {
    const branch = spellCard('Branch!', { race: 'Continuous' }), gone = { ...fusion, ...more };
    const before = lpBoth(room(board({ m: [gone], s: [branch], graveyard: [a, b, other] }), board({ m: [card('Foe', { user: 'kaiba' })] }), { turnPlayer: 'kaiba' }));
    const after = { ...before, hostBoard: { ...board({ s: [branch], graveyard: [a, b, other, { ...gone, exists: false, destroyedTurn: 3 }] }), lifePoints: 8000 } };
    const t = findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === 'Branch!');
    return t.map((x) => candidates({ mine: after.hostBoard, theirs: after.guestBoard, self: x.self, step: withCount(x.effect.steps[0], after.hostBoard, [], 0, null, { theirs: after.guestBoard, self: x.self, turn: 3 }) }).map((c) => c.card.name));
  };
  assert.deepEqual(go({}), [['Mat A', 'Mat B']]);
  assert.deepEqual(go({ type: 'Effect Monster', frameType: 'effect' }), []);
});

test('Chronomaly Aztec Mask Golem, D.D. Unicorn Knight: when they can be Summoned', () => {
  const golem = card('Chronomaly Aztec Mask Golem', { exists: false }), e = effectsOf(golem.name)[0];
  const spell = spellCard('Chronomaly Technology');
  const before = lpBoth(room(board({ hand: [golem, spell] }), board()));
  assert.match(turnNeedsProblem(e, before.duel, 'yugi', golem), /Chronomaly/);
  const played = applyTurnRecord(before, { ...before, hostBoard: { ...before.hostBoard, hand: [golem], st: board({ s: [spell] }).st } });
  assert.equal(turnNeedsProblem(e, played.duel, 'yugi', golem), null);
  const knight = effectsOf('D.D. Unicorn Knight')[0], foe = board({ m: [card('F', { user: 'kaiba' })] });
  const why = (m, theirs) => !!boardNeedsProblem(knight, board({ m }), theirs, card('D.D. Unicorn Knight'));
  assert.deepEqual([why([card('T', { type: 'Tuner Monster', typeline: ['Warrior', 'Tuner'] })], foe), why([card('N')], foe), why([card('T', { type: 'Tuner Monster', typeline: ['Warrior', 'Tuner'] })], board())], [false, true, true]);
  assert.ok(turnNeedsProblem(knight, { turn: 3, normalSummon: { by: 'yugi', turn: 3, name: 'X' } }, 'yugi', golem));
});
