import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 81950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
import { currentStats, battleStats } from '../shared/stats.js';
import { applyRestrictions } from '../shared/restrictions.js';
import { findBattleTricks, useBattleTrick } from '../shared/battle-tricks.js';
import { findTriggers } from '../shared/triggers.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null }) => applyStep({ mine, theirs, step: withCount(step, mine, picks, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });
const at = (c, index = 1) => ({ ...c, zone: 'monsters', index, card: c });
const attack = (a, t, more) => ({ by: 'yugi', attackerIndex: 1, attackerId: a.id, attackerUid: a.uid, targetIndex: 1, targetId: t.id, targetUid: t.uid, at: 9, status: 'declared', ...more });

test("Genom-Heritage takes an Xyz Monster's name, ATK and effect until the End Phase", () => {
  const king = real('Number 8: Heraldic King Genom-Heritage'), foe = K('Foe', real('Number 39: Utopia')); foe.user = 'kaiba';
  const e = read('Number 8: Heraldic King Genom-Heritage'); let mine = board({ m: [king] }), theirs = board({ m: [foe] });
  const picks = candidates({ mine, theirs, step: e.steps[0], self: at(king) });
  assert.equal(picks.length, 1);
  for (const step of e.steps.slice(1)) { const r = run(step, { mine, theirs, picks, self: at(M(mine)[0]) }); mine = r.mine; theirs = r.theirs; }
  const now = room(mine, theirs, { phase: 'main2' });
  assert.deepEqual([N(mine), currentStats(now, 'hostBoard', 1).atk, currentStats(now, 'guestBoard', 1).atk, !!M(theirs)[0].negated], [['Number 39: Utopia'], 2500, 0, true]);
  const later = go(go(now, (r) => { r.duel.phase = 'end'; }), (r) => { r.duel.turn = 4; r.duel.phase = 'draw'; r.duel.turnPlayer = 'kaiba'; });
  assert.deepEqual([N(later.hostBoard), currentStats(later, 'hostBoard', 1).atk, currentStats(later, 'guestBoard', 1).atk, !!M(later.guestBoard)[0].negated], [['Number 8: Heraldic King Genom-Heritage'], Number(king.atk), 2500, false]);
});
test('Disciple of the Forbidden Spell destroys what it attacks with a declared Attribute', () => {
  const monk = real('Disciple of the Forbidden Spell'), old = real('Disciple of the Forbidden Spell'), e = read('Disciple of the Forbidden Spell');
  const mine = board({ m: [monk], graveyard: [old] }), marked = run(e.steps[1], { mine, self: at(monk), declared: ['DARK', 'FIRE'] }).mine;
  assert.deepEqual(M(marked)[0].forbidden, ['DARK', 'FIRE']);
  const plain = { attackerDestroyed: true, targetDestroyed: false, damageToAttacker: 900, damageToDefender: 0 }, boards = { attackerBoard: marked, defenderBoard: board(), turn: 3 };
  const hit = applyRestrictions(plain, M(marked)[0], card('Foe', { attribute: 'DARK' }), boards);
  assert.deepEqual([hit.targetDestroyed, hit.attackerDestroyed, hit.damageToAttacker], [true, false, 0]);
  assert.equal(applyRestrictions(plain, M(marked)[0], card('Foe', { attribute: 'WATER' }), boards).targetDestroyed, false);
  assert.equal(applyRestrictions({ ...plain }, card('Foe', { attribute: 'DARK' }), M(marked)[0], boards).targetDestroyed, false);
  const ask = (graveyard) => { const before = room(board({ hand: [monk], graveyard }), board()); const after = go(before, (r) => { r.hostBoard.hand = []; r.hostBoard.m1[1] = { ...monk, summonedTurn: 3 }; }); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((x) => x.card.name === monk.name).length; };
  assert.deepEqual([ask([old]), ask([])], [1, 0]);
});
test('Cyber Shadow Gardna copies its attacker and is Set again in the End Phase', () => {
  const trap = K('Cyber Shadow Gardna', { ...real('Cyber Shadow Gardna'), user: 'kaiba' }), foe = card('Foe', { atk: 2300, def: 700 });
  const up = applyStep({ mine: board({ s: [trap] }), theirs: board(), step: read('Cyber Shadow Gardna').steps[0], picks: [], self: { ...trap, zone: 'spelltraps', index: 1, card: trap }, me: 'kaiba', opponent: 'yugi', turn: 3 }).mine;
  assert.deepEqual([N(up), M(up)[0].race, M(up)[0].atk], [['Cyber Shadow Gardna'], 'Machine', 0]);
  const before = room(board({ m: [foe] }), up, { phase: 'battle' });
  const hit = go(before, (r) => { r.duel.pendingAttack = attack(foe, M(up)[0]); });
  const s = currentStats(hit, 'guestBoard', 1);
  assert.deepEqual([s.atk, s.def], [2300, 700]);
  const end = go({ ...hit, duel: { ...hit.duel, pendingAttack: null, phase: 'main2' } }, (r) => { r.duel.phase = 'end'; });
  const [back] = S(end.guestBoard);
  assert.deepEqual([N(end.guestBoard), back.name, back.set, back.type, back.setTurn, back.originalAtk], [[], 'Cyber Shadow Gardna', true, 'Trap Card', 3, undefined]);
});
test('Forbidden Scripture: only the original ATK and DEF count, and nothing else on the field does', () => {
  const wall = K('Marshmallon', real('Marshmallon')); wall.user = 'kaiba';
  const mine = real('Dark Magician', { gained: { atk: 500, def: 0 } }), book = real('Forbidden Scripture');
  const r = room(board({ m: [mine], hand: [book] }), board({ m: [wall] }), { phase: 'battle', pendingAttack: attack(mine, wall, { status: 'damageStep' }) });
  const [option] = findBattleTricks(r, 'attacker').filter((o) => o.card.name === 'Forbidden Scripture');
  assert.equal(option.from, 'hand');
  const used = useBattleTrick(r, 'attacker', option, 'yugi');
  assert.deepEqual([used.board.hand.length, used.board.graveyard.map((c) => c.name), used.boosts], [0, ['Forbidden Scripture'], []]);
  const battle = (modifiers) => { const n = { ...r, duel: { ...r.duel, pendingAttack: { ...r.duel.pendingAttack, modifiers } } }; const b = battleStats(n, { attackerBoard: 'hostBoard', defenderBoard: 'guestBoard', attackerIndex: 1, targetIndex: 1 });
    return [b.attacker.atk, applyRestrictions({ attackerDestroyed: false, targetDestroyed: true, damageToAttacker: 0, damageToDefender: 100 }, b.attacker, b.target, { attackerBoard: n.hostBoard, defenderBoard: n.guestBoard, turn: 3 }).targetDestroyed]; };
  assert.deepEqual([battle({}), battle(used.writes['duel.pendingAttack.modifiers'])], [[3000, false], [2500, true]]);
});
test("Tyrant's Tantrum asks the other player for a Spell from their Deck, once for each Spell", () => {
  const trap = K("Tyrant's Tantrum", { ...real("Tyrant's Tantrum"), user: 'kaiba' }), pot = real('Pot of Greed');
  const before = room(board({ hand: [pot] }), board({ s: [trap] })), after = go(before, (r) => { r.hostBoard.hand = []; r.hostBoard.st[1] = pot; });
  assert.equal(after.hostBoard.lifePoints, 8000);
  const asked = (b, a, me, side) => findTriggers(b, a, { me, board: side }).filter((x) => x.card.name === "Tyrant's Tantrum" && x.effect.trigger === 'followUp');
  const [t] = asked(before, after, 'yugi', 'hostBoard');
  assert.deepEqual([t.effect.steps[0].pick.from, t.effect.steps[0].pick.filter.kind], [['deck'], 'spell']);
  assert.equal(asked(before, after, 'kaiba', 'guestBoard').length, 0);
  assert.equal(go(after, (r) => { r.hostBoard.lifePoints = 7000; }).duel.followUps.length, 1);
  const own = room(board(), board({ s: [trap], hand: [K('Pot', real('Pot of Greed'))] }), { turnPlayer: 'kaiba' });
  assert.equal((go(own, (r) => { r.guestBoard.st[2] = { ...r.guestBoard.hand[0], user: 'kaiba' }; r.guestBoard.hand = []; }, 'kaiba').duel.followUps || []).length, 0);
  assert.equal(read("Tyrant's Tantrum").steps[0].pick.n, 2);
});
test('Escalation of the Monarchs is for the other player\'s Main and Battle Phases', () => {
  const e = read('Escalation of the Monarchs');
  assert.deepEqual([e.steps[0].do, e.timing.turn, e.timing.phases], ['tributeNow', 'theirs', ['main1', 'main2', 'battle']]);
});
