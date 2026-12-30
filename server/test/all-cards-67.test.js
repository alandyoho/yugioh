import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions } from '../shared/card-actions.js';
import { vassalHit } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { withCount, candidates, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import fs from 'node:fs';
let id = 66950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const M = (r) => r.m1.map((s) => s.card || s).filter((c) => c.exists);
const read = (name, i = 0) => parseActions({ name, type: 'x', desc: 'x' }).effects[i];
const now = (mine, i, theirs = board()) => currentStats(room(mine, theirs), 'hostBoard', i);

const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const trapCard = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const S = (r) => r.st.map((s) => s.card || s).filter((c) => c.exists);
const go = (from, change, by = 'kaiba') => { const n = structuredClone(from); change(n); return applyRoomRules(from, n, { by, writer: by }); };
const LINK = (c, by, at, more = {}) => ({ by, board: by === 'yugi' ? 'hostBoard' : 'guestBoard', kind: 'spell', name: c.name, id: c.id, uid: c.uid, zone: 'spelltraps', index: 1, at, turn: 3, ...more });


const D = 'Doppelganger', L = 'Light of Destruction', V = "Gravekeeper's Vassal";

test('Doppelganger: the damage from a monster effect hits the opponent too, not from a Spell or a battle', () => {
  const foe = card('Cannon Soldier', { user: 'kaiba' }), start = room(board({ s: [trapCard(D, { race: 'Continuous' })] }), board({ m: [foe] }));
  const uses = (kind) => { const r = go(start, (n) => { n.duel.pendingActivation = LINK(foe, 'kaiba', 30, { kind }); }); return go(r, (n) => { n.duel.pendingActivation = null; n.hostBoard.lifePoints -= 500; }); };
  assert.deepEqual([uses('monster').guestBoard.lifePoints, uses('spell').guestBoard.lifePoints], [7500, 8000]);
  const own = go(go(start, (n) => { n.duel.pendingActivation = LINK(foe, 'yugi', 31, { kind: 'monster' }); }, 'yugi'), (n) => { n.duel.pendingActivation = null; n.hostBoard.lifePoints -= 500; }, 'yugi');
  assert.equal(own.guestBoard.lifePoints, 8000);
});

test('Light of Destruction: only a card from the opponent\'s own Deck, sent by them', () => {
  const light = () => trapCard(L, { race: 'Continuous' }), held = card('Held', { user: 'kaiba' });
  const owed = (r) => (r.guestBoard.returning || []).filter((x) => x.mill).map((x) => x.mill);
  const base = room(board({ s: [light()] }), board({ hand: [held] }));
  const fresh = (n) => { n.guestBoard.graveyard = [card('Milled', { user: 'kaiba', exists: false })]; };
  assert.deepEqual(owed(go(base, fresh)), [3]);
  assert.deepEqual(owed(go(base, fresh, 'yugi')), []);
  assert.deepEqual(owed(go(base, (n) => { n.guestBoard.graveyard = n.guestBoard.hand; n.guestBoard.hand = []; })), []);
});

test("Gravekeeper's Vassal: its battle damage counts as effect damage", () => {
  const vassal = card(V), foe = card('Foe', { user: 'kaiba' });
  const attack = (c, i, t = null) => ({ by: 'yugi', attackerIndex: i, attackerId: c.id, attackerUid: c.uid, targetIndex: t, targetId: t == null ? null : foe.id, targetUid: t == null ? null : foe.uid, at: 5 });
  const start = (c, locks) => room(board({ m: [c] }), board({ m: [foe] }), { phase: 'battle', pendingAttack: attack(c, 1), locks });
  const hit = (r) => go(r, (n) => { n.duel.pendingAttack = null; n.guestBoard.lifePoints -= 700; }, 'yugi').guestBoard.lifePoints;
  const lock = (kind) => [{ by: 'kaiba', turn: 3, kind, source: 'x' }];
  assert.deepEqual([vassalHit(start(vassal), 'guestBoard'), vassalHit(start(vassal), 'hostBoard'), vassalHit(start(foe), 'guestBoard'), vassalHit(start({ ...vassal, negated: true }), 'guestBoard')], [true, false, false, false]);
  assert.deepEqual([hit(start(vassal, lock('noEffectDamage'))), hit(start(card('Other'), lock('noEffectDamage')))], [8000, 7300]);
  assert.deepEqual([hit(start(vassal, lock('noBattleDamage'))), hit(start(card('Other'), lock('noBattleDamage')))], [7300, 8000]);
});

const steps = (name) => read(name).steps;
const see = (step, mine, theirs, picks = [], said = null, self = null) => withCount(step, mine, picks, picks.length, said, { theirs, self, turn: 3 });
test('Earthshaker and Battle of the Elements use the Attribute that was chosen', () => {
  const a = card('A', { attribute: 'LIGHT' }), b = card('B', { attribute: 'DARK' }), c = card('C', { attribute: 'LIGHT', user: 'kaiba' }), mine = board({ m: [a, b] }), theirs = board({ m: [c] });
  const names = (step, said) => candidates({ mine, theirs, step: see(step, mine, theirs, [], said) }).map((o) => o.card.name).sort();
  assert.deepEqual([names(steps('Earthshaker')[2], 'LIGHT'), names(steps('Earthshaker')[2], 'WIND')], [['A', 'C'], []]);
  const [, own, , foes] = steps('Battle of the Elements');
  assert.deepEqual([names(own, 'LIGHT'), names(own, 'DARK'), names(foes, 'DARK'), names(foes, 'LIGHT')], [['B'], ['A'], ['C'], []]);
});

test('Final Fusion: both Fusion Monsters, and their ATK together', () => {
  const F1 = card('Mine', { type: 'Fusion Monster', frameType: 'fusion', atk: 2000 }), F2 = card('Theirs', { type: 'Fusion Monster', frameType: 'fusion', atk: 2500, user: 'kaiba' });
  const set = trapCard('Final Fusion', { set: true, setTurn: 1 });
  const hits = (foe) => {
    const before = room(board({ m: [F1], s: [set] }), board({ m: [foe] }), { phase: 'battle', turnPlayer: 'kaiba' }), after = structuredClone(before);
    after.duel.pendingAttack = { by: 'kaiba', status: 'declared', attackerIndex: 1, attackerId: foe.id, attackerUid: foe.uid, targetIndex: 1, targetId: F1.id, targetUid: F1.uid, at: 9 };
    return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Final Fusion');
  };
  assert.equal(hits({ ...F2, type: 'Effect Monster' }).length, 0);
  const [t] = hits(F2);
  assert.ok(t);
  const mine = board({ m: [F1] }), theirs = board({ m: [F2] }), [pick, , foe, me] = steps('Final Fusion');
  const picks = candidates({ mine, theirs, step: see(pick, mine, theirs, [], null, t.self) });
  assert.deepEqual(picks.map((p) => p.card.name).sort(), ['Mine', 'Theirs']);
  assert.deepEqual([foe, me].map((s) => see(s, mine, theirs, picks).amount), [-4500, -4500]);
});

test('Darkfall: 2 or more Summoned at once, then their names in the hand and Deck', () => {
  const m = () => card('Kuriboh', { specialSummoned: true, user: 'kaiba' }), set = trapCard('Darkfall', { set: true, setTurn: 1 });
  const hits = (...ms) => { const before = room(board({ s: [set] }), board()), after = room(board({ s: [set] }), board({ m: ms })); return findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Darkfall').length; };
  assert.deepEqual([hits(m()), hits(m(), m())], [0, 1]);
  const s = see(steps('Darkfall')[1], board(), board(), [{ card: m() }, { card: m() }]);
  assert.deepEqual(s.step.pick.filter.names, ['(none)', 'Kuriboh', 'Kuriboh']);
});

test('"on the field" conditions look at both sides, and "face-down" ones only at Set monsters', () => {
  const fiend = card('Fiend', { race: 'Fiend' }), none = { boardNeeds: [{ side: 'either', none: true, filter: { kind: 'monster', faceUp: true, race: 'Fiend' } }] }, one = { boardNeeds: [{ side: 'either', min: 1, filter: { kind: 'monster', race: 'Fiend' } }] };
  const holds = (e, a, b, c) => boardNeedsProblem(e, a, b, c) === null;
  assert.deepEqual([holds(none, board({ m: [fiend] }), board()), holds(none, board(), board({ m: [fiend] })), holds(none, board(), board())], [false, false, true]);
  assert.deepEqual([holds(one, board({ m: [fiend] }), board()), holds(one, board(), board({ m: [fiend] })), holds(one, board(), board())], [true, true, false]);
  const other = { boardNeeds: [{ ...none.boardNeeds[0], other: true }] };
  assert.ok(holds(other, board({ m: [fiend] }), board(), fiend));
  assert.ok(!holds(other, board({ m: [fiend, { ...fiend, uid: 'second' }] }), board(), fiend));
  const b = read('Battle of the Elements'), up = [card('A'), card('B')];
  assert.deepEqual([holds(b, board({ m: up }), board()), holds(b, board({ m: [...up, card('C', { set: true })] }), board()), holds(b, board({ m: up }), board({ m: [card('D', { set: true })] }))], [true, false, false]);
});
