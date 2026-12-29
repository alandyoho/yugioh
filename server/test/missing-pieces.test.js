// Chain Links, blocked zones, forced attacks and counters (blocked-zones.js, forced-attacks.js, chain-links.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates, targetShieldOf, boardNeedsProblem } from '../shared/card-actions.js';
import { currentStats, battleStats } from '../shared/stats.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksDirectly, attacksAllowed, applyRestrictions, isUnaffected, canBeTargeted, otherMaterialProblems } from '../shared/restrictions.js';
import { lockProblems } from '../shared/turn-locks.js';
import { fewerTributes, setsFaceUp } from '../shared/lasting-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { applyDeckRequest } from '../src/duelDecks.js';
import { applySpecial } from '../src/special-effects.js';
import { applyLocks } from '../shared/lockdown.js';

let nextId = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, atk = 1000, def = 1000, more = {}) => ({ id: `m${nextId++}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk, def, desc: '', exists: true, set: false, defensePosition: false, user: 'yugi', ...more });
const st = (name, more = {}) => ({ id: `s${nextId++}`, name, type: 'Spell Card', race: 'Continuous', desc: '', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => st(name, { type: 'Trap Card', ...more });
const off = (c) => ({ ...c, exists: false });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30, extraDeckCount: 10, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const theirs = { user: 'kaiba' };
const at = (card, zone, index) => ({ card, id: card.id, side: 'mine', zone, index });
const as = (r, writer) => ({ writer });
const step = (effect, i) => effect.steps[i];
const effectsOf = (name, extra = {}) => parseActions(mon(name, 0, 0, { desc: 'x', ...extra })).effects;
const attack = (a, ai, t, ti, by = 'yugi') => ({ by, attackerId: a.id, attackerIndex: ai, attackerName: a.name, targetId: t ? t.id : null, targetIndex: ti, status: 'declared' });


import { momentHolds } from '../shared/moments.js';
import { modernWords } from '../shared/old-wordings.js';
import { lastingRulesOf } from '../shared/lasting-rules.js';

// The app's own file: it isn't beside the server where only the server is deployed.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const phase = (host, guest, duel) => room(board(host), board(guest), duel);
const names = (b, row = 'm1') => b[row].map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);



import { blockable, neighbours, vacant } from '../shared/blocked-zones.js';
import { mustAttack } from '../shared/forced-attacks.js';
import { chainProblem, atLink } from '../shared/chain-links.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { chooseAttack } from '../scripts/bot-brain.js';

const find = (b, name, row = 'm1') => b[row].map((s) => s.card || s).find((c) => c.exists && c.name === name);
const slot = (b, row, i) => b[row][i].card || b[row][i];
const block = (more) => ({ board: 'guestBoard', row: 'm1', index: 1, source: { id: 'gc', name: 'Ground Collapse' }, until: { kind: 'source' }, ...more });
const stats = (r) => (side, i) => currentStats(r, side === 'mine' ? 'guestBoard' : 'hostBoard', i);

test('a blocked zone is marked, skipped by effects, and freed when its card leaves', () => {
  const gc = st('Ground Collapse', { id: 'gc' });
  const before = room(board({ s: [gc] }), board());
  const r = applyRoomRules(before, { ...before, duel: { ...before.duel, blocked: [block()] } }, as(0, 'yugi'));
  assert.equal(slot(r.guestBoard, 'm1', 1).blocked, 'Ground Collapse');
  assert.equal(vacant(r.guestBoard.m1[1]), false); assert.equal(vacant(r.guestBoard.m1[2]), true);
  const c = off(mon('Fresh', 1, 1, theirs));
  const s = applyStep({ mine: { ...r.guestBoard, hand: [c] }, theirs: r.hostBoard, step: { do: 'move', pick: { from: ['hand'], side: 'mine', filter: {}, n: 1 }, to: 'field' }, picks: [{ side: 'mine', zone: 'hand', index: 0, card: c }], me: 'kaiba', opponent: 'yugi', position: 'attack', turn: 3 });
  assert.ok(slot(s.mine, 'm1', 2).exists, 'goes to zone 2');
  assert.equal(blockable({ side: 'theirs' }, { mine: r.hostBoard, theirs: r.guestBoard, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } }).length, 4);
  const gone = applyRoomRules(r, { ...r, hostBoard: board({ graveyard: [off(gc)] }) }, as(0, 'yugi'));
  assert.equal(slot(gone.guestBoard, 'm1', 1).blocked, undefined); assert.equal(gone.duel.blocked, undefined);
});

test('a card put in a blocked zone by hand goes to the next free one', () => {
  const gc = st('Ground Collapse', { id: 'gc' });
  let r = room(board({ s: [gc] }), board(), { blocked: [block()] });
  r = applyRoomRules(r, { ...r, duel: { ...r.duel, note: 1 } }, as(0, 'yugi'));
  const m = mon('Placed', 1, 1, theirs), m1 = [...r.guestBoard.m1]; m1[1] = m;
  const n = applyRoomRules(r, { ...r, guestBoard: { ...r.guestBoard, m1 } }, as(0, 'kaiba'));
  assert.equal(slot(n.guestBoard, 'm1', 1).exists, false); assert.equal(slot(n.guestBoard, 'm1', 2).name, 'Placed');
});

test('zones blocked while a card is banished, or while a kind of monster is controlled', () => {
  const x = off(mon('Gone')), g = mon('Ghostrick Lantern');
  const go = (until, host) => { const r = room(board(host), board()); return applyRoomRules(r, { ...r, duel: { ...r.duel, blocked: [block({ until })] } }, as(0, 'yugi')).duel.blocked; };
  assert.ok(go({ kind: 'banished', id: x.id }, { banishedZone: [x] })); assert.equal(go({ kind: 'banished', id: x.id }, {}), undefined);
  assert.ok(go({ kind: 'named', name: 'Ghostrick', user: 'yugi' }, { m: [g] })); assert.equal(go({ kind: 'named', name: 'Ghostrick', user: 'yugi' }, {}), undefined);
});

test('moving a monster takes its Equip Cards along', () => {
  const m = mon('A'), e = { ...st('Axe', { race: 'Equip' }), equippedTo: { id: m.id, index: 2, board: 'hostBoard' } };
  const mine = board({ m: [empty(), m], s: [e] });
  assert.deepEqual(neighbours(mine, 2), [1, 3]);
  const r = applyStep({ mine, theirs: board(), step: { do: 'shiftZone', zone: 3 }, picks: [{ side: 'mine', zone: 'monsters', index: 2, card: m }], me: 'yugi', opponent: 'kaiba', boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.equal(slot(r.mine, 'm1', 3).name, 'A'); assert.equal(slot(r.mine, 'm1', 2).exists, false); assert.equal(slot(r.mine, 'st', 1).equippedTo.index, 3);
});

test('a monster that must attack one target cannot attack another', () => {
  const a = mon('A', 1000, 0, { mustAttackTurn: 3, mustAttackBy: 'Staunch Defender' }), x = mon('X', 2000, 0, theirs), y = mon('Y', 100, 0, theirs);
  a.mustAttackId = x.id;
  const mine = board({ m: [a] }), foe = board({ m: [x, y] }), duel = { turn: 3, phase: 'battle', turnPlayer: 'yugi' };
  const go = (target) => attackProblems({ attacker: a, attackerIndex: 1, target, mine, theirs: foe, turn: 3, duel }).length;
  assert.equal(go(x), 0); assert.ok(go(y)); assert.ok(go(null));
  assert.equal(mustAttack({ ...a, mustAttackTurn: 2 }, { mine, theirs: foe, turn: 3 }), null);
  const doom = mon('Volcanic Doomfire', 3000, 1800, { ...theirs, desc: "During your opponent's Battle Phase, your opponent must attack this monster with any Attack Position monsters they control." });
  assert.equal(mustAttack(mon('B'), { mine, theirs: board({ m: [doom] }), turn: 3 }).targetId, doom.id);
});

test('the bot attacks into a losing battle only when it must', () => {
  const weak = mon('Weak', 500, 0, theirs), wall = mon('Wall', 3000, 0);
  const go = (more, s = []) => { const w = { ...weak, ...more }; const r = room(board({ m: [wall], s }), board({ m: [w] }), { phase: 'battle', turnPlayer: 'kaiba' }); return chooseAttack({ me: r.guestBoard, them: r.hostBoard, turn: 3, stats: stats(r), duel: r.duel }); };
  assert.equal(go({}), null);
  assert.deepEqual(go({ mustAttackTurn: 3 }), { attackerIndex: 1, targetIndex: 1 });
  assert.deepEqual(go({}, [st('Savage Colosseum', { desc: 'If a monster attacks, at the end of the Damage Step: Its controller gains 300 LP. All monsters must attack, if able.' })]), { attackerIndex: 1, targetIndex: 1 });
});

test('Savage Colosseum: LP for an attack, and the ones that did not attack are destroyed', () => {
  const s = st('Savage Colosseum', { race: 'Field' }), lazy = mon('Lazy'), busy = mon('Busy', 1, 1, { attackedTurn: 3 }), def = mon('Def', 1, 1, { defensePosition: true });
  const b = room(board({ m: [lazy, busy, def], s: [s] }), board(), { phase: 'main2' });
  const r = applyRoomRules(b, { ...b, duel: { ...b.duel, phase: 'end' } }, as(0, 'yugi'));
  assert.deepEqual(['Lazy', 'Busy', 'Def'].map((n) => !!find(r.hostBoard, n)), [false, true, true]);
  const f = room(board({ m: [busy], s: [s] }), board(), { phase: 'battle', pendingAttack: attack(busy, 1, null, null) });
  assert.equal(applyRoomRules(f, { ...f, duel: { ...f.duel, pendingAttack: null } }, as(0, 'kaiba')).hostBoard.lifePoints, 8300);
});

test('Chain Links: how high, no two with the same name, and what the link is worth', () => {
  const strike = trap('Chain Strike', { type: 'Spell Card', race: 'Quick-Play', set: true, desc: 'Activate only as Chain Link 2 or higher; inflict 400 damage to your opponent times the Chain Link number of this card. You cannot activate this card if multiple cards/effects with the same name are in that Chain.' });
  const link = (name, chain = []) => ({ name, by: 'kaiba', board: 'guestBoard', kind: 'spell', zone: 'spelltraps', index: 1, at: chain.length + 1, turn: 3, chain });
  assert.ok(chainProblem(strike, null)); assert.equal(chainProblem(strike, link('Dark Hole')), null);
  assert.ok(chainProblem(strike, link('Chain Strike'))); assert.ok(chainProblem(strike, link('B', [link('A'), link('A')])));
  const e = parseActions(strike).effects[0];
  assert.equal(atLink(e, 3).steps[0].amount, -1200);
  const p = link('Dark Hole');
  const seen = (c) => findActivationResponses({ board: board({ s: [c] }), duel: { turn: 3, pendingActivation: p, turnPlayer: 'kaiba' }, pending: p, room: room(board({ s: [c] }), board(), { pendingActivation: p, turnPlayer: 'kaiba' }) }).map((o) => o.card.name);
  assert.deepEqual(seen(strike), ['Chain Strike']);
  assert.deepEqual(seen({ ...trap('Accumulated Fortune', { race: 'Normal', set: true }), desc: 'Activate only as Chain Link 4 or higher. Draw 2 cards.' }), []);
  const heal = parseActions(st('Chain Healing', { race: 'Quick-Play', desc: 'x' })).effects[0];
  assert.deepEqual([1, 2, 4].map((n) => atLink(heal, n).steps.map((x) => x.to || x.do).join()), ['lp', 'lp,deck', 'lp,hand']);
});

test('"A" Cell Incubator gets a counter when one is removed, and remembers them when it goes', () => {
  const inc = trap('"A" Cell Incubator', { type: 'Spell Card' }), m = mon('M', 1, 1, { ...theirs, aCounter: true, counters: 2 });
  const b = room(board({ s: [inc] }), board({ m: [m] }));
  const r = applyRoomRules(b, room(b.hostBoard, board({ m: [{ ...m, counters: 1 }] })), as(0, 'yugi'));
  assert.equal(find(r.hostBoard, '"A" Cell Incubator', 'st').counters, 1);
  const held = find(r.hostBoard, '"A" Cell Incubator', 'st');
  const gone = applyRoomRules(r, { ...r, hostBoard: board({ graveyard: [{ ...off(held), counters: 0, destroyedTurn: 3 }] }) }, as(0, 'kaiba'));
  assert.equal(gone.hostBoard.graveyard[0].left.counters, 1);
});

test('column rules: Alien Infiltrator attacks directly past an empty column', () => {
  const a = mon('Alien Infiltrator', 1500, 1000, { desc: "If no Spell, Trap or Monster Card on your opponent's side of the field is in the same column as this card, it can attack your opponent directly." });
  const go = (m) => !!attacksDirectly(a, { own: board({ m: [a] }), other: board({ m }), turn: 3 });
  assert.equal(go([mon('X')]), true); assert.equal(go([empty(), empty(), empty(), empty(), mon('X')]), false);
});

test('Numbers 13 and 31 protect each other only while both are there', () => {
  const desc = '2 Level 1 monsters\nWhile you control "Number 31: Embodiment of Punishment", this card gains these effects. ● This card cannot be destroyed by battle or by card effects while it has Xyz Material. ● Your opponent takes any battle damage you would have taken from attacks on this card.';
  const n = mon('Number 13: Embodiment of Crime', 500, 500, { type: 'XYZ Monster', desc, xyzMaterials: [{}] }), foe = mon('Foe', 2500, 0, theirs), other = mon('Number 31: Embodiment of Punishment');
  const go = (m) => applyRestrictions({ targetDestroyed: true, attackerDestroyed: false, damageToDefender: 2000, damageToAttacker: 0, notes: [] }, foe, n, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m }), turn: 3 });
  assert.equal(go([n]).targetDestroyed, true); assert.equal(go([n]).damageToDefender, 2000);
  const r = go([n, other]); assert.equal(r.targetDestroyed, false); assert.deepEqual([r.damageToDefender, r.damageToAttacker], [0, 2000]);
});
