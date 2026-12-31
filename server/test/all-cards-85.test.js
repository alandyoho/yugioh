import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, ownsNow, controlsNow, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 84950;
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
import { findTriggers } from '../shared/triggers.js';
const run = (step, { mine, theirs = board(), picks = [], self = null, moved = 0, declared = null, last = picks }) => applyStep({ mine, theirs, step: withCount(step, mine, last, moved, declared, { theirs, self, turn: 3 }), picks, self, ...ctx });

import { copyKey } from '../shared/copies.js';

const toss = (n, run1) => { const was = Math.random; Math.random = () => n; try { return run1(); } finally { Math.random = was; } };
const spellAt = (c, index = 1) => ({ ...c, zone: 'spelltraps', side: 'mine', index, card: c });

import { summonProblems } from '../shared/restrictions.js';

const T = (more = {}) => ({ do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, all: false, upTo: false, target: true }, to: 'graveyard', destroy: true, ...more });
const at = (c, side = 'theirs', index = 1) => ({ card: c, side, zone: 'monsters', index });
const mon = (c, index = 1) => ({ ...c, zone: 'monsters', side: 'mine', index, card: c });

test('Arcana Force 0: heads stops its own player\'s effects, tails the opponent\'s', () => {
  const steps = parseActions(real('Arcana Force 0 - The Fool')).effects[0].steps;
  assert.deepEqual(steps.slice(1).map((s) => s.set.arcana), ['heads', 'tails']);
  const hit = (arcana, side, type) => {
    const fool = real('Arcana Force 0 - The Fool', { arcana, user: side === 'mine' ? 'yugi' : 'kaiba' }), src = card('Source', { type });
    const zone = /Monster/.test(type) ? 'monsters' : 'spelltraps';
    const mine = board({ m: [side === 'mine' ? fool : gone, zone === 'monsters' ? src : gone], s: [zone === 'spelltraps' ? src : gone] });
    const r = run(T({ pick: { ...T().pick, side } }), { mine, theirs: side === 'mine' ? board() : board({ m: [fool] }), picks: [at(fool, side)], self: { ...src, card: src, zone, side: 'mine', index: zone === 'monsters' ? 2 : 1 } });
    return [M(r[side]).some((c) => c.name === fool.name), r.mine.graveyard.some((c) => c.name === 'Source')];
  };
  for (const type of ['Spell Card', 'Trap Card', 'Effect Monster']) {
    assert.deepEqual([hit('tails', 'theirs', type), hit('heads', 'theirs', type), hit('heads', 'mine', type), hit('tails', 'mine', type)], [[true, true], [false, false], [true, true], [false, false]], type);
  }
  assert.deepEqual(hit(undefined, 'theirs', 'Spell Card'), [false, false]);
});
test('Darkbishop Archfiend: 1, 3 or 6 protects every Archfiend on its side', () => {
  const go1 = (roll, name = 'Shadowknight Archfiend', more = {}) => {
    const x = K(name), src = card('Bolt', { type: 'Spell Card', race: 'Normal' });
    const r = toss((roll - 0.5) / 6, () => run(T(), { mine: board({ s: [src] }), theirs: board({ m: [x, K('Darkbishop Archfiend', more)] }), picks: [at(x)], self: spellAt(src) }));
    return [N(r.theirs).includes(name), S(r.mine).length, (r.replaced || []).join(' ')];
  };
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => go1(n)[0]), [true, false, true, false, false, true]);
  assert.deepEqual(go1(3).slice(1), [0, 'Darkbishop Archfiend rolled a 3: it negates the effect and destroys Bolt.']);
  assert.deepEqual([go1(3, 'Warrior')[0], go1(3, 'Shadowknight Archfiend', { negated: true })[0], go1(3, 'Shadowknight Archfiend', { set: true })[0]], [false, false, false]);
});
test('Confronting the "C": Summoned by its own effect, monster effects that target it do nothing', () => {
  const c = real('Confronting the "C"', { exists: false }), [e] = parseActions(c).effects;
  const self = { side: 'mine', zone: 'hand', index: 0, id: c.id, uid: c.uid, card: c };
  const foe = K('Synchron', { type: 'Synchro Monster', frameType: 'synchro', specialSummoned: true, summonedFrom: 'extraDeck' });
  const before = room(board({ hand: [c] }), board()), after = room(board({ hand: [c] }), board({ m: [foe] }));
  assert.equal(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === c.name).length, 1);
  const out = run(e.steps[0], { mine: board({ hand: [c] }), picks: [{ card: c, side: 'mine', zone: 'hand', index: 0 }], self });
  const up = M(out.mine)[0];
  assert.deepEqual([up.name, up.foilsMonsters], [c.name, true]);
  const aim = (type, target) => { const s = card('Src', { type }); return M(run(T(), { mine: board({ m: [s] }), theirs: board({ m: [target] }), picks: [at(target)], self: mon(s) }).theirs).length; };
  assert.deepEqual([aim('Effect Monster', up), aim('Spell Card', up), aim('Effect Monster', { ...up, foilsMonsters: undefined })], [1, 0, 0]);
});
test('Fushioh Richie: only by Great Dezard, and its shield', () => {
  const f = real('Fushioh Richie', { exists: false });
  const by = (from, more = {}) => summonProblems(f, { how: 'special', boards: [board(), board()], duel: {}, username: 'yugi', from, ...more }).length;
  assert.deepEqual([by('graveyard', { by: 'Monster Reborn' }), by('hand', { by: 'Marauding Captain' }), by('hand', { by: 'Great Dezard' }), by('deck', { by: 'Great Dezard' })], [1, 1, 0, 0]);
  const up = K('Fushioh Richie', { ...f, exists: true, user: 'kaiba' }), src = card('Bolt', { type: 'Trap Card', race: 'Normal' });
  const r = run(T(), { mine: board({ s: [src] }), theirs: board({ m: [up] }), picks: [at(up)], self: spellAt(src) });
  assert.deepEqual([N(r.theirs), S(r.mine).length], [['Fushioh Richie'], 0]);
});
test('Time Wizard, called right: a Dark Magician can become Dark Sage, who finds a Spell', () => {
  const tw = real('Time Wizard'), dm = card('Dark Magician', { type: 'Normal Monster' }), sage = real('Dark Sage', { exists: false });
  const steps = parseActions(tw).effects[0].steps;
  assert.deepEqual(steps.map((s) => [s.do, !!s.coinRight, !!s.coinWrong]), [['coin', false, false], ['move', true, false], ['move', true, false], ['move', true, false], ['move', false, true], ['lp', false, true]]);
  const [, , give, bring] = steps, mine = board({ m: [tw, dm] });
  assert.deepEqual([ownsNow(give, mine, []), ownsNow(give, mine, [sage]), ownsNow(give, { ...mine, hand: [sage] }, []), ownsNow(steps[1], mine, [])], [false, true, true, true]);
  assert.deepEqual([controlsNow(give, mine, 0), controlsNow(give, board({ m: [tw] }), 0)], [true, false]);
  const picks = candidates({ mine, theirs: board(), step: give, self: mon(tw) });
  assert.deepEqual(picks.map((p) => p.card.name), ['Dark Magician']);
  const given = run(give, { mine, picks, self: mon(tw) }).mine;
  const found = candidates({ mine: given, theirs: board(), mainDeck: [sage, card('Other')], step: bring, self: mon(tw) });
  assert.deepEqual(found.map((p) => p.card.name), ['Dark Sage']);
  const out = run(bring, { mine: given, picks: [{ ...found[0], zone: 'taken' }], self: mon(tw), moved: 1 }).mine;
  assert.ok(N(out).includes('Dark Sage'));
  const t = findTriggers(room(given, board()), room(out, board()), { me: 'yugi', board: 'hostBoard' });
  assert.deepEqual(t.map((x) => x.card.name), ['Dark Sage']);
  const other = structuredClone(out); M(other).find((c) => c.name === 'Dark Sage').summonedBy = { name: 'Monster Reborn', type: 'Spell Card' };
  assert.equal(findTriggers(room(given, board()), room(other, board()), { me: 'yugi', board: 'hostBoard' }).length, 0);
});
test('Ninjitsu Art of Shadow Sealing: the zone is shut, and the monster comes back to it', () => {
  const art = real('Ninjitsu Art of Shadow Sealing'), foe = K('Target', { defensePosition: true }), [e] = parseActions(art).effects;
  const r = run(e.steps[1], { mine: board({ s: [art] }), theirs: board({ m: [gone, foe] }), picks: [at(foe, 'theirs', 2)], self: spellAt(art) });
  const [held] = r.theirs.banishedZone;
  assert.deepEqual([held.gatedBy, held.gatedAs, held.gatedTo], [copyKey(art), 'defense', { board: 'guestBoard', index: 2 }]);
  const shut = go(room(board({ s: [art] }), board({ m: [gone, foe] })), (n) => { n.hostBoard = r.mine; n.guestBoard = r.theirs; n.duel.blocked = [{ board: 'guestBoard', row: 'm1', index: 2, source: { id: art.id, name: art.name }, until: { kind: 'banished', id: foe.id } }]; });
  assert.equal((shut.guestBoard.m1[2].card || shut.guestBoard.m1[2]).blocked, art.name);
  const back = go(shut, (n) => { n.hostBoard.st[1] = { card: { exists: false } }; n.hostBoard.hand = [{ ...art, exists: false }]; });
  const home = back.guestBoard.m1[2].card || back.guestBoard.m1[2];
  assert.deepEqual([home.name, home.defensePosition, home.set, home.gatedTo, back.guestBoard.banishedZone.length, (back.duel.blocked || []).length], ['Target', true, false, undefined, 0, 0]);
  const still = go(shut, (n) => { n.hostBoard.lifePoints = 7000; });
  assert.equal(still.guestBoard.banishedZone.length, 1);
});
test('Synchro Material: the opponent\'s monster is lent for this turn', () => {
  const sm = real('Synchro Material', { type: 'Trap Card' }), foe = K('Target'), [e] = parseActions(sm).effects;
  const options = candidates({ mine: board({ s: [sm] }), theirs: board({ m: [foe, K('Down', { set: true })] }), step: e.steps[0], self: spellAt(sm) });
  assert.deepEqual(options.map((o) => o.card.name), ['Target']);
  const r = run(e.steps[0], { mine: board({ s: [sm] }), theirs: board({ m: [foe] }), picks: options, self: spellAt(sm) });
  assert.equal(M(r.theirs)[0].synchroLent, 'yugi:3');
});
test('Ancient Gear Castle: a counter for each Normal Summon or Set', () => {
  const c = real('Ancient Gear Castle'), m = card('New', { exists: false });
  const next = go(room(board({ s: [c], hand: [m] }), board()), (n) => { n.hostBoard.m1[1] = { ...m, exists: true }; n.hostBoard.hand = []; n.duel.normalSummon = { turn: 3, by: 'yugi', id: m.id, uid: m.uid, name: 'New' }; });
  assert.equal(S(next.hostBoard)[0].counters, 1);
});
