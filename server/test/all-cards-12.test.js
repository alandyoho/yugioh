// Batch 64 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, boardNeedsProblem, levelOf, treatedAs } from '../shared/card-actions.js';
import { attackProblems, phaseProblem } from '../shared/restrictions.js';
import { applyDeclaredRule, lastingPositionProblem } from '../shared/lasting-rules.js';
import { topLockProblems } from '../shared/top-rules.js';
import { countdownOf, countdownTurn } from '../shared/countdowns.js';
import { findActivationResponses } from '../shared/activation-responses.js';

let id = 12950;
const card = (name, more = {}) => ({ id: ++id, uid: `e${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Equip', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };

const kind = (r, i = 1, side = 'hostBoard') => at(applyDeclaredRule(r)[side], i);
const lock = (kindOf, by, more = {}) => ({ locks: [{ kind: kindOf, by, turn: 3, source: 'It', ...more }] });

test('a declared Attribute lasts until the End Phase, then the printed one is back', () => {
  const m = card('A', { kindNow: { attribute: 'FIRE' }, kindTurn: 3 });
  const now = applyDeclaredRule(room(board({ m: [m] }), board()));
  assert.equal(at(now.hostBoard, 1).attribute, 'FIRE');
  assert.equal(at(applyDeclaredRule({ ...now, duel: { ...now.duel, phase: 'end' } }).hostBoard, 1).attribute, 'EARTH');
  assert.equal(at(applyDeclaredRule({ ...now, duel: { ...now.duel, turn: 4 } }).hostBoard, 1).attribute, 'EARTH');
  // Homunculus: for good.
  assert.equal(kind(room(board({ m: [card('B', { kindNow: { attribute: 'FIRE' } })] }), board(), { turn: 9 })).attribute, 'FIRE');
});

test('Hero Mask gives the name of the card just sent', () => {
  const steps = parseActions(card('Hero Mask', { type: 'Spell Card', race: 'Normal' })).effects[0].steps;
  const m = card('A'), mine = board({ m: [m] });
  const mark = withCount(steps[1], mine, [{ card: card('Elemental HERO Avian') }], 1, null, { turn: 3 });
  const done = applyStep({ mine, theirs: board(), step: mark, picks: [{ side: 'mine', zone: 'monsters', index: 1, id: m.id, uid: m.uid, card: m }], turn: 3 });
  assert.deepEqual(treatedAs(at(done.mine, 1)), ['Elemental HERO Avian']);
});

test('the Noble Knights and Stygian Dirge change Levels only while they apply', () => {
  const borz = card('Noble Knight Borz', { attribute: 'LIGHT' }), arms = spell('Noble Arms - Arfeudutyr', 'Equip', on(borz));
  const r = applyDeclaredRule(room(board({ m: [borz], s: [arms] }), board()));
  assert.deepEqual([at(r.hostBoard, 1).attribute, levelOf(at(r.hostBoard, 1))], ['DARK', 5]);
  const bare = applyDeclaredRule({ ...r, hostBoard: { ...r.hostBoard, st: board().st } });
  assert.deepEqual([at(bare.hostBoard, 1).attribute, levelOf(at(bare.hostBoard, 1))], ['LIGHT', 4]);
  const dirge = card('Stygian Dirge', { type: 'Trap Card', race: 'Continuous' });
  const low = room(board({ m: [card('A')], s: [dirge] }), board({ m: [foe({ level: 7 }), foe({ level: 1 })] }));
  assert.deepEqual([kind(low, 1, 'guestBoard').level, kind(low, 2, 'guestBoard').level, kind(low).level], [6, 1, 4]);
});

test('Photon Satellite adds two Levels together', () => {
  const sat = card('Photon Satellite', { level: 1 }), other = card('Photon Thrasher', { level: 4 }), mine = board({ m: [sat, other] });
  const step = parseActions(sat).effects[0].steps[0];
  const done = applyStep({ mine, theirs: board(), step, self: { side: 'mine', zone: 'monsters', index: 1, card: sat }, picks: [{ side: 'mine', zone: 'monsters', index: 2, id: other.id, uid: other.uid, card: other }], turn: 3 });
  assert.deepEqual([levelOf(at(done.mine, 1)), levelOf(at(done.mine, 2))], [5, 5]);
});

test('locks: only the player they are on', () => {
  const trap = spell('Some Trap', 'Normal', { type: 'Trap Card' }), m = card('A');
  const r = (duel) => room(board({ m: [m], s: [trap] }), board(), duel);
  const says = (c, duel, user = 'yugi', action = 'activate', b = board()) => topLockProblems({ ...r(duel), guestBoard: b }, user, { kind: action, card: c }).join();
  assert.match(says(trap, lock('noSpellTrapMine', 'yugi')), /can't activate or Set/);
  assert.equal(says(trap, lock('noSpellTrapMine', 'kaiba')), '');
  assert.equal(says(trap, lock('noSpellTrapMine', 'yugi', { activateOnly: true }), 'yugi', 'set'), '');
  assert.match(says(m, lock('noMonsterEffects', 'yugi')), /can't activate their effects/);
  assert.match(says(m, {}, 'yugi', 'activate', board({ m: [card('Angel O7', { tributeSummoned: true })] })), /Angel O7/);
  assert.equal(says(m, {}, 'yugi', 'activate', board({ m: [card('Angel O7')] })), '');
});

test('field rules: Terminal World, Machina Sniper, Morphtronic Bind, a monster that can no longer attack', () => {
  assert.match(phaseProblem('main2', {}, 'yugi', [board(), board({ s: [spell('Terminal World', 'Continuous')] })]), /Main Phase 2/);
  assert.equal(phaseProblem('main2', {}, 'yugi', [board(), board()]), null);
  const a = card('A'), attack = (attacker, mine, theirs, target) => attackProblems({ attacker, attackerIndex: 1, target, mine, theirs, turn: 3, duel: { turn: 3 } }).join();
  const gear = foe({ name: 'Machina Soldier' }), sniper = foe({ name: 'Machina Sniper' });
  assert.match(attack(a, board({ m: [a] }), board({ m: [gear, sniper] }), gear), /Machina Sniper/);
  assert.equal(attack(a, board({ m: [a] }), board({ m: [gear, sniper] }), sniper), '');
  const bound = card('B', { cannotAttack: true });
  assert.match(attack(bound, board({ m: [bound] }), board({ m: [gear] }), gear), /stops this monster/);
  const bind = board({ m: [foe({ name: 'Morphtronic Celfon' })], s: [card('Morphtronic Bind', { type: 'Trap Card', race: 'Continuous' })] });
  assert.match(attack(a, board({ m: [a] }), bind, at(bind, 1)), /Morphtronic Bind/);
  assert.match(lastingPositionProblem(a, [board({ m: [a] }), bind]), /Morphtronic Bind/);
  assert.equal(lastingPositionProblem(card('C', { level: 3 }), [board(), bind]), null);
});

test('Psychic Trigger needs the lower LP; Chivalry answers only in the Battle Phase', () => {
  const e = parseActions(spell('Psychic Trigger', 'Normal', { type: 'Trap Card' })).effects[0];
  assert.match(boardNeedsProblem(e, board(), board(), null), /lower/);
  const psychic = () => card('Mind', { race: 'Psychic', exists: false }); // (its 2 targets)
  assert.equal(boardNeedsProblem(e, { ...board(), lifePoints: 100, graveyard: [psychic(), psychic()] }, board(), null), null);
  const set = card('Chivalry', { type: 'Trap Card', race: 'Counter', set: true, setTurn: 1 });
  const ask = (phase) => findActivationResponses({ board: board({ s: [set] }), duel: { turn: 3, phase, turnPlayer: 'kaiba' }, pending: { by: 'kaiba', board: 'guestBoard', kind: 'monster', name: 'Foe', id: 1, zone: 'monsters', index: 1, at: 1, turn: 3 }, room: room(board({ s: [set] }), board({ m: [foe()] })) }).length;
  assert.deepEqual([ask('battle'), ask('main1')], [1, 0]);
});

test("Depth Amulet goes in the opponent's 3rd End Phase, that turn's own counted", () => {
  const c = countdownOf({ desc: "Destroy this card during your opponent's 3rd End Phase after activation." });
  assert.equal(countdownTurn(c, { activatedTurn: 4, ownTurn: false }), 8);
  assert.equal(countdownTurn(c, { activatedTurn: 3, ownTurn: true }), 8);
});

test('Genex Spare needs another "Genex" monster', () => {
  const spare = card('Genex Spare'), e = parseActions(spare).effects[0];
  assert.match(boardNeedsProblem(e, board({ m: [spare] }), board(), spare), /Genex/);
  assert.equal(boardNeedsProblem(e, board({ m: [spare, card('Genex Controller')] }), board(), spare), null);
});
