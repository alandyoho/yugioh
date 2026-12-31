import { turnLocksOf } from '../shared/turn-locks.js';
import { raihoOver, RAIHO_DISCARD, markOf, spiritSwap, swapped, attackProblems, summonProblems } from '../shared/restrictions.js';
import { ownsNow } from '../shared/card-actions.js';
import { runEffect } from '../scripts/bot-brain.js';
import test from 'node:test';
import { findTriggers } from '../shared/triggers.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 88950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
// As the app does: what a pick means is worked out first.
const candidates = ({ lastPicks = [], ...x }) => listed({ ...x, step: withCount(x.step, x.mine, lastPicks, 0, null, { theirs: x.theirs, self: x.self, turn: 3 }) });
const K = (name, more = {}) => card(name, { user: 'kaiba', ...more });
const N = (b) => M(b).map((c) => c.name);
const ctx = { me: 'yugi', opponent: 'kaiba', turn: 3, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } };
const go = (before, change, by = 'yugi') => { const next = structuredClone(before); change(next); return applyRoomRules(before, next, { by, writer: by }); };
const S = (b) => b.st.map((s) => s.card || s).filter((c) => c.exists);
import { currentStats } from '../shared/stats.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });


const spellAt = (c, index = 1) => ({ ...c, zone: 'spelltraps', side: 'mine', index, card: c });


const names = (l) => l.filter(Boolean).map((c) => c.name);
const lock = (kind, source, by = 'yugi') => ({ by, turn: 3, kind, source });
const banished = (c, name = 'Chaos Sorcerer', type = 'Effect Monster') => ({ ...c, exists: false, sentBy: { name, type, turn: 3 } });
const offers = (a, b) => findTriggers(a, b, { me: 'yugi', board: 'hostBoard' }).map((t) => t.effect.text);

test('Mirror of the Ice Barrier: one offer for each place their Effect Monster banished a card from', () => {
  const [inHand, up, grave] = [card('A'), card('B'), card('C')], used = real('Mirror of the Ice Barrier', { exists: false });
  const run = (change, locks = [lock('mirrorIce', 'Mirror of the Ice Barrier')], spells = [used]) => {
    const b = board({ m: [up] }); b.hand = [inHand]; b.graveyard = [grave, ...spells];
    const r = room(b, board(), { turnPlayer: 'kaiba', locks });
    return offers(r, go(r, change, 'kaiba'));
  };
  const fromHand = (n) => { n.hostBoard.hand = []; n.hostBoard.banishedZone.push(banished(inHand)); };
  assert.match(run(fromHand).join(), /^Remove from play up to 2 random cards in your opponent's hand\.$/);
  assert.match(run((n) => { n.hostBoard.m1[1] = gone; n.hostBoard.banishedZone.push(banished(up)); }).join(), /^Remove from play up to 2 cards your opponent controls\.$/);
  assert.match(run((n) => { n.hostBoard.graveyard = n.hostBoard.graveyard.slice(1); n.hostBoard.banishedZone.push(banished(grave)); }).join(), /^Remove from play up to 2 cards in your opponent's Graveyard\.$/);
  assert.deepEqual([run(fromHand, []), run((n) => { n.hostBoard.hand = []; n.hostBoard.banishedZone.push(banished(inHand, 'Bolt', 'Spell Card')); })], [[], []]);
  assert.equal(run(fromHand, undefined, [real('Mirror of the Ice Barrier', { exists: false }), used]).length, 1);
});
test('Theinen the Great Sphinx: offered when both sphinxes are destroyed together', () => {
  const andro = real('Andro Sphinx'), teleia = real('Sphinx Teleia');
  const r = room(board({ m: [andro, teleia] }), board());
  const fall = (cards) => (n) => { for (const [i, c] of [andro, teleia].entries()) if (cards.includes(c)) { n.hostBoard.m1[i + 1] = gone; n.hostBoard.graveyard.push({ ...c, exists: false, destroyedTurn: 3 }); } };
  const both = findTriggers(r, go(r, fall([andro, teleia]), 'kaiba'), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.needsOwned);
  assert.deepEqual([both.length, both[0].card.name, both[0].effect.steps.map((s) => s.do)], [1, 'Andro Sphinx', ['lp', 'move']]);
  assert.equal(findTriggers(r, go(r, fall([andro]), 'kaiba'), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.effect.needsOwned).length, 0);
  const has = (deck) => ownsNow({ ifOwns: both[0].effect.needsOwned }, board(), deck);
  const why = (how) => summonProblems(real('Theinen the Great Sphinx', { exists: false }), { how, from: 'hand', boards: [board(), board()], duel: { turn: 3 }, username: 'yugi' }).length > 0;
  assert.equal(why('normal'), true);
  assert.deepEqual([has([]), has([real('Theinen the Great Sphinx')])], [false, true]);
});
test('General Raiho: a monster effect from the field needs a discard, or it is negated', async () => {
  const raiho = real('General Raiho of the Ice Barrier'), c = card('X'), self = { side: 'mine', zone: 'monsters', index: 1, card: c };
  const over = (b, more = {}) => !!raihoOver(more.card || c, { ...self, ...more }, b);
  assert.deepEqual([over(board({ m: [raiho] })), over(board({ m: [{ ...raiho, negated: true }] })), over(board({ m: [{ ...raiho, set: true }] })), over(board()), over(board({ m: [raiho] }), { zone: 'hand' }), over(board({ m: [raiho] }), { card: card('S', { type: 'Spell Card' }) })], [true, false, false, false, false, false]);
  assert.equal(RAIHO_DISCARD.discard, true);
  const use = (hand) => { const b = board({ m: [c] }); b.hand = hand; return runEffect({ card: c, effect: { text: '', from: ['monsters'], steps: [{ do: 'lp', who: 'me', amount: 500 }] }, mine: b, theirs: board({ m: [raiho] }), self, me: 'yugi', opponent: 'kaiba', io: {}, turn: 3 }); };
  const paid = await use([card('Big', { atk: 2500 }), card('Small', { atk: 100 })]);
  assert.deepEqual([paid.mine.graveyard.map((x) => x.name), paid.mine.hand.length, paid.mine.lifePoints], [['Small'], 1, 8500]);
  assert.equal(await use([]), null);
});
test('Spirit Elimination: monsters on the field are banished instead of the ones in the graveyard', () => {
  const [a, b, up, token] = [card('A'), card('B'), card('Up'), card('T', { isToken: true })];
  const mine = board({ m: [up, token] }); mine.graveyard = [a, b];
  const step = { do: 'move', to: 'banished', pick: { from: ['graveyard'], side: 'mine', filter: { kind: 'monster' }, n: 2 } };
  const picks = [a, b].map((x, index) => ({ card: x, side: 'mine', zone: 'graveyard', index }));
  const swap = spiritSwap(step, picks, mine, 'mine');
  assert.deepEqual([swap.n, swap.instead.map((o) => o.card.name)], [1, ['Up']]);
  const out = applyStep({ mine, theirs: board(), step, picks: swapped(picks, swap, swap.instead), me: 'yugi', opponent: 'kaiba', turn: 3 });
  assert.deepEqual([out.mine.graveyard.map((x) => x.name), out.mine.banishedZone.map((x) => x.name).sort()], [['A'], ['B', 'Up']]);
  assert.equal(spiritSwap({ ...step, to: 'deck' }, picks, mine, 'mine'), null);
  assert.equal(spiritSwap(step, picks, board(), 'mine'), null);
  assert.deepEqual([!!markOf({ turn: 3, locks: [lock('spiritElimination', 'x')] }, 'yugi', 'spiritElimination'), !!markOf({ turn: 4, locks: [lock('spiritElimination', 'x')] }, 'yugi', 'spiritElimination')], [true, false]);
});
test('a banished card remembers the card whose effect banished it', () => {
  const foe = card('Sorcerer'), up = card('Up'), mine = board({ m: [foe] });
  const out = applyStep({ mine, theirs: board({ m: [up] }), step: { do: 'move', to: 'banished', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1 } }, picks: [{ card: up, side: 'theirs', zone: 'monsters', index: 1 }], me: 'kaiba', opponent: 'yugi', turn: 3, self: { side: 'mine', zone: 'monsters', index: 1, card: foe } });
  assert.deepEqual([...out.mine.banishedZone, ...out.theirs.banishedZone].map((c) => [c.name, c.sentBy.name, c.sentBy.turn]), [['Up', 'Sorcerer', 3]]);
});
test('Chain Material: marks the turn, and its player cannot attack', () => {
  const [e] = parseActions(real('Chain Material')).effects;
  assert.deepEqual(turnLocksOf(real('Chain Material')), [{ kind: 'noAttack', when: 'activate' }]);
  assert.deepEqual(e.steps.map((s) => [s.do, s.kind]), [['lockSelf', 'chainMaterial'], ['turnLock', 'noAttack']]);
  const mine = board({ m: [card('A')] }), theirs = board();
  const stops = (locks) => attackProblems({ attacker: mine.m1[1], attackerIndex: 1, target: null, mine, theirs, turn: 3, duel: { turn: 3, turnPlayer: 'yugi', locks }, user: 'yugi' }).length;
  assert.deepEqual([stops([]) > 0, stops([{ by: 'yugi', turn: 3, kind: 'noAttack', source: 'Chain Material' }]) > 0], [false, true]);
});
