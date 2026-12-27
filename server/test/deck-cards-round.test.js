import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRoomRules } from '../src/rules.js';
import { parseActions, describeStep, withCount, candidates } from '../shared/card-actions.js';
import { parseStatEffects } from '../shared/stats.js';
import { summonProblems, phaseProblem, opponentLock } from '../shared/restrictions.js';
import { turnLocksOf } from '../shared/turn-locks.js';
import { skipNextDraw, skipsDraw } from '../shared/special-flips.js';
import { upkeepOf, resolveUpkeep } from '../shared/upkeep.js';
// The phone's code (src/utils/tribute.js) is next to the server in the repository, not on the Pi.
const tribute = await import('../../src/utils/tribute.js').catch(() => null);

const blank = () => ({ card: { exists: false } });
const mk = (m = {}) => ({ m1: [null, 1, 2, 3, 4, 5].map((i) => (i && m[i]) || blank()), st: [null, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const steps = (card) => parseActions(card).effects.map((e) => e.steps.map(describeStep));

test('R - Righteous Justice destroys up to as many Spells/Traps as "Elemental HERO" cards you control', () => {
  const [effect] = parseActions({ name: 'R - Righteous Justice', type: 'Spell Card', race: 'Normal', desc: 'Destroy Spell/Trap Cards equal to the number of "Elemental HERO" cards you control.' }).effects;
  const step = effect.steps[0];
  assert.equal(step.do, 'move');
  assert.ok(step.pick.countOf);
  const mine = mk({ 1: { id: 1, name: 'Elemental HERO Neos', type: 'Normal Monster', exists: true }, 2: { id: 2, name: 'Elemental HERO Avian', type: 'Normal Monster', exists: true } });
  assert.equal(withCount(step, mine).pick.n, 2);
});

test('Chaos Necromancer: its ATK is 300 for each monster in your Graveyard', () => {
  const [e] = parseStatEffects({ name: 'Chaos Necromancer', type: 'Effect Monster', atk: 0, def: 0, desc: 'The ATK of this card is the number of Monster Cards in your Graveyard x 300.' });
  assert.equal(e.atk, 300);
  assert.equal(e.per.places[0].zone, 'graveyard');
  assert.equal(e.per.filter.kind, 'monster');
});

test('Elemental HERO Necroshade lets one Level 5+ "Elemental HERO" skip its Tributes, once', { skip: !tribute && 'the phone code is not here' }, () => {
  const { necroshadeIndex } = tribute;
  const hero = { name: 'Elemental HERO Wildedge', type: 'Effect Monster', level: 8 };
  const grave = [{ id: 3, name: 'Elemental HERO Necroshade' }];
  assert.equal(necroshadeIndex(hero, grave, false), 0);
  assert.equal(necroshadeIndex(hero, [{ ...grave[0], necroshadeUsed: true }], false), -1);
  assert.equal(necroshadeIndex(hero, grave, true), -1, 'not for a Set');
  assert.equal(necroshadeIndex({ ...hero, name: 'Summoned Skull' }, grave, false), -1);
});

test('Burst Stream of Destruction: your "Blue-Eyes White Dragon" cannot attack the turn you activate it', () => {
  const locks = turnLocksOf({ name: 'Burst Stream of Destruction', desc: 'Destroy all monsters your opponent controls. "Blue-Eyes White Dragon" you control cannot attack the turn you activate this card.' });
  assert.deepEqual(locks, [{ kind: 'namedNoAttack', when: 'activate', names: ['Blue-Eyes White Dragon'] }]);
});

test('Offerings to the Doomed: skip your next Draw Phase', () => {
  assert.deepEqual(steps({ name: 'Offerings to the Doomed', type: 'Spell Card', race: 'Quick-Play', desc: 'Target 1 face-up monster on the field; destroy that target, also skip your next Draw Phase.' }), [['Destroy 1 face-up monster on the field', 'Skip your next Draw Phase']]);
  // In your own turn: your next turn is 2 away; in theirs, 1.
  const mine = skipNextDraw({ turn: 4, turnPlayer: 'a' }, 'a');
  assert.deepEqual(mine.skipDraws, [{ user: 'a', turns: [6] }]);
  assert.ok(skipsDraw({ turn: 6, skipDraws: mine.skipDraws }, 'a'));
  assert.deepEqual(skipNextDraw({ turn: 5, turnPlayer: 'b' }, 'a').skipDraws, [{ user: 'a', turns: [6] }]);
});

test('A player may add a skipped Draw Phase of their own, but not for the other player', () => {
  const duel = { turn: 4, turnPlayer: 'a', phase: 'main1', startedAt: 1 };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk(), guestBoard: mk(), duel };
  const own = applyRoomRules(previous, { ...previous, duel: { ...duel, skipDraws: [{ user: 'a', turns: [6] }] } }, { writer: 'a' });
  assert.deepEqual(own.duel.skipDraws, [{ user: 'a', turns: [6] }]);
  const theirs = applyRoomRules(previous, { ...previous, duel: { ...duel, skipDraws: [{ user: 'b', turns: [5] }] } }, { writer: 'a' });
  assert.equal(theirs.duel.skipDraws, undefined);
});

test('Stamping Destruction: 500 damage to the controller of the destroyed card', () => {
  const [effect] = parseActions({ name: 'Stamping Destruction', type: 'Trap Card', race: 'Normal', desc: 'If you control a Dragon monster: Target 1 Spell/Trap on the field; destroy that target, and if you do, inflict 500 damage to its controller.' }).effects;
  const lp = effect.steps.find((s) => s.do === 'lp');
  assert.equal(lp.who, 'controllerOfLast');
  assert.equal(withCount(lp, mk(), [{ side: 'theirs' }]).who, 'opponent');
  assert.equal(withCount(lp, mk(), [{ side: 'mine' }]).who, 'me');
});

test('Dragon Shrine: a second Dragon only if the first was a Dragon Normal Monster', () => {
  const [effect] = parseActions({ name: 'Dragon Shrine', type: 'Spell Card', race: 'Normal', desc: 'Send 1 Dragon monster from your Deck to the GY, then, if that monster in your GY is a Dragon Normal Monster, you can send 1 more Dragon monster from your Deck to the GY. You can only activate 1 "Dragon Shrine" per turn.' }).effects;
  assert.equal(effect.steps.length, 2);
  assert.equal(effect.steps[1].optional, true);
  assert.deepEqual(effect.steps[1].ifLastIs, { race: 'Dragon', frame: 'normal', kind: 'monster' });
});

test('Caius the Shadow Monarch: 1000 more damage only if it banished a DARK monster', () => {
  const [effect] = parseActions({ name: 'Caius the Shadow Monarch', type: 'Effect Monster', desc: 'If this card is Tribute Summoned: Target 1 card on the field; banish that target, and if you do, inflict 1000 damage to your opponent if it is a DARK monster.' }).effects;
  const lp = effect.steps.find((s) => s.do === 'lp');
  assert.deepEqual(lp.ifLastIs, { attribute: 'DARK', kind: 'monster' });
  assert.equal(lp.amount, -1000);
});

test('Sakuretsu-style Traps: "Target the attacking monster" picks the attack in progress', () => {
  const [effect] = parseActions({ name: 'Chaos Burst', type: 'Trap Card', race: 'Normal', desc: 'When an opponent\'s monster declares an attack: Tribute 1 monster; target the attacking monster; destroy that target, and if you do, inflict 1000 damage to your opponent.' }).effects;
  const destroy = effect.steps.find((s) => s.pick && s.pick.attacker);
  assert.ok(destroy, 'a pick of the attacking monster');
  const attacker = { id: 7, name: 'Gilford', type: 'Effect Monster', exists: true };
  const theirs = mk({ 2: attacker });
  const found = candidates({ mine: mk(), theirs, step: destroy, self: { attacker: { side: 'theirs', zone: 'monsters', index: 2, id: 7 } } });
  assert.deepEqual(found.map((o) => o.card.id), [7]);
});

test('Artifact Scythe and Crimson Blader lock the opponent', () => {
  const scythe = parseActions({ name: 'Artifact Scythe', type: 'Effect Monster', desc: 'If this card is Special Summoned during your opponent\'s turn: Your opponent cannot Special Summon monsters from the Extra Deck for the rest of this turn.' }).effects[0];
  assert.equal(scythe.trigger, 'summoned');
  assert.equal(scythe.theirTurn, true);
  const lock = opponentLock({ turn: 5, turnPlayer: 'b' }, scythe.steps[0], { opponent: 'b', source: 'Artifact Scythe' });
  const duel = { turn: 5, turnPlayer: 'b', locks: [lock] };
  const fusion = { name: 'Elemental HERO Flame Wingman', type: 'Fusion Monster', level: 6 };
  assert.equal(summonProblems(fusion, { how: 'special', from: 'extraDeck', duel, username: 'b' }).length, 1);
  assert.equal(summonProblems(fusion, { how: 'special', from: 'graveyard', duel, username: 'b' }).length, 0);
  assert.equal(summonProblems(fusion, { how: 'special', from: 'extraDeck', duel, username: 'a' }).length, 0);

  const blader = parseActions({ name: 'Crimson Blader', type: 'Synchro Monster', desc: '1 Tuner + 1 or more non-Tuner monsters\nIf this card destroys an opponent\'s monster by battle and sends it to the Graveyard: Your opponent cannot Normal or Special Summon Level 5 or higher monsters during their next turn.' }).effects[0];
  const next = opponentLock({ turn: 5, turnPlayer: 'a' }, blader.steps[0], { opponent: 'b', source: 'Crimson Blader' });
  assert.equal(next.turn, 6);
  const big = { name: 'Summoned Skull', type: 'Normal Monster', level: 6 };
  assert.equal(summonProblems(big, { how: 'normal', duel: { turn: 6, locks: [next] }, username: 'b' }).length, 1);
  assert.equal(summonProblems(big, { how: 'set', duel: { turn: 6, locks: [next] }, username: 'b' }).length, 0, 'Setting is allowed');
  assert.equal(summonProblems({ ...big, level: 4 }, { how: 'normal', duel: { turn: 6, locks: [next] }, username: 'b' }).length, 0);
});

test('Limiter Removal and Book of Eclipse finish at the End Phase', () => {
  assert.deepEqual(steps({ name: 'Limiter Removal', type: 'Spell Card', race: 'Quick-Play', desc: 'Double the ATK of all Machine monsters you currently control, until the end of this turn. During the End Phase of this turn, destroy those monsters.' })[0],
    ['All face-up Machine monsters you control: ATK becomes double its current ATK', 'During the End Phase, destroy those monsters']);
  const machine = { id: 5, name: 'Cyber Dragon', type: 'Effect Monster', exists: true, user: 'a' };
  const setOne = { id: 6, name: 'Man-Eater Bug', type: 'Effect Monster', exists: true, set: true, defensePosition: true, user: 'b' };
  const duel = { turn: 3, turnPlayer: 'a', phase: 'main2', atEnd: [{ user: 'a', turn: 3, kind: 'destroyLast', ids: [5], source: 'Limiter Removal' }, { user: 'a', turn: 3, kind: 'eclipse', source: 'Book of Eclipse' }] };
  const previous = { host: 'a', opponent: 'b', hostBoard: mk({ 1: machine }), guestBoard: mk({ 2: setOne }), duel };
  const out = applyRoomRules(previous, { ...previous, duel: { ...duel, phase: 'end' } }, { writer: 'a' });
  assert.equal((out.hostBoard.m1[1].card || out.hostBoard.m1[1]).exists, false);
  assert.equal(out.hostBoard.graveyard[0].name, 'Cyber Dragon');
  const flipped = out.guestBoard.m1[2].card || out.guestBoard.m1[2];
  assert.equal(flipped.set, false);
  assert.equal(flipped.defensePosition, true);
  assert.deepEqual(out.guestBoard.returning, [{ draw: 1 }]);
  assert.deepEqual(out.duel.atEnd, []);
});

test('Earthbound Immortal Chacu Challhua stops the Battle Phase while it is in Defense Position', () => {
  const chacu = { id: 8, name: 'Earthbound Immortal Chacu Challhua', exists: true, defensePosition: true, desc: 'While this card is in Defense Position, your opponent cannot conduct their Battle Phase.' };
  assert.match(phaseProblem('battle', { turn: 2 }, 'a', [mk(), mk({ 3: chacu })]), /Defense Position/);
  assert.equal(phaseProblem('battle', { turn: 2 }, 'a', [mk(), mk({ 3: { ...chacu, defensePosition: false } })]), null);
});

test('Rocket Arrow Express is kept by sending your whole hand', () => {
  const desc = 'During each of your Standby Phases, destroy this card unless you send your entire hand to the Graveyard (min.1).';
  const u = upkeepOf({ desc });
  assert.deepEqual(u.costs, [{ kind: 'sendHand' }]);
  const card = { id: 9, name: 'Rocket Arrow Express', exists: true, desc };
  const board = { ...mk({ 1: card }), hand: [{ id: 1, name: 'A' }, { id: 2, name: 'B' }] };
  const r = resolveUpkeep(board, { row: 'm1', index: 1, id: 9, name: card.name, costs: u.costs }, { kind: 'sendHand', index: -1 }, 'a');
  assert.equal(r.board.hand.length, 0);
  assert.equal(r.board.graveyard.length, 2);
  assert.equal(r.event.kind, 'upkeepSentHand');
  const none = resolveUpkeep({ ...board, hand: [] }, { row: 'm1', index: 1, id: 9, name: card.name, costs: u.costs }, { kind: 'sendHand', index: -1 }, 'a');
  assert.equal(none.event.kind, 'upkeepDestroyed');
});
