import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, withCount, applyStep, tossFor, matchesFilter, describeStep } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { turnLocksOf, applyTurnRecord, lockProblems } from '../shared/turn-locks.js';
import { findTriggers } from '../shared/triggers.js';
import { restrictionsOf } from '../shared/restrictions.js';

const board = (extra = {}) => ({ m1: [null, null, null, null, null], st: [null, null, null, null, null], hand: [], graveyard: [], banishedZone: [], ...extra });

test('Fairy Box: the ATK is 0 only while the Battle Phase is on', () => {
  const p = parseActions({ id: 1, name: 'Fairy Box', type: 'Trap Card', race: 'Continuous', desc: "When your opponent's monster declares an attack: Toss a coin and call it. If you call it right, the attacking monster's ATK becomes 0 until the end of the Battle Phase. During each of your Standby Phases, pay 500 Life Points or destroy this card." });
  const stat = p.effects.flatMap((e) => e.steps).find((s) => s.do === 'stats');
  assert.equal(stat.until, 'battlePhase');
  const mon = { id: 'a', name: 'Attacker', type: 'Normal Monster', atk: 1800, def: 1000, exists: true };
  const theirs = board({ m1: [mon, null, null, null, null] });
  const r = applyStep({ mine: board(), theirs, step: stat, picks: [{ side: 'theirs', zone: 'monsters', index: 0, card: mon }], me: 'a', opponent: 'b', turn: 4 });
  const room = (phase) => ({ duel: { turn: 4, phase }, hostBoard: r.theirs, guestBoard: board() });
  assert.equal(currentStats(room('battle'), 'hostBoard', 0).atk, 0);
  assert.equal(currentStats(room('main2'), 'hostBoard', 0).atk, 1800);
});

test('Ancient Fairy Dragon: the Field Spell it adds has a different name from those destroyed', () => {
  const afd = parseActions({ id: 2, name: 'Ancient Fairy Dragon', type: 'Synchro Monster', race: 'Dragon', desc: 'During your Main Phase: You can destroy as many cards in the Field Zones as possible (min. 1), and if you do, gain 1000 LP, then you can add 1 Field Spell with a different name than the destroyed card(s), from your Deck to your hand.' });
  const search = afd.effects.flatMap((e) => e.steps).find((s) => s.to === 'hand');
  const step = withCount(search, board(), [{ side: 'theirs', card: { name: 'Mountain' } }], 1);
  const field = (name) => ({ name, type: 'Spell Card', race: 'Field' });
  assert.ok(!matchesFilter(field('Mountain'), step.pick.filter));
  assert.ok(matchesFilter(field('Yami'), step.pick.filter));
});

test("Kuraz: each player draws for their own cards destroyed, and it can't attack the turn it's Summoned", () => {
  const p = parseActions({ id: 3, name: 'Kuraz the Light Monarch', type: 'Effect Monster', race: 'Warrior', desc: 'When this card is Normal or Special Summoned: You can target up to 2 cards on the field; destroy those targets, and if you do, each player can draw 1 card for each of the cards they controlled that was destroyed by this effect. This card cannot attack during the turn it is Normal or Special Summoned.' });
  const [, mineDraw, theirDraw] = p.effects[0].steps;
  const picks = [{ side: 'theirs', card: { name: 'X' } }, { side: 'theirs', card: { name: 'Y' } }];
  assert.equal(withCount(mineDraw, board(), picks, 2).n, 0);
  assert.equal(withCount(theirDraw, board(), picks, 2).n, 2);
  assert.ok(restrictionsOf({ desc: 'This card cannot attack during the turn it is Normal or Special Summoned.' }).cannotAttackTurnSummoned);
  assert.ok(!turnLocksOf({ name: 'Kuraz', desc: 'This card cannot attack during the turn it is Normal or Special Summoned.' }).some((l) => l.kind === 'selfNoAttack'));
});

test("Spore: its Level goes up by the banished monster's", () => {
  const p = parseActions({ id: 4, name: 'Spore', type: 'Tuner Monster', race: 'Plant', level: 1, desc: 'If this card is in your Graveyard: You can banish 1 other Plant-Type monster from your Graveyard; Special Summon this card from your Graveyard and increase its Level by the Level of that banished monster. Each player can only activate the effect of "Spore" once per Duel.' });
  const e = p.effects[0];
  assert.equal(e.limit.per, 'duel');
  assert.ok(!p.left.length, p.left.join(' | '));
  const spore = { id: 's', name: 'Spore', type: 'Tuner Monster', level: 1, exists: false };
  const step = withCount(e.steps[1], board(), [{ side: 'mine', card: { name: 'Lonefire Blossom', level: 3 } }], 1);
  const r = applyStep({ mine: board({ graveyard: [spore] }), theirs: board(), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: spore }], me: 'a', opponent: 'b', turn: 2 });
  const placed = r.mine.m1.find((c) => c && c.exists);
  assert.equal(placed.levelNow, 4);
});

test("Number C107: your opponent can't activate cards or effects on the field this turn", () => {
  const c107 = { id: 'c', name: 'Number C107: Neo Galaxy-Eyes Tachyon Dragon', type: 'XYZ Monster', desc: 'Once per turn: You can detach 1 Xyz Material from this card; until the end of this turn, negate the effects of all other face-up cards currently on the field, also your opponent cannot activate cards or effects on the field.' };
  assert.ok(turnLocksOf(c107).some((l) => l.kind === 'noFieldActivations' && l.theirs));
  const negates = parseActions(c107).effects[0].steps.filter((s) => s.do === 'negate');
  assert.deepEqual(negates.map((s) => s.pick.from[0]), ['monsters', 'spelltraps']);
  const prev = { host: 'a', opponent: 'b', duel: { turn: 5 }, hostBoard: board({ m1: [{ ...c107, exists: true }, null, null, null, null] }), guestBoard: board() };
  const next = applyTurnRecord(prev, { ...prev, duel: { turn: 5, pendingActivation: { by: 'a', id: 'c', name: c107.name } } });
  const lock = (next.duel.locks || []).find((l) => l.kind === 'noFieldActivations');
  assert.ok(lock, 'the lock is added when the effect is announced');
  assert.equal(lock.by, 'b');
  const trap = { id: 't', name: 'Mirror Force', type: 'Trap Card', exists: true };
  const room = { ...next, guestBoard: board({ st: [trap, null, null, null, null] }) };
  assert.ok(lockProblems(room, 'b', { kind: 'activate', card: trap }).length);
  assert.ok(!lockProblems(room, 'b', { kind: 'activate', card: { id: 'h', name: 'Effect Veiler', type: 'Tuner Monster' }, effect: { from: ['hand'] } }).length);
});

test('Dawn of the Herald: from the graveyard, on the Ritual Summon it made, for one of its Tributes', () => {
  const dawn = { id: 'd', name: 'Dawn of the Herald', type: 'Spell Card', race: 'Ritual', user: 'a', desc: 'This card is used to Ritual Summon "Herald of Perfection". You must also Tribute monsters from your hand or field whose total Levels equal exactly 6. When "Herald of Perfection" is Ritual Summoned by this card\'s effect: You can banish this card from your Graveyard, then target 1 of the monsters in your Graveyard that was Tributed for that Ritual Summon; return that target to your hand.' };
  const herald = { id: 'h', name: 'Herald of Perfection', type: 'Ritual Effect Monster', frameType: 'ritual', user: 'a', exists: true, specialSummoned: true, ritualBy: 'd', ritualTributes: ['t1'] };
  const t1 = { id: 't1', name: 'Herald of Orange Light', type: 'Effect Monster', user: 'a' };
  const t2 = { id: 't2', name: 'Other', type: 'Effect Monster', user: 'a' };
  const before = { host: 'a', opponent: 'b', duel: { turn: 3 }, hostBoard: board({ hand: [herald] }), guestBoard: board() };
  const after = { ...before, hostBoard: board({ m1: [herald, null, null, null, null], graveyard: [t2, t1, dawn] }) };
  const found = findTriggers(before, after, { me: 'a', board: 'hostBoard' }).filter((f) => f.card.id === 'd');
  assert.equal(found.length, 1);
  const pickStep = found[0].effect.steps[1];
  const mine = after.hostBoard;
  const step = withCount(pickStep, mine, [], 0, null, { theirs: after.guestBoard, self: found[0].self });
  assert.ok(matchesFilter(t1, step.pick.filter));
  assert.ok(!matchesFilter(t2, step.pick.filter));
});

test('Monster Recovery: draws as many as the hand it shuffled', () => {
  const p = parseActions({ id: 6, name: 'Monster Recovery', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 monster you control that is owned by you; if that monster is still on the field, shuffle it and your entire hand into the Deck, also, after that, draw cards equal to the number of cards you shuffled from your hand into the Deck by this effect. (You cannot activate this card if you have a card in your hand that is owned by your opponent.)' });
  assert.ok(!p.left.length, p.left.join(' | '));
  const [target, , draw] = p.effects[0].steps;
  assert.ok(!matchesFilter({ type: 'Effect Monster', controlTaken: true }, target.pick.filter));
  assert.equal(withCount(draw, board(), [], 4).n, 4);
});

test('Roulette Barrel: two rolls, and a monster of either Level', () => {
  const p = parseActions({ id: 7, name: 'Roulette Barrel', type: 'Effect Monster', race: 'Machine', desc: 'Once per turn: You can roll a six-sided die twice, choose 1 result, and destroy 1 monster on the field whose Level is equal to that result.' });
  const [die, destroy] = p.effects[0].steps;
  const seq = [0.1, 0.9];
  const toss = tossFor(die, () => seq.shift());
  assert.deepEqual(toss.count, [1, 6]);
  const step = withCount(destroy, board(), [], toss.count);
  assert.ok(matchesFilter({ type: 'Effect Monster', level: 6 }, step.pick.filter));
  assert.ok(!matchesFilter({ type: 'Effect Monster', level: 4 }, step.pick.filter));
  assert.match(describeStep(die), /twice/);
});

test('Obedience Schooled: 3 Beasts with different names, negated and destroyed in the End Phase', () => {
  const p = parseActions({ id: 8, name: 'Obedience Schooled', type: 'Spell Card', race: 'Normal', desc: 'If you control no monsters: Special Summon 3 Level 2 or lower Beast-Type Effect Monsters with different names from your Deck. Their effects are negated, and they are destroyed during the End Phase. If you activate this card, you cannot Special Summon for the rest of this turn, except Beast-Type monsters.' });
  // (The lock sentence is turn-locks.js's.)
  assert.ok(!p.left.some((t) => !/you cannot Special Summon/.test(t)), p.left.join(' | '));
  const summon = p.effects[0].steps[0];
  assert.ok(summon.pick.differentNames && summon.negateSummoned && summon.endPhase === 'destroy');
  assert.equal(summon.pick.n, 3);
});
