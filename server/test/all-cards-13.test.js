// Batch 65 and the shared rules with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, levelOf, ownNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { attackProblems, attacksAllowed } from '../shared/restrictions.js';
import { applyLocks } from '../shared/lockdown.js';
import { shieldFor } from '../shared/shields.js';
import { simpleBattle, notTargetedBy } from '../shared/simple-rules.js';
import { attackCosts, attackCostProblem, attackCostTotal } from '../shared/lasting-rules.js';
import { applySummonWindow } from '../shared/summon-responses.js';
import { findResponses } from '../shared/attack-responses.js';
import { applyDependsRule } from '../src/rules.js';

let id = 13950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const foe = (more) => card('Foe', { user: 'kaiba', ...more });
const spell = (name, race = 'Continuous', more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race, ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const on = (m, index = 1, side = 'hostBoard') => ({ equippedTo: { id: m.id, uid: m.uid, index, board: side } });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const at = (b, i, row = 'm1') => { const s = b[row][i]; return s.card || s; };
const negated = (r, i = 1, side = 'guestBoard') => at(applyLocks(r)[side], i).negated;
const attack = (a, t) => ({ phase: 'battle', pendingAttack: { by: 'yugi', attackerId: a.id, attackerUid: a.uid, attackerIndex: 1, targetId: t.id, targetUid: t.uid, targetIndex: 1 } });
const steps = (c) => parseActions(c).effects[0].steps;

test('Rainbow Veil and Powerhand: a monster that battled is negated until the Battle Phase ends', () => {
  const a = card('A'), t = foe();
  const now = applyLocks(room(board({ m: [a], s: [spell('Rainbow Veil', 'Equip', on(a))] }), board({ m: [t] }), attack(a, t)));
  assert.equal(at(now.guestBoard, 1).negated, 'Rainbow Veil');
  assert.equal(at(now.hostBoard, 1).negated, undefined);
  const after = applyLocks({ ...now, duel: { ...now.duel, pendingAttack: null } });
  assert.equal(at(after.guestBoard, 1).negated, 'Rainbow Veil');
  assert.equal(at(applyLocks({ ...after, duel: { ...after.duel, phase: 'main2' } }).guestBoard, 1).negated, undefined);
  const hand = card("Koa'ki Meiru Powerhand"), dark = foe({ attribute: 'DARK' }), earth = foe();
  assert.equal(negated(room(board({ m: [hand] }), board({ m: [dark] }), attack(hand, dark))), "Koa'ki Meiru Powerhand");
  assert.equal(negated(room(board({ m: [hand] }), board({ m: [earth] }), attack(hand, earth))), undefined);
  // Without the card, nothing.
  assert.equal(negated(room(board({ m: [a] }), board({ m: [t] }), attack(a, t))), undefined);
});

test('Alien Mars, Brain Golem and The Resolute Meklord Army negate only the monsters they name', () => {
  const mars = card('Alien Mars', { aCounter: true, counters: 1 });
  const r = room(board({ m: [mars] }), board({ m: [foe({ aCounter: true, counters: 1 }), foe()] }));
  assert.deepEqual([negated(r), negated(r, 2), negated(r, 1, 'hostBoard')], ['Alien Mars', undefined, undefined]);
  const g = room(board({ m: [card('Brain Golem', { attribute: 'DARK' })] }), board({ m: [foe({ attribute: 'LIGHT' }), foe()] }));
  assert.deepEqual([negated(g), negated(g, 2)], ['Brain Golem', undefined]);
  const army = () => card('Meklord Army of Wisel');
  const m = room(board({ m: [army(), { ...army(), defensePosition: true }], s: [spell('The Resolute Meklord Army')] }), board({ m: [{ ...army(), user: 'kaiba' }] }));
  assert.deepEqual([negated(m, 1, 'hostBoard'), negated(m, 2, 'hostBoard'), negated(m)], ['The Resolute Meklord Army', undefined, undefined]);
  const safe = (c) => !!shieldFor(c, { cause: 'battle', zone: 'monsters', own: m.hostBoard, other: m.guestBoard, turn: 3 });
  assert.deepEqual([safe(at(m.hostBoard, 1)), safe(at(m.hostBoard, 2))], [true, false]);
});

test('Ritual Cage: no battle damage, and no monster effect targets or destroys Ritual Monsters', () => {
  const ritual = card('R', { type: 'Ritual Effect Monster', frameType: 'ritual' }), own = board({ m: [ritual, card('B')], s: [spell('Ritual Cage')] }), other = board({ m: [foe()] });
  const hit = { damageToAttacker: 0, damageToDefender: 700 };
  assert.equal(simpleBattle(hit, foe(), ritual, { attackerBoard: other, defenderBoard: own }).damageToDefender, 0);
  assert.equal(simpleBattle(hit, foe(), at(own, 2), { attackerBoard: other, defenderBoard: own }).damageToDefender, 700);
  assert.equal(notTargetedBy(ritual, { by: foe(), own, foe: other }), 'Ritual Cage');
  assert.equal(notTargetedBy(ritual, { by: spell('S'), own, foe: other }), null);
  assert.ok(shieldFor(ritual, { cause: 'effect', by: foe(), zone: 'monsters', own, other, turn: 3 }));
  assert.equal(shieldFor(ritual, { cause: 'effect', by: trap('T'), zone: 'monsters', own, other, turn: 3 }), null);
});

test('Canyon doubles the damage from attacking a Rock in Defense Position', () => {
  const b = board({ s: [gone, gone, gone, gone, gone, spell('Canyon', 'Field')] }), hit = { damageToAttacker: 400, damageToDefender: 0 };
  const dmg = (t, boards) => simpleBattle(hit, card('A'), t, boards).damageToAttacker;
  const rock = foe({ race: 'Rock', defensePosition: true });
  assert.deepEqual([dmg(rock, { attackerBoard: board(), defenderBoard: b }), dmg({ ...rock, defensePosition: false }, { attackerBoard: board(), defenderBoard: b }), dmg(rock, { attackerBoard: board(), defenderBoard: board() })], [800, 400, 400]);
});

test('attacks: what Mist Valley Falcon and Hydra Viper cost, and when Worm Rakuyeh can', () => {
  const cost = (name) => attackCosts({ mine: board(), theirs: board(), attacker: card(name) });
  assert.equal(attackCostTotal(cost('Mist Valley Falcon')).bounce, 1);
  assert.match(attackCostProblem(cost('Mist Valley Falcon'), { lifePoints: 8000, cards: 0 }), /another card/);
  assert.equal(attackCostProblem(cost('Mist Valley Falcon'), { lifePoints: 8000, cards: 1 }), null);
  const viper = attackCostTotal(cost('Hydra Viper'));
  assert.deepEqual([viper.tribute, viper.race], [1, 'Aqua']);
  assert.equal(attackCostTotal(cost('Anyone')).bounce, 0);
  assert.equal(attacksAllowed(card('Hydra Viper', { desc: 'This card can attack 3 times during each Battle Phase.' })), 3);
  const tries = (more, duel = {}) => { const a = card('Worm Rakuyeh', more), mine = board({ m: [a] }); return attackProblems({ attacker: a, attackerIndex: 1, target: null, mine, theirs: board(), turn: 3, duel: { turn: 3, phase: 'battle', turnPlayer: 'yugi', attacks: [], ...duel } }).join(' '); };
  assert.match(tries({}), /flipped face-up/);
  assert.doesNotMatch(tries({ flippedTurn: 3 }), /flipped face-up/);
  assert.match(tries({ name: 'B' }, { locks: [{ kind: 'onlyNamedAttack', named: 'Artifact', by: 'yugi', turn: 3 }] }), /only "Artifact" monsters/);
  assert.doesNotMatch(tries({ name: 'Artifact Moralltach' }, { locks: [{ kind: 'onlyNamedAttack', named: 'Artifact', by: 'yugi', turn: 3 }] }), /Artifact" monsters/);
});

test('Torapart: no Trap answers an attack by a Synchro Monster made with it', () => {
  const syn = card('S', { type: 'Synchro Monster', frameType: 'synchro', materialsUsed: [{ name: 'Torapart' }] }), mirror = trap('Mirror Force', { user: 'kaiba', set: true, setTurn: 1, desc: "When an opponent's monster declares an attack: Destroy all your opponent's Attack Position monsters." });
  const was = room(board({ m: [syn] }), board({ s: [mirror] }), { phase: 'battle' });
  const next = { ...was, duel: { ...was.duel, pendingAttack: { by: 'yugi', attackerId: syn.id, attackerUid: syn.uid, attackerIndex: 1, targetId: null, targetIndex: null } } };
  const now = applyDependsRule(was, next);
  assert.equal(now.duel.pendingAttack.lockTraps, true);
  const options = (p) => findResponses({ board: now.guestBoard, duel: now.duel, pending: p, room: now }).length;
  assert.deepEqual([options(now.duel.pendingAttack), options(next.duel.pendingAttack)], [0, 1]);
});

test('no window opens after a Summon with Kogarashi, Eachtar or Evo-Karma', () => {
  const answer = trap('Torrential Tribute', { user: 'kaiba', set: true, setTurn: 1, desc: 'When a monster(s) is Summoned: Destroy all monsters on the field.' });
  const opens = (m, s = []) => { const was = room(board({ s }), board({ s: [answer] })); return !!applySummonWindow(was, { ...was, hostBoard: board({ m: [m], s }) }).duel.pendingSummon; };
  const syn = (more) => card('S', { type: 'Synchro Monster', frameType: 'synchro', specialSummoned: true, summonedTurn: 3, ...more });
  assert.equal(opens(syn({})), true);
  assert.equal(opens(syn({ materialsUsed: [{ name: 'Blackwing - Kogarashi the Wanderer' }] })), false);
  assert.equal(opens(syn({ materialsUsed: [{ name: 'Noble Knight Eachtar' }] })), true);
  assert.equal(opens(syn({ name: 'Ignoble Knight, Noble Knight', materialsUsed: [{ name: 'Noble Knight Eachtar' }] })), false);
  const evo = card('Evolsaur', { specialSummoned: true, summonedTurn: 3, summonedBy: { name: 'Evoltile Westlo' } });
  assert.deepEqual([opens(evo), opens(evo, [spell('Evo-Karma')])], [true, false]);
});

test('Resonance Device, Venom Burn and Worm Linx', () => {
  const a = card('A', { level: 4, levelNow: 6 }), b = card('B', { level: 3 }), mine = board({ m: [a, b] });
  const picked = (c, index) => ({ side: 'mine', zone: 'monsters', index, id: c.id, uid: c.uid, card: c });
  const step = withCount(steps(spell('Resonance Device', 'Normal'))[1], mine, [picked(a, 1)], 1, null, { theirs: board() });
  assert.deepEqual([step.pick.filter.race, step.pick.filter.attribute], ['Warrior', 'EARTH']);
  assert.equal(levelOf(at(applyStep({ mine, theirs: board(), step, picks: [picked(b, 2)], turn: 3 }).mine, 2)), 6);
  const burn = withCount(steps(trap('Venom Burn'))[1], mine, [{ card: card('V', { counters: 3 }) }], 1, null, { theirs: board() });
  assert.deepEqual([burn.who, burn.amount], ['opponent', -2100]);
  const linx = parseActions(card('Worm Linx')).effects[0];
  assert.match(ownNeedsProblem(linx, board(), card('Worm Linx'), { turn: 3 }), /flipped/);
  assert.equal(ownNeedsProblem(linx, board(), card('Worm Linx', { flippedTurn: 2 }), { turn: 3 }), null);
});

test("Tuner's Barrier lasts through the next turn; Evo-Miracle fits only Evoltile Summons", () => {
  const t = card('T', { type: 'Tuner Monster' }), mine = board({ m: [t] });
  const saved = applyStep({ mine, theirs: board(), step: steps(trap("Tuner's Barrier"))[0], picks: [{ side: 'mine', zone: 'monsters', index: 1, id: t.id, uid: t.uid, card: t }], turn: 3 }).mine;
  const kill = (turn) => at(applyStep({ mine: saved, theirs: board(), step: { do: 'move', to: 'graveyard', destroy: true, pick: { from: ['monsters'], side: 'mine', filter: {}, n: 1 } }, picks: [{ side: 'mine', zone: 'monsters', index: 1, id: t.id, uid: t.uid, card: at(saved, 1) }], turn }).mine, 1).exists;
  assert.deepEqual([kill(3), kill(4), kill(5)], [true, true, false]);
  const filter = { summonedByNamed: 'Evoltile' };
  assert.deepEqual([matchesFilter(card('E', { summonedBy: { name: 'Evoltile Westlo' } }), filter), matchesFilter(card('E'), filter)], [true, false]);
});
