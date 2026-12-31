import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 82950;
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
import { currentStats } from '../shared/stats.js';
import { attacksAllowed, summonProblems } from '../shared/restrictions.js';
import { applyChainRule, findActivationResponses, describeActivationResponse, ACTIVATION_RESPONSES } from '../shared/activation-responses.js';
import { findTriggers } from '../shared/triggers.js';
// The phone's code is next to the server in the repository, not on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });
const at = (c, index = 1) => ({ ...c, zone: 'monsters', index, card: c });
const RULER = 'Arcana Force EX - The Dark Ruler';

test('Reverse Trap: what adds ATK subtracts it and the reverse, but doubling and set values stay', () => {
  const m = card('Mine', { atk: 1500, def: 1000, gained: { atk: 300, def: -200 } }), k = K('Foe', { atk: 2000, def: 500, setStats: { atk: 100, turn: 3 } }); k.user = 'kaiba';
  const r = room(board({ m: [m] }), board({ m: [k] }), { boosts: [{ board: 'hostBoard', index: 1, id: m.id, uid: m.uid, atk: 500, def: 0, until: 'turn', name: 'Rush' }] });
  const now = (x, b) => { const s = currentStats(x, b, 1); return [s.atk, s.def]; };
  assert.deepEqual([now(r, 'hostBoard'), now(r, 'guestBoard')], [[2300, 800], [100, 500]]);
  assert.equal(read('Reverse Trap').steps[0].kind, 'reversed');
  const locked = { ...r, duel: { ...r.duel, locks: [{ by: 'yugi', turn: 3, kind: 'reversed', source: 'Reverse Trap' }] } };
  assert.deepEqual([now(locked, 'hostBoard'), now(locked, 'guestBoard')], [[700, 1200], [100, 500]]);
  assert.deepEqual([now({ ...locked, duel: { ...locked.duel, phase: 'end' } }, 'hostBoard'), now({ ...locked, duel: { ...locked.duel, turn: 4 } }, 'hostBoard')], [[2300, 800], [2300, 800]]);
});
test('The Dark Ruler, heads: a second attack, then Defense Position until the end of its next turn', () => {
  const heads = real(RULER, { arcana: 'heads' }), tails = real(RULER, { arcana: 'tails' });
  assert.deepEqual([attacksAllowed(heads), attacksAllowed(tails), attacksAllowed(real(RULER)), attacksAllowed({ ...heads, negated: true })], [2, 1, 1, 1]);
  const after = (attacks, c = heads) => M(go(room(board({ m: [c] }), board(), { phase: 'battle', attacks }), (r) => { r.duel.phase = 'main2'; }).hostBoard)[0];
  const x = after([1, 1]);
  assert.deepEqual([x.defensePosition, x.positionLockUntil, !!after([1]).defensePosition, !!after([1, 1], tails).defensePosition], [true, 5, false, false]);
});
test('The Dark Ruler, tails: destroying it destroys every card on the field', () => {
  const tails = real(RULER, { arcana: 'tails' });
  const ask = (c, more) => { const before = room(board({ m: [c] }), board({ m: [K('Foe')] })), after = go(before, (r) => { r.hostBoard.m1[1] = { exists: false }; r.hostBoard.graveyard = [{ ...c, exists: false, ...more }]; }, 'kaiba'); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === RULER && t.effect.trigger === 'followUp'); };
  const [t] = ask(tails, { destroyedTurn: 3 });
  assert.deepEqual([t.effect.steps[0].destroy, t.effect.steps[0].pick.all, t.effect.steps[0].pick.side], [true, true, 'either']);
  const mine = board({ m: [card('A')], s: [card('S', { type: 'Spell Card' })] }), theirs = board({ m: [K('B')] });
  assert.equal(candidates({ mine, theirs, step: t.effect.steps[0], self: null }).length, 3);
  assert.deepEqual([ask(tails, {}).length, ask({ ...tails, arcana: 'heads' }, { destroyedTurn: 3 }).length, ask({ ...tails, negated: true }, { destroyedTurn: 3 }).length], [0, 0, 0]);
});
test('The First Monarch: its Attribute, 2 Tributes and the Special Summon limit', () => {
  const trap = real('The First Monarch');
  const up = applyStep({ mine: board({ s: [trap] }), theirs: board(), step: parseActions(trap).effects.find((x) => x.steps[0].do === 'trapMonster').steps[0], picks: [], self: { ...trap, zone: 'spelltraps', index: 1, card: trap }, ...ctx }).mine;
  const e = parseActions(trap).effects.find((x) => x.steps.some((s) => s.do === 'declare'));
  assert.deepEqual(e.from, ['monsters']);
  const marked = run(e.steps[2], { mine: up, self: at(M(up)[0]), declared: 'FIRE' }).mine;
  const [m] = M(go(room(up, board()), (r) => { r.hostBoard = marked; }).hostBoard);
  assert.deepEqual([m.attribute, m.monarch], ['FIRE', true]);
  const worth = (attribute, c = m) => tribute.tributeWorth(c, card('Boss', { level: 8, attribute }));
  if (tribute) assert.deepEqual([worth('FIRE'), worth('DARK'), worth('DARK', M(up)[0])], [2, 1, 1]);
  const stops = (b, attribute) => summonProblems(card('New', { attribute }), { how: 'special', from: 'hand', boards: [b, board()], duel: { turn: 3, phase: 'main1', turnPlayer: 'yugi' }, username: 'yugi' }).filter((p) => /First Monarch/.test(p)).length;
  assert.deepEqual([stops(up, 'DARK'), stops(up, 'FIRE'), stops({ ...up, m1: [{ exists: false }, m] }, 'FIRE'), stops(board(), 'FIRE')], [0, 1, 0, 0]);
});
test("Vanity's Call negates and destroys every other card in a Chain of 4 or more", () => {
  const vc = real("Vanity's Call", { set: true }), own = real('Seven Tools of the Bandit'), foe1 = K('Dark Hole', real('Dark Hole')), foe2 = K('Solemn Judgment', real('Solemn Judgment')); foe1.user = 'kaiba'; foe2.user = 'kaiba';
  const mine = board({ s: [vc, own] }), theirs = board({ s: [foe1, foe2] });
  const link = (c, by, b, index, n, more) => ({ by, board: b, kind: /Trap/.test(c.type) ? 'trap' : 'spell', name: c.name, id: c.id, uid: c.uid, zone: 'spelltraps', index, at: n, turn: 3, ...more });
  const chain = [link(foe1, 'kaiba', 'guestBoard', 1, 1), link(own, 'yugi', 'hostBoard', 2, 2, { response: own.name }), link(foe2, 'kaiba', 'guestBoard', 2, 3, { response: foe2.name })];
  const pending = { ...chain[2], chain: chain.slice(0, 2) }, before = room(mine, theirs, { pendingActivation: pending });
  const offered = (p) => findActivationResponses({ board: mine, duel: { ...before.duel, pendingActivation: p }, pending: p, room: before }).filter((o) => o.card.name === vc.name).length;
  assert.match(describeActivationResponse(ACTIVATION_RESPONSES[vc.name]), /every other card in the Chain/);
  assert.deepEqual([offered(pending), offered({ ...chain[0], chain: [] })], [1, 0]);
  const top = link(vc, 'yugi', 'hostBoard', 1, 4, { response: vc.name, chain, passed: true });
  const after = applyChainRule(before, { ...before, duel: { ...before.duel, pendingActivation: top } });
  assert.deepEqual([after.duel.activationAnswer.negated, after.duel.activationAnswer.name, after.duel.pendingActivation], [true, vc.name, null]);
  assert.deepEqual([after.guestBoard.graveyard.map((c) => c.name).sort(), after.hostBoard.graveyard.map((c) => c.name)], [['Dark Hole', 'Solemn Judgment'], [own.name]]);
});
test('Lucky Chance draws 1 card for a right call', () => {
  const lucky = real('Lucky Chance'), before = room(board({ s: [lucky] }), board());
  const draws = (face, call, b = before) => (go(b, (r) => { r.duel.luckyToss = { at: 7, source: 'Arcana Force I - The Magician', face, calls: { yugi: call } }; }).hostBoard.returning || []).filter((x) => x.draw).length;
  assert.deepEqual([draws('Heads', 'Heads'), draws('Heads', 'Tails'), draws('Heads', 'Heads', room(board(), board()))], [1, 0, 0]);
});
test('Arcana Call: the selected monster has the banished monster\'s effect, and keeps its coin toss', () => {
  const mage = real('Arcana Force I - The Magician', { arcana: 'tails' }), world = real('Arcana Force XXI - The World'), e = read('Arcana Call');
  const mine = board({ m: [mage], graveyard: [world] });
  const chosen = candidates({ mine, theirs: board(), step: e.steps[0], self: null }), from = candidates({ mine, theirs: board(), step: e.steps[1], self: null });
  assert.deepEqual([chosen.length, from.length], [1, 1]);
  const one = run(e.steps[1], { mine, picks: from, last: chosen }).mine;
  assert.deepEqual([M(one)[0].name, M(one)[0].arcana, M(one)[0].atk], [world.name, 'tails', mage.atk]);
  const later = go(room(one, board()), (r) => { r.duel.phase = 'end'; });
  assert.equal(N(go(later, (r) => { r.duel.turn = 4; r.duel.phase = 'draw'; r.duel.turnPlayer = 'kaiba'; }).hostBoard)[0], mage.name);
});
