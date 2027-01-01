// The last cards in saved Decks the audit of 1 January 2027 found unfinished.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, withCount, candidates } from '../shared/card-actions.js';
import { damageStepOptions } from '../shared/battle-tricks.js';
import { attacksAllowed, attackProblems, restrictionsOf } from '../shared/restrictions.js';
import { applyRoomRules } from '../src/rules.js';
import { loadLibrary } from './support/library.js';

const library = loadLibrary(), named = (name) => library.find((c) => c.name === name);
const skip = library.length ? false : 'needs the card library';
const row = (at = {}) => Array.from({ length: 7 }, (_, i) => at[i] || { exists: false });
const up = (name, more = {}) => ({ ...named(name), exists: true, user: 'ann', uid: `u-${name}`, ...more });
const foe = (name, more = {}) => up(name, { user: 'ben', ...more });
const board = (more = {}) => ({ lifePoints: 8000, m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], deckCount: 30, extraDeckCount: 10, ...more });
const room = (mine, theirs, duel = {}) => ({ host: 'ann', opponent: 'ben', hostBoard: board(mine), guestBoard: board(theirs), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'battle', ...duel } });

test('Armored Kappa: once per Duel, in either role, for any battle of yours', { skip }, () => {
  const kappa = up('Armored Kappa'), ally = up('Dark Magician'), skull = foe('Summoned Skull');
  const attacked = { by: 'ben', status: 'declared', attackerId: skull.id, attackerUid: skull.uid, attackerIndex: 2, targetId: ally.id, targetUid: ally.uid, targetIndex: 3, at: 1 };
  const attacking = { by: 'ann', status: 'damageStep', attackerId: ally.id, attackerUid: ally.uid, attackerIndex: 3, targetId: skull.id, targetUid: skull.uid, targetIndex: 2, at: 1 };
  const offers = (pendingAttack, hand, role, duel = {}) => damageStepOptions(room({ m1: row({ 1: kappa, 3: ally }), hand }, { m1: row({ 2: skull }) }, { pendingAttack, ...duel }), role).filter((o) => o.card.name === kappa.name);
  const card = [{ ...up('Kuriboh'), exists: false }];
  const [offer] = offers(attacked, card, 'defender');
  assert.ok(offer);
  assert.equal(offers(attacking, card, 'attacker').length, 1);
  assert.equal(offers(attacked, [], 'defender').length, 0, 'needs a card to discard');
  assert.deepEqual(offer.trick.effect.steps.slice(1).map((s) => s.kind), ['battleSafe', 'noBattleDamage']);
  assert.equal(offer.trick.effect.limit.per, 'duel');
  assert.deepEqual(restrictionsOf(kappa), {}, 'nothing until it is used');
});

test('Shooting Star Dragon attacks once for each Tuner excavated', { skip }, () => {
  const dragon = up('Shooting Star Dragon');
  const [excavate, attacks] = parseActions(dragon).effects.find((e) => e.steps[0].do === 'excavateTop').steps;
  assert.equal(excavate.n, 5);
  const after = (tuners) => {
    const mine = board({ m1: row({ 3: dragon }) });
    const step = withCount(attacks, mine, [], tuners, null, { theirs: board(), turn: 3 });
    return applyStep({ mine, theirs: board(), step, picks: [{ side: 'mine', zone: 'monsters', index: 3, card: dragon }], me: 'ann', opponent: 'ben', turn: 3, self: { side: 'mine', zone: 'monsters', index: 3, card: dragon } }).mine.m1[3];
  };
  assert.deepEqual([0, 1, 3].map((n) => attacksAllowed(after(n), { turn: 3 })), [0, 1, 3]);
  const problems = (c, turn) => attackProblems({ attacker: c, attackerIndex: 3, target: null, mine: board({ m1: row({ 3: c }) }), theirs: board(), turn, duel: { turn } });
  assert.ok(problems(after(0), 3).some((p) => /no Tuners/.test(p)));
  assert.equal(problems(after(0), 5).length, 0, 'only that turn');
  assert.equal(problems(after(1), 3).length, 0);
});

test('Soul Exchange: a Tribute for a cost takes that target too, and only that turn', { skip }, () => {
  const cannon = up('Cannon Soldier'), own = up('Dark Magician');
  const step = parseActions(cannon).effects.flatMap((e) => e.steps).find((s) => s.tribute);
  const picks = (theirs, source = cannon) => candidates({ mine: board({ m1: row({ 1: cannon, 3: own }) }), theirs: board({ m1: theirs }), step, self: { side: 'mine', zone: 'monsters', index: 1, card: source } }).map((o) => `${o.side}:${o.card.name}`);
  const marked = row({ 2: foe('Summoned Skull', { soulExchange: 'ann:3' }) });
  assert.deepEqual(picks(marked), ['theirs:Summoned Skull']);
  assert.ok(!picks(row({ 2: foe('Summoned Skull') })).some((p) => p.startsWith('theirs')));
  assert.ok(!picks(row({ 2: foe('Summoned Skull', { soulExchange: 'ben:3' }) })).some((p) => p.startsWith('theirs')));
  const before = room({}, { m1: marked }), next = applyRoomRules(before, room({}, { m1: marked }, { turn: 4, turnPlayer: 'ben', phase: 'draw' }), { writer: 'ann' });
  const there = next.guestBoard.m1[2];
  assert.equal((there.card || there).soulExchange, undefined);
});
