// Bugs the card audit of 1 January 2027 found on cards in saved Decks (round 2).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, describeStep, targetsNeeded, turnNeedsProblem, withCount } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems, attacksAllowed } from '../shared/restrictions.js';
import { RESPONSES, applyResponse, findResponses } from '../shared/attack-responses.js';
import { applyRoomRules } from '../src/rules.js';
import { applyTurnRecord, attackStaysFree, lockProblems } from '../shared/turn-locks.js';
import { loadLibrary } from './support/library.js';

const library = loadLibrary(), named = (name) => library.find((c) => c.name === name);
const skip = library.length ? false : 'needs the card library';
const empty = () => ({ card: { exists: false } });
const row = (at = {}) => Array.from({ length: 7 }, (_, i) => (at[i] ? { card: at[i] } : empty()));
const up = (name, more = {}) => ({ ...named(name), exists: true, user: 'ann', uid: `u-${name}`, ...more });
const off = (name, more = {}) => ({ ...named(name), exists: false, user: 'ann', uid: `u-${name}`, ...more });
const board = (more = {}) => ({ lifePoints: 8000, m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], deckCount: 30, extraDeckCount: 10, ...more });
const room = (mine, theirs, duel = {}) => ({ host: 'ann', opponent: 'ben', hostBoard: board(mine), guestBoard: board(theirs), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', ...duel } });
const names = (before, after) => findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).map((t) => t.card.name);
const inHand = (name, mine) => ({ side: 'mine', zone: 'hand', index: 0, card: mine.hand[0] });

test('sent from the hand is not discarded', { skip }, () => {
  const pay = (source) => {
    const step = parseActions(named(source)).effects.flatMap((e) => e.steps).find((s) => s.to === 'graveyard' && (s.pick.from || []).includes('hand'));
    const mine = board({ hand: [off('Fabled Krus')] });
    const out = applyStep({ mine, theirs: board(), step, picks: [inHand('Fabled Krus', mine)], me: 'ann', opponent: 'ben', turn: 3, self: { card: named(source) } });
    return [describeStep(step), names(room({ hand: mine.hand }), room({ graveyard: out.mine.graveyard }))];
  };
  const [sent, afterSent] = pay('One for One');
  assert.match(sent, /^Send /);
  assert.deepEqual(afterSent, []);
  const [discarded, afterDiscard] = pay('Lightning Vortex');
  assert.match(discarded, /^Discard /);
  assert.deepEqual(afterDiscard, ['Fabled Krus']);
});

test('Threatening Roar lets this attack go on', { skip }, () => {
  const entry = RESPONSES['Threatening Roar'];
  assert.ok(!entry.stop && !entry.endBattle);
  assert.equal(entry.then.do, 'lockOpponent');
  assert.deepEqual(parseActions(named('Threatening Roar')).effects[0].steps.map((s) => [s.do, s.kind, s.when]), [['lockOpponent', 'noAttack', 'thisTurn']]);
});

test('Battle Fader is banished when it leaves the field', { skip }, () => {
  const attacker = { id: 1, uid: 'foe', name: 'Foe', type: 'Normal Monster', frameType: 'normal', atk: 1000, def: 0, exists: true, user: 'ben' };
  const defenderBoard = board({ hand: [off('Battle Fader')] }), attackerBoard = board({ m1: row({ 2: attacker }) });
  const pending = { by: 'ben', status: 'declared', attackerId: 1, attackerUid: 'foe', attackerIndex: 2, attackerName: 'Foe', targetId: null, targetIndex: null, at: 1 };
  const option = findResponses({ board: defenderBoard, duel: { turn: 3 }, pending, me: 'ann' }).find((o) => o.card.name === 'Battle Fader');
  assert.ok(option);
  const out = applyResponse({ option, pending, defender: defenderBoard, attacker: attackerBoard, defenderName: 'ann', attackerName: 'ben', turn: 3 });
  const fader = out.defender.m1.map((s) => (s && s.card) || s).find((c) => c && c.exists);
  assert.equal(fader.name, 'Battle Fader');
  assert.equal(fader.banishWhenLeaves, true);
});

test('Silent Doom: the monster never attacks', { skip }, () => {
  const [step] = parseActions(named('Silent Doom')).effects[0].steps;
  assert.equal(step.neverAttacks, true);
  assert.match(describeStep(step), /but it can't attack$/);
  const mine = board({ graveyard: [off('Summoned Skull')] });
  const out = applyStep({ mine, theirs: board(), step, picks: [{ side: 'mine', zone: 'graveyard', index: 0, card: mine.graveyard[0] }], me: 'ann', opponent: 'ben', position: 'attack', turn: 3, self: { card: named('Silent Doom') } });
  const attacker = out.mine.m1.map((c) => (c && c.card) || c).find((c) => c && c.exists);
  assert.equal(attacker.name, 'Summoned Skull');
  const problems = (turn) => attackProblems({ attacker, attackerIndex: 3, target: null, mine: board({ m1: row({ 3: attacker }) }), theirs: board(), turn, duel: { turn } });
  assert.ok(problems(3).length && problems(9).length);
});

test('Synchro Boost raises the Level too', { skip }, () => {
  const before = room({ m1: row({ 3: up('Card Trooper') }) });
  const after = room({ m1: row({ 3: up('Card Trooper') }), st: row({ 2: up('Synchro Boost', { equippedTo: { board: 'hostBoard', index: 3, id: named('Card Trooper').id, uid: 'u-Card Trooper' } }) }) });
  const out = applyRoomRules(before, after, { writer: 'ann' }).hostBoard.m1[3];
  assert.equal((out.card || out).level, named('Card Trooper').level + 1);
});

test('"Once per turn, when ...:" waits for its moment', { skip }, () => {
  const moon = { 2: up('Attack the Moon!') }, rock = (more) => ({ 3: up('Giant Soldier of Stone', more) });
  const turned = [room({ m1: row(rock({})), st: row(moon) }), room({ m1: row(rock({ defensePosition: true })), st: row(moon) })];
  assert.deepEqual(names(...turned), ['Attack the Moon!']);
  assert.match(parseActions(named('Attack the Moon!')).effects[0].whenText, /^when the battle position/);
});

test('costs: Card Trooper pays by sending cards, Drill Warrior discards as part of the effect', { skip }, () => {
  const mill = parseActions(named('Card Trooper')).effects.flatMap((e) => e.steps).find((s) => s.do === 'mill');
  assert.equal(mill.cost, true);
  const drill = parseActions(named('Drill Warrior')).effects.find((e) => /discard 1 card/.test(e.text)).steps;
  assert.deepEqual(drill.map((s) => [!!s.cost, !!s.ifDone]), [[false, false], [false, true]]);
});

test('Poison Draw Frog draws only when it was face-up, also as an Equip Card', { skip }, () => {
  const name = 'Poison Draw Frog', after = room({ graveyard: [off(name)] });
  assert.deepEqual(names(room({ m1: row({ 3: up(name) }) }), after), [name]);
  assert.deepEqual(names(room({ m1: row({ 3: up(name, { set: true, defensePosition: true }) }) }), after), []);
  assert.deepEqual(names(room({ m1: row({ 3: up('Sea Lancer') }), st: row({ 2: up(name, { equipMonster: true, equippedTo: { board: 'hostBoard', index: 3, id: named('Sea Lancer').id, uid: 'u-Sea Lancer' } }) }) }), room({ m1: row({ 3: up('Sea Lancer') }), graveyard: [off(name)] })), [name]);
});

test('"target 3 monsters" needs three', { skip }, () => {
  const [effect] = parseActions(named('Daigusto Emeral')).effects;
  assert.equal(targetsNeeded(effect, effect.steps.find((s) => s.pick && s.pick.target)), 3);
  const upTo = { text: 'You can target up to 2 cards', steps: [] };
  assert.equal(targetsNeeded(upTo, { pick: { n: 2, upTo: true, target: true } }), 1);
});

test('Battle Fader: you choose the position', { skip }, () => {
  const fader = off('Battle Fader');
  const place = (position) => {
    const option = { from: 'hand', index: 0, card: fader, entry: RESPONSES['Battle Fader'], ...(position ? { position } : {}) };
    const out = applyResponse({ option, pending: { by: 'ben', attackerIndex: 2, targetIndex: null }, defender: board({ hand: [fader] }), attacker: board(), defenderName: 'ann', attackerName: 'ben', turn: 3 });
    return out.defender.m1.map((c) => (c && c.card) || c).find((c) => c && c.exists).defensePosition;
  };
  assert.deepEqual([place('attack'), place('defense'), place()], [false, true, true]);
});

test('Shooting Quasar Dragon attacks once for each non-Tuner material', { skip }, () => {
  const made = [{ name: 'A', tuner: true }, { name: 'B' }, { name: 'C' }, { name: 'D' }];
  assert.equal(attacksAllowed(up('Shooting Quasar Dragon', { materialsUsed: made })), 3);
  assert.equal(attacksAllowed(up('Shooting Quasar Dragon', { materialsUsed: made, negated: true })), 1);
});

test('Temperance of Prophecy: a "Spellbook" Spell first, and only Level 5 or higher is stopped', { skip }, () => {
  const card = named('Temperance of Prophecy'), [effect] = parseActions(card).effects;
  const needs = (did) => turnNeedsProblem(effect, { turn: 3, did: { turn: 3, ann: did } }, 'ann', card);
  assert.match(needs({}), /Spellbook/);
  assert.equal(needs({ spellbookSpell: true }), null);
  const before = room({ m1: row({ 3: up(card.name) }) });
  const after = { ...before, duel: { ...before.duel, pendingActivation: { by: 'ann', at: 9, id: card.id, name: card.name } } };
  const now = applyTurnRecord(before, after);
  const stopped = (name) => lockProblems(now, 'ann', { kind: 'special', card: named(name), from: 'hand' }).length > 0;
  assert.deepEqual([stopped('Blue-Eyes White Dragon'), stopped('Giant Soldier of Stone'), stopped('Number 39: Utopia')], [true, false, false]);
});

test('Mecha Phantom Beast Dracossack can attack after making Tokens, not after destroying', { skip }, () => {
  const card = named('Mecha Phantom Beast Dracossack'), [tokens, destroys] = parseActions(card).effects;
  assert.deepEqual([attackStaysFree(card, tokens), attackStaysFree(card, destroys)], [true, false]);
  const before = room({ m1: row({ 3: up(card.name) }) });
  const used = (more) => { const s = applyTurnRecord(before, { ...before, duel: { ...before.duel, pendingActivation: { by: 'ann', at: 9, id: card.id, name: card.name, ...more } } }).hostBoard.m1[3]; return (s.card || s).noAttackTurn; };
  assert.deepEqual([used({ mayAttack: true }), used({})], [undefined, 3]);
});

test('R - Righteous Justice destroys exactly as many as your "Elemental HERO" cards', { skip }, () => {
  const [step] = parseActions(named('R - Righteous Justice')).effects[0].steps;
  const mine = board({ m1: row({ 2: up('Elemental HERO Avian'), 3: up('Elemental HERO Sparkman') }) });
  const now = withCount(step, mine, [], 0, null, { theirs: board() });
  assert.deepEqual([now.pick.n, now.pick.upTo], [2, false]);
  assert.match(describeStep(step), /equal to the number of/);
});

test('Disenchanter: removing the counter is part of the effect', { skip }, () => {
  assert.equal(parseActions(named('Disenchanter')).effects[0].steps[0].cost, false);
});
