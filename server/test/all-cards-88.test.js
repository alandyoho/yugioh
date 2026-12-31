import { findActivationResponses, payResponse, linkFor, forOtherPlayer, canBecomeTarget } from '../shared/activation-responses.js';
import test from 'node:test';
import { findTriggers } from '../shared/triggers.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseActions, applyStep, candidates as listed, withCount } from '../shared/card-actions.js';
import { applyRoomRules } from '../src/rules.js';
let id = 87950;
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
const set = (n) => real(n, { exists: true, set: true, setTurn: 1 });
// kaiba activates a card; yugi (hostBoard) answers with the named one, and the Chain resolves.
const answer = (name, mine, { kind = 'spell', tribute } = {}) => {
  const bolt = kind === 'monster' ? K('Burner') : K('Bolt', { type: kind === 'trap' ? 'Trap Card' : 'Spell Card', race: 'Normal' });
  const theirs = kind === 'monster' ? board({ m: [bolt] }) : board({ s: [bolt] });
  const pending = { by: 'kaiba', board: 'guestBoard', kind, zone: kind === 'monster' ? 'monsters' : 'spelltraps', index: 1, id: bolt.id, uid: bolt.uid, name: bolt.name, at: 5, turn: 3 };
  const r = room(mine, theirs, { turnPlayer: 'kaiba', pendingActivation: pending });
  const option = findActivationResponses({ board: mine, duel: r.duel, pending, room: r }).find((o) => o.card.name === name);
  if (!option) return null;
  const paid = payResponse({ option, responder: structuredClone(mine), tribute, turn: 3 });
  const link = linkFor({ option, by: 'yugi', board: 'hostBoard', turn: 3, under: pending });
  const chained = go(r, (n) => { n.hostBoard = paid; n.duel.pendingActivation = link; });
  const done = chained.duel.pendingActivation ? go(chained, (n) => { n.duel.pendingActivation.passed = true; }, 'kaiba') : chained;
  return { option, paid, before: done === chained ? r : chained, done, said: done.duel.activationAnswer };
};

test('Remote Revenge: the target becomes a monster of theirs', () => {
  const a = answer('Remote Revenge', board({ m: [card('Elf')], s: [set('Remote Revenge')] }));
  assert.deepEqual([a.said.negated, a.said.retarget.where, names(a.done.hostBoard.graveyard)], [false, 'theirs', ['Remote Revenge']]);
  const can = (where, side) => canBecomeTarget({ where }, { side, zone: 'monsters', card: card('X') });
  assert.deepEqual([can('theirs', 'mine'), can('theirs', 'theirs'), can('own', 'mine'), can('own', 'theirs'), can('any', 'mine')], [true, false, false, true, true]);
  assert.equal(answer('Remote Revenge', board({ s: [set('Remote Revenge')] })), null);
});
test('Mystical Refpanel: a Spell is applied to the other player', () => {
  const a = answer('Mystical Refpanel', board({ s: [set('Mystical Refpanel')] }));
  assert.deepEqual([a.said.negated, a.said.retarget.where], [false, 'player']);
  assert.equal(answer('Mystical Refpanel', board({ s: [set('Mystical Refpanel')] }), { kind: 'trap' }), null);
  const turn = (st) => { const { say, ...rest } = forOtherPlayer(st); return rest; };
  assert.deepEqual(turn({ do: 'lp', who: 'opponent', amount: -500 }), { do: 'lp', who: 'me', amount: -500 });
  assert.deepEqual([turn({ do: 'draw', n: 2 }), turn({ do: 'millTheirs', n: 3 })], [{ do: 'drawTheirs', n: 2 }, { do: 'mill', n: 3 }]);
  assert.equal(turn({ do: 'move', pick: { from: ['hand'], side: 'theirs', n: 1 }, to: 'graveyard' }).pick.side, 'mine');
  assert.equal(turn({ do: 'move', pick: { from: ['monsters'], side: 'theirs', n: 1 }, to: 'graveyard' }).pick.side, 'theirs');
});
test('Fake Trap: it is destroyed instead of the other Trap Cards', () => {
  const other = set('Waboku'), spellCard = card('Book', { type: 'Spell Card', set: true });
  assert.equal(answer('Fake Trap', board({ s: [set('Fake Trap'), spellCard] })), null);
  const a = answer('Fake Trap', board({ s: [set('Fake Trap'), other, spellCard] }));
  assert.deepEqual([a.said.negated, a.said.reflect, names(a.done.hostBoard.graveyard)], [false, 'fake', ['Fake Trap']]);
  const theirs = board({ s: [gone, other, spellCard] });
  const sweep = (more) => S(applyStep({ mine: board(), theirs, step: { do: 'move', to: 'graveyard', destroy: true, pick: { from: ['spelltraps'], side: 'theirs', filter: { kind: 'spelltrap' }, n: 60, all: true }, ...more },
    picks: [2, 3].map((index) => ({ card: theirs.st[index], side: 'theirs', zone: 'spelltraps', index })), me: 'kaiba', opponent: 'yugi', boardNames: { mine: 'guestBoard', theirs: 'hostBoard' } }).theirs).map((c) => c.name);
  assert.deepEqual([sweep({}), sweep({ sparesTraps: true })], [[], ['Waboku']]);
});
test('Dragonic Knight: the targeted card is sent away, and it is Summoned from the hand', () => {
  const target = card('Elf'), knight = real('Dragonic Knight', { exists: false }), b = board({ m: [target] }); b.hand = [knight];
  const a = answer('Dragonic Knight', b, { kind: 'monster', tribute: target });
  assert.deepEqual([names(a.paid.hand), names(a.paid.graveyard), M(a.paid).length, a.said.negated, a.said.retarget.where], [['Dragonic Knight'], ['Elf'], 0, false, 'gone']);
  const [up] = findTriggers(a.before, a.done, { me: 'yugi', board: 'hostBoard' });
  assert.equal(up.card.name, 'Dragonic Knight');
  const [pick] = candidates({ mine: a.done.hostBoard, theirs: a.done.guestBoard, step: up.effect.steps[0], self: up.self });
  const out = applyStep({ mine: a.done.hostBoard, theirs: a.done.guestBoard, step: up.effect.steps[0], picks: [pick], me: 'yugi', opponent: 'kaiba', self: up.self, boardNames: { mine: 'hostBoard', theirs: 'guestBoard' } });
  assert.deepEqual([names(M(out.mine)), out.mine.hand.length], [['Dragonic Knight'], 0]);
  assert.equal(answer('Dragonic Knight', b, { kind: 'spell' }), null);
});
