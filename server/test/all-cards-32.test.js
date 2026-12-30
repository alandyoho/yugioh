// Batch 84: once-a-turn shields that change ATK, Chains of 2 or more, delayed effects on a whole Type
// or on Life Points, and Levels matched by ATK or DEF.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, candidates, withCount, applyStep, ownNeedsProblem, boardNeedsProblem, matchesFilter } from '../shared/card-actions.js';
import { applyRestrictions, materialBlock } from '../shared/restrictions.js';
import { markSaved } from '../shared/shields.js';
import { applyLaterRule, laterEntry } from '../shared/later.js';
import { findTriggers } from '../shared/triggers.js';
import { turnLocksOf } from '../shared/turn-locks.js';

let id = 31950;
const card = (name, more = {}) => ({ id: ++id, uid: `f${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1500, def: 1000, desc: 'x', exists: true, set: false, user: 'yugi', ...more });
const trap = (name, more = {}) => card(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', ...more });
const gone = { exists: false };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [gone, ...Array.from({ length: 5 }, (_, i) => m[i] || gone)], st: [gone, ...Array.from({ length: 6 }, (_, i) => s[i] || gone)], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard, guestBoard, duel: { startedAt: 1, turn: 3, phase: 'main1', turnPlayer: 'yugi', log: [], ...duel } });
const GONE = { exists: false };
const effectsOf = (name) => parseActions(card(name)).effects;
const spellCard = (name, more = {}) => card(name, { type: 'Spell Card', frameType: 'spell', race: 'Normal', ...more });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, ...more });
const clash = { attackerDestroyed: false, targetDestroyed: true, damageToDefender: 0, damageToAttacker: 0 };

test('Molting Escape saves its monster once a turn, for 300 ATK each time', () => {
  const snake = card('Snake', { race: 'Reptile' }), foe = card('Foe', { user: 'kaiba', atk: 2500 });
  const escape = spellCard('Molting Escape', { race: 'Equip', equippedTo: { id: snake.id, uid: snake.uid } });
  const mine = board({ m: [snake], s: [escape] }), theirs = board({ m: [foe] });
  const r = applyRestrictions(clash, foe, snake, { attackerBoard: theirs, defenderBoard: mine, turn: 3 });
  assert.equal(r.targetDestroyed, false);
  const after = markSaved(snake, r.turn, r.saved[0].after);
  assert.equal(after.gained.atk, 300);
  assert.equal(applyRestrictions(clash, foe, after, { attackerBoard: theirs, defenderBoard: board({ m: [after], s: [escape] }), turn: 3 }).targetDestroyed, true);
});

test('Trust Guardian: only for a Level 7 or higher Synchro Monster, which it saves for 400 ATK and DEF', () => {
  const guardian = card('Trust Guardian', { desc: 'This card cannot be used as a Synchro Material Monster, except for the Synchro Summon of a Level 7 or higher Synchro Monster. Once per turn, that Synchro Monster cannot be destroyed by battle.' });
  const synchro = (level) => card('Big', { type: 'Synchro Monster', frameType: 'synchro', level });
  assert.match(materialBlock(guardian, 'synchro', synchro(6)), /Level 7/);
  assert.equal(materialBlock(guardian, 'synchro', synchro(7)), null);
  const foe = card('Foe', { user: 'kaiba', atk: 3000 }), made = { ...synchro(8), materialsUsed: [{ name: 'Trust Guardian' }] };
  const r = applyRestrictions(clash, foe, made, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m: [made] }), turn: 3 });
  assert.equal(r.targetDestroyed, false);
  assert.deepEqual(r.saved[0].after, { atk: -400, def: -400 });
  const plain = synchro(8);
  assert.equal(applyRestrictions(clash, foe, plain, { attackerBoard: board({ m: [foe] }), defenderBoard: board({ m: [plain] }), turn: 3 }).targetDestroyed, true);
});

test('Man Beast of Ares gains ATK after a Chain of 2 or more', () => {
  const ares = card('Man Beast of Ares'), mine = board({ m: [ares] });
  const on = (n) => findTriggers(room(mine, board()), room(mine, board(), n ? { longChain: { at: 9, n, distinct: true } } : {}), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === ares.name).length;
  assert.equal(on(2), 1);
  assert.equal(on(3), 1);
  assert.equal(on(0), 0);
  const iris = card('Iris, the Earth Mother');
  const its = board({ m: [iris] });
  const its3 = (n) => findTriggers(room(its, board()), room(its, board(), { longChain: { at: 9, n, distinct: true } }), { me: 'yugi', board: 'hostBoard' }).length;
  assert.deepEqual([its3(2), its3(3)], [0, 1], 'Iris still needs 3');
});

test('Star Light, Star Bright: the monsters with the same ATK or DEF take its Level', () => {
  const [, step] = effectsOf('Star Light, Star Bright')[0].steps;
  const chosen = card('Chosen', { level: 7, atk: 1000, def: 500 });
  const mine = board({ m: [chosen, card('Same ATK', { atk: 1000, def: 1 }), card('Same DEF', { atk: 1, def: 500 }), card('Crossed', { atk: 500, def: 1000 })] });
  const last = [{ side: 'mine', zone: 'monsters', index: 1, card: chosen }];
  const now = withCount(step, mine, last, 1, null, { theirs: board(), turn: 3 });
  const picks = candidates({ mine, theirs: board(), step: now });
  assert.deepEqual(picks.map((p) => p.card.name), ['Chosen', 'Same ATK', 'Same DEF']);
  const after = run(now, mine, board(), picks).mine.m1;
  assert.deepEqual([1, 2, 3, 4].map((i) => after[i].levelNow ?? after[i].level), [7, 7, 7, 4]);
});

test('Xyz Double Back: an Xyz Monster destroyed this turn, then one with no more ATK', () => {
  const fx = effectsOf('Xyz Double Back')[0], [first, second] = fx.steps;
  const left = (turn) => ({ from: 'field', to: 'graveyard', turn, destroyed: true });
  const xyz = (name, turn) => card(name, { exists: false, frameType: 'xyz', type: 'XYZ Monster', atk: 2000, destroyedTurn: turn, left: left(turn) });
  const now = xyz('Now', 3), mine = board({ graveyard: [now, xyz('Before', 2), card('Weak', { exists: false, atk: 2000 }), card('Strong', { exists: false, atk: 2100 })] });
  const ready = withCount(first, mine, [], 0, null, { theirs: board(), turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step: ready }).map((p) => p.card.name), ['Now']);
  const rest = { ...mine, graveyard: mine.graveyard.filter((c) => c !== now) };
  const next = withCount(second, rest, [{ side: 'mine', zone: 'graveyard', index: 0, card: now }], 1, null, { theirs: board(), turn: 3 });
  assert.deepEqual(candidates({ mine: rest, theirs: board(), step: next }).map((p) => p.card.name).sort(), ['Before', 'Weak']);
  assert.ok(boardNeedsProblem(fx, { ...mine, m1: board({ m: [card('Mine')] }).m1 }, board()));
});

test("Sabatiel: the highest ATK on the field, whoever's it is", () => {
  const step = effectsOf("Sabatiel - The Philosopher's Stone")[1].steps[2];
  assert.equal(withCount(step, board({ m: [card('A')] }), [], 0, null, { theirs: board({ m: [card('B', { atk: 2800 })] }), turn: 3 }).atk, 2800);
});

test('Sabatiel: once it has banished itself, both other copies can still be paid', () => {
  const copy = () => spellCard("Sabatiel - The Philosopher's Stone", { id: 77, exists: false });
  const used = copy(), mine = board({ graveyard: [copy(), copy()] });
  const step = effectsOf(used.name)[1].steps[1], self = { side: 'mine', zone: 'graveyard', index: 0, id: 77, card: used };
  assert.equal(candidates({ mine, theirs: board(), step, self }).length, 2);
  assert.equal(candidates({ mine: { ...mine, graveyard: [used, ...mine.graveyard] }, theirs: board(), step, self }).length, 2);
});

test('Armored Axon Kicker: a monster with ATK up to half of the one it destroyed', () => {
  const step = effectsOf('Armored Axon Kicker').find((e) => e.trigger === 'battleKill').steps[2];
  const mine = board({ graveyard: [card('Fits', { exists: false, atk: 1200 }), card('Not', { exists: false, atk: 1300 })] });
  const now = withCount(step, mine, [{ side: 'theirs', zone: 'graveyard', index: 0, card: card('Lost', { atk: 2500 }) }], 0, null, { theirs: board(), turn: 3 });
  assert.deepEqual(candidates({ mine, theirs: board(), step: now }).map((p) => p.card.name), ['Fits']);
});

test('The Dragon Dwelling in the Deep: 200 ATK for each counter it had', () => {
  const dragon = card('The Dragon Dwelling in the Deep', { race: 'Sea Serpent', counters: 3 }), fish = card('Fish', { race: 'Fish' });
  const before = room(board({ m: [dragon, fish] }), board());
  for (const [pile, to] of [['graveyard', 'graveyard'], ['banishedZone', 'banished'], ['hand', 'hand']]) {
    const off = { ...dragon, exists: false, counters: 0, left: { from: 'field', to, turn: 3, counters: 3 } };
    const after = room(board({ m: [gone, fish], [pile]: [off] }), board());
    assert.equal(findTriggers(before, after, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === dragon.name).length, 1, pile);
    const step = effectsOf(dragon.name)[1].steps[0];
    assert.equal(withCount(step, after.hostBoard, [], 0, null, { theirs: board(), turn: 3, self: { zone: pile, index: 0, card: off } }).atk, 600);
  }
});

test('Sonic Boom: every Machine you control is destroyed in the End Phase', () => {
  const step = effectsOf('Sonic Boom')[0].steps.find((s) => s.do === 'later');
  const beast = card('Mecha Phantom Beast Tetherwolf', { race: 'Machine' }), mine = board({ m: [beast, card('Late', { race: 'Machine' }), card('Warrior')] }), theirs = board({ m: [card('Theirs', { race: 'Machine', user: 'kaiba' })] });
  const start = room(mine, theirs, { phase: 'main2' });
  const armed = { ...start, duel: { ...start.duel, later: [laterEntry(start.duel, step, { me: 'yugi', ids: [beast.uid], source: 'Sonic Boom' })] } };
  const out = applyLaterRule(armed, { ...armed, duel: { ...armed.duel, phase: 'end' } });
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), [beast.name, 'Late']);
  assert.equal(out.guestBoard.m1[1].name, 'Theirs');
});

test('Message in a Bottle: 4000 LP in the End Phase, unless you Xyz Summoned', () => {
  const step = effectsOf('Message in a Bottle')[0].steps.find((s) => s.do === 'later');
  const start = room(board({ m: [card('A')] }), board(), { phase: 'main1' });
  const armed = { ...start, duel: { ...start.duel, later: [laterEntry(start.duel, step, { me: 'yugi', ids: ['x'], source: 'Message in a Bottle' })] } };
  const end = (r) => applyLaterRule(r, { ...r, duel: { ...r.duel, phase: 'end' } });
  assert.equal(end(armed).hostBoard.lifePoints, 4000);
  assert.equal(end(armed).guestBoard.lifePoints, 8000);
  const xyz = card('Made', { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [card('A'), card('B')] });
  const made = applyLaterRule(armed, { ...armed, hostBoard: board({ m: [xyz] }) });
  assert.equal(made.duel.later.length, 0);
  assert.equal(end(made).hostBoard.lifePoints, 8000);
});

test('Message in a Bottle: only Xyz Monsters can be Special Summoned that turn', () => {
  const desc = 'Target 3 monsters with different Levels in your Graveyard; Special Summon all 3 of them. You cannot Special Summon any other monsters, except by Xyz Summon, during the turn you activate this card.';
  const [lock] = turnLocksOf(spellCard('Message in a Bottle', { desc }));
  assert.equal(lock.kind, 'noSpecialSummon');
  assert.equal(matchesFilter(card('X', { type: 'XYZ Monster', frameType: 'xyz' }), lock.except), true);
  assert.equal(matchesFilter(card('Y'), lock.except), false);
});

test('Red-Headed Oni: only from the Graveyard by a Zombie monster', () => {
  const fx = effectsOf('Red-Headed Oni')[0];
  const oni = (by, from) => card('Red-Headed Oni', { summonedBy: by, summonedFrom: from });
  // Targeting itself: the steps on "that monster" can still find it.
  const me = card('Red-Headed Oni', { race: 'Zombie' }), step = fx.steps.find((s) => s.do === 'level');
  assert.equal(candidates({ mine: board({ m: [me] }), theirs: board(), step, self: { side: 'mine', zone: 'monsters', index: 1, card: me } }).length, 1);
  const zombie = { name: 'Goblin Zombie', type: 'Effect Monster', race: 'Zombie' };
  assert.equal(ownNeedsProblem(fx, board(), oni(zombie, 'graveyard'), { turn: 3 }, board()), null);
  assert.ok(ownNeedsProblem(fx, board(), oni(zombie, 'hand'), { turn: 3 }, board()));
  assert.ok(ownNeedsProblem(fx, board(), oni({ name: 'Call', type: 'Trap Card' }, 'graveyard'), { turn: 3 }, board()));
});

test('Evilswarm Thunderbird comes back next Standby Phase with 300 more ATK', () => {
  const step = effectsOf('Evilswarm Thunderbird')[0].steps[1];
  const bird = card('Evilswarm Thunderbird', { exists: false }), start = room(board({ banishedZone: [bird] }), board());
  const armed = { ...start, duel: { ...start.duel, later: [laterEntry(start.duel, { ...step, gainId: bird.uid }, { me: 'yugi', ids: [bird.uid], source: bird.name })] } };
  const out = applyLaterRule(armed, { ...armed, duel: { ...armed.duel, turn: 4, turnPlayer: 'kaiba', phase: 'standby' } });
  const back = out.hostBoard.m1.map((z) => (z && z.card ? z.card : z)).find((c) => c && c.name === bird.name);
  assert.equal(back.gained.atk, 300);
});
