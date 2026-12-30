// Round 64: cards that lacked one sentence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findActivationResponses, shutTargets } from '../shared/activation-responses.js';
import { parseActions } from '../shared/card-actions.js';
import { attackProblems, applyRestrictions, restrictionsOf } from '../shared/restrictions.js';
import { battleRuleOf } from '../shared/stat-rules.js';
import { applyRoomRules } from '../src/rules.js';
import { runEffect } from '../scripts/bot-brain.js';
import { battleStats } from '../shared/stats.js';
import fs from 'node:fs';
let id = 63950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const st = (name, more = {}) => card(name, { type: /Trap/.test(more.type || '') ? more.type : 'Trap Card', race: 'Normal', frameType: 'trap', level: undefined, atk: undefined, def: undefined, ...more });
const against = (source, mine, duel = {}) => {
  const kind = /Monster/.test(source.type) ? 'monster' : /Trap/.test(source.type) ? 'trap' : 'spell';
  const c = { ...source, user: 'kaiba' };
  const theirs = board(kind === 'monster' ? { m: [c] } : { s: [c] });
  const pending = { by: 'kaiba', board: 'guestBoard', kind, name: c.name, id: c.id, uid: c.uid, zone: kind === 'monster' ? 'monsters' : 'spelltraps', index: 1, at: 100, turn: 3 };
  return room(mine, theirs, { turnPlayer: 'kaiba', pendingActivation: pending, ...duel });
};
const optionsOf = (r) => findActivationResponses({ board: r.hostBoard, duel: r.duel, pending: r.duel.pendingActivation, room: r });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const set = (name, race = 'Counter', more = {}) => trap(name, { race, set: true, setTurn: 1, ...more });
const off = (c, more = {}) => ({ ...c, exists: false, ...more });
const names = (list) => list.map((c) => c.name).sort();
const lib = JSON.parse(fs.readFileSync(new URL('../data/card-library/cards.json', import.meta.url), 'utf8'));
const real = (name, more = {}) => { const c = (Array.isArray(lib) ? lib : Object.values(lib)).find((x) => x.name === name); return card(name, { ...c, id: c.id, ...more }); };
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const io = { take: async () => null, draw: async () => null, put: async () => {} };
const upNames = (b) => b.m1.map((s) => s.card || s).filter((c) => c.exists).map((c) => c.name);

test("Night Beam: the targeted card can't answer, another one can; Mobius only with a WATER Tribute", () => {
  const e = parseActions({ name: 'Night Beam', type: 'x', desc: 'x' }).effects[0];
  assert.deepEqual([e.steps.map((s) => s.do), e.steps[0].cost, shutTargets(e, null)], [['choose', 'move'], true, true]);
  const a = set('Trap of Board Eraser'), b = set('Trap of Board Eraser'), r = against(spellCard('Night Beam', { user: 'kaiba' }), board({ s: [a, b] }));
  assert.equal(optionsOf(r).length, 2);
  r.duel.pendingActivation.shut = [a.uid || a.id];
  assert.deepEqual(optionsOf(r).map((o) => o.index), [2]);
  const m = parseActions({ name: 'Mobius the Mega Monarch', type: 'x', desc: 'x' }).effects.find((x) => x.shutsTargets);
  assert.deepEqual([shutTargets(m, { tributes: [{ attribute: 'WATER' }] }), shutTargets(m, { tributes: [{ attribute: 'FIRE' }] }), m.steps[0].pick.n], [true, false, 3]);
});

test('Sargasso Lighthouse: in the graveyard, no damage from Sargasso the D.D. Battlefield', async () => {
  const step = parseActions({ name: 'Sargasso the D.D. Battlefield', type: 'x', desc: 'x' }).effects[0].steps[0];
  const run = (graveyard) => runEffect({ card: { name: 'Sargasso' }, effect: { steps: [step], from: [] }, mine: board({ lifePoints: 8000, graveyard }), theirs: board({ lifePoints: 8000 }), self: null, me: 'yugi', opponent: 'kaiba', io, turn: 3 });
  assert.equal((await run([])).mine.lifePoints, 7500);
  assert.equal((await run([off(card('Sargasso Lighthouse'))])).mine.lifePoints, 8000);
});

test('Winged Kuriboh LV9: a Spell that was face-up is banished; one discarded goes to the graveyard', () => {
  const owl = real('Winged Kuriboh LV9'), played = spellCard('Pot of Greed'), held = spellCard('Raigeki');
  const before = room(board({ m: [owl], s: [played], hand: [off(held)] }), board());
  const after = applyRoomRules(before, { ...structuredClone(before), hostBoard: { ...structuredClone(before.hostBoard), st: board().st, hand: [], graveyard: [off(played), off(held)] } }, { by: 'yugi' }).hostBoard;
  assert.deepEqual([names(after.graveyard), names(after.banishedZone)], [['Raigeki'], ['Pot of Greed']]);
});

test("Voltech Dragon: Batteryman C gives piercing, Batteryman D lets it negate a Spell or Trap", () => {
  const dragon = (name) => real('Super-Electromagnetic Voltech Dragon', { tributeSummoned: true, tributes: [{ name }] });
  const hit = (name) => applyRestrictions({ defending: true, damageToDefender: 0, damageToAttacker: 0, targetDestroyed: true, attackerDestroyed: false }, { ...dragon(name), atk: 2400 }, card('Wall', { def: 1000, defensePosition: true, user: 'kaiba' }), { attackerBoard: board(), defenderBoard: board(), turn: 3 }).damageToDefender;
  assert.deepEqual([hit('Batteryman C'), hit('Batteryman D')], [1400, 0]);
  const answers = (name) => optionsOf(against(spellCard('Smashing Ground', { user: 'kaiba' }), board({ m: [dragon(name)] }))).length;
  assert.deepEqual([answers('Batteryman D'), answers('Batteryman C')], [1, 0]);
});

test('Rampart Blaster: attacks from Defense Position only at an empty field, for half its ATK', () => {
  const r = card('Elemental HERO Rampart Blaster', { atk: 2000, def: 2500, defensePosition: true });
  const tries = (theirs, more = {}) => attackProblems({ attacker: { ...r, ...more }, attackerIndex: 1, target: null, mine: board({ m: [r] }), theirs, turn: 3, duel: { turn: 3, turnPlayer: 'yugi' } }).filter((p) => /Defense Position only/.test(p)).length;
  assert.deepEqual([tries(board()), tries(board({ m: [card('Foe')] })), tries(board({ m: [card('Foe')] }), { defensePosition: false })], [0, 1, 0]);
  assert.equal(battleRuleOf(r).change({ isSelf: true, attacking: true, me: r }).atk, -1000);
  assert.equal(battleRuleOf(r).change({ isSelf: true, attacking: true, me: { ...r, defensePosition: false } }), null);
});

test('Scrap Shark is destroyed, and Karood gets one counter, when another effect is activated', () => {
  const shark = card('Scrap Shark'), stone = card('Spellstone Sorcerer Karood'), other = card('Other', { user: 'kaiba' });
  const before = room(board({ m: [shark, stone] }), board({ m: [other] }));
  const use = (from, c, kind, at) => applyRoomRules(from, { ...structuredClone(from), duel: { ...structuredClone(from.duel), pendingActivation: { by: 'kaiba', board: 'guestBoard', kind, name: c.name, id: c.id, uid: c.uid, zone: 'monsters', index: 1, at, turn: 3 } } }, { by: 'kaiba' });
  const after = use(before, other, 'monster', 50), stoneOf = (r) => r.hostBoard.m1.map((s) => s.card || s).find((c) => c.name === stone.name);
  assert.deepEqual([upNames(after.hostBoard), names(after.hostBoard.graveyard), stoneOf(after).counters], [['Spellstone Sorcerer Karood'], ['Scrap Shark'], 1]);
  assert.equal(stoneOf(use(room(board({ m: [stone] }), board({ m: [other] })), other, 'spell', 51)).counters || 0, 0);
  assert.equal(stoneOf(use(room(board({ m: [stone] }), board({ m: [other] })), stone, 'monster', 52)).counters || 0, 0);
});

test('Rank-Up-Magic Astral Force stops other Special Summons that turn', () => {
  assert.ok(restrictionsOf(real('Rank-Up-Magic Astral Force')).locksWhenUsed.includes('noSpecialSummon'));
});

test("A monster's effect nobody could answer still counts as used this turn", () => {
  const m = card('Foe', { user: 'kaiba', desc: 'You cannot Special Summon the turn you activate this effect.' }), before = room(board(), board({ m: [m] }));
  const after = applyRoomRules(before, { ...structuredClone(before), duel: { ...structuredClone(before.duel), pendingActivation: { by: 'kaiba', board: 'guestBoard', kind: 'monster', name: m.name, id: m.id, uid: m.uid, zone: 'monsters', index: 1, at: 60, turn: 3 } } }, { by: 'kaiba' });
  assert.equal(after.duel.pendingActivation, null);
  assert.deepEqual([after.duel.did.kaiba.activated, after.duel.locks.map((l) => [l.by, l.kind])], [[m.id], [['kaiba', 'noSpecialSummon']]]);
});

test('Battle-only ATK changes count on a direct attack', () => {
  const atk = (c, foe = board()) => battleStats(room(board({ m: [c] }), foe), { attackerBoard: 'hostBoard', attackerIndex: 1, defenderBoard: 'guestBoard', targetIndex: null }).attacker.atk;
  assert.equal(atk(real('Elemental HERO Rampart Blaster', { defensePosition: true })), 1000);
  assert.equal(atk(real('Elemental HERO Rampart Blaster')), 2000);
  assert.equal(atk(real('Cyberdark Edge'), board({ m: [card('Foe', { user: 'kaiba' })] })), 400);
});
