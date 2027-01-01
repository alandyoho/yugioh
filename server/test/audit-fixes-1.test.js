// Bugs the card audit of 1 January 2027 found, fixed where several cards share the cause.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, boardNeedsProblem } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { summonProblems } from '../shared/restrictions.js';
import { loadLibrary } from './support/library.js';

const library = loadLibrary(), named = (name) => library.find((c) => c.name === name);
const skip = library.length ? false : 'needs the card library';
const empty = () => ({ card: { exists: false } });
const row = (at = {}) => Array.from({ length: 7 }, (_, i) => (at[i] ? { card: at[i] } : empty()));
const up = (name, more = {}) => ({ ...named(name), exists: true, user: 'ann', uid: `u-${name}`, ...more });
const board = (more = {}) => ({ lifePoints: 8000, m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], deckCount: 30, extraDeckCount: 10, ...more });
const room = (mine, theirs, duel = {}) => ({ host: 'ann', opponent: 'ben', hostBoard: board(mine), guestBoard: board(theirs), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', ...duel } });
const offers = (before, after) => findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).map((t) => t.effect.text);

test('a limit written with the card\'s name is a limit, however its effects were made', { skip }, () => {
  const limits = (name) => parseActions(named(name)).effects.map((e) => e.limit || null);
  assert.deepEqual(limits('Herald of Pure Light'), [{ hard: true, per: 'turn', index: 0 }]);
  assert.equal(limits('Pot of Duality')[0].shared, 'activate');
  assert.equal(limits('Bacon Saver')[0].per, 'duel');
  // "This effect": the one written before the limit, not the Summon procedure.
  for (const name of ['Brotherhood of the Fire Fist - Swallow', 'Pyrorex the Elemental Lord']) {
    const { effects } = parseActions(named(name));
    assert.deepEqual(effects.filter((e) => e.limit).map((e) => /^When this card/.test(e.text)), [true], name);
  }
  const rhapsody = parseActions(named('Number 80: Rhapsody in Berserk')).effects;
  assert.deepEqual(rhapsody.map((e) => (e.limit ? e.limit.times : 0)), [0, 2]);
  // Either choice uses up Shamoji Soldier's one use.
  assert.deepEqual(limits('Number 63: Shamoji Soldier').map((l) => l && l.shared), ['effect', 'effect']);
});

test('a Synchro Monster brought back from the graveyard was not Synchro Summoned', { skip }, () => {
  const rose = named('Black Rose Dragon');
  const on = (more) => room({ m1: row({ 3: up('Black Rose Dragon', { specialSummoned: true, ...more }) }) });
  assert.equal(offers(room(), on()).length, 1, 'Synchro Summoned');
  assert.equal(offers(room({ graveyard: [{ ...rose, user: 'ann', uid: 'u-Black Rose Dragon' }] }), on({ summonedFrom: 'graveyard' })).length, 0, 'brought back from your graveyard');
  assert.equal(offers(room({}, { graveyard: [{ ...rose, user: 'ann', uid: 'u-Black Rose Dragon' }] }), on()).length, 0, 'taken from their graveyard');
});

test('battle damage done by a monster that was attacked counts', { skip }, () => {
  const fight = { by: 'ben', status: 'declared', attackerId: 1, attackerUid: 'foe', attackerIndex: 2, targetId: named('Elemental HERO Voltic').id, targetUid: 'u-Elemental HERO Voltic', targetIndex: 3 };
  const foe = { id: 1, uid: 'foe', name: 'Foe', type: 'Normal Monster', frameType: 'normal', atk: 100, def: 0, exists: true, user: 'ben' };
  const after = (more, lifePoints) => [
    room({ m1: row({ 3: up('Elemental HERO Voltic', more) }), banishedZone: [{ ...named('Elemental HERO Sparkman'), user: 'ann' }] }, { m1: row({ 2: foe }) }, { turnPlayer: 'ben', phase: 'battle', pendingAttack: fight }),
    room({ m1: row({ 3: up('Elemental HERO Voltic') }), banishedZone: [{ ...named('Elemental HERO Sparkman'), user: 'ann' }] }, { lifePoints, graveyard: [{ ...foe, exists: false }] }, { turnPlayer: 'ben', phase: 'battle' })];
  assert.equal(offers(...after({}, 7100)).length, 1);
  assert.equal(offers(...after({}, 8000)).length, 0, 'no damage');
});

test('"Must be Fusion Summoned." stops other Special Summons', { skip }, () => {
  for (const name of ['Dark Paladin', 'Elemental HERO Nova Master']) {
    assert.notEqual(summonProblems(named(name), { how: 'special', from: 'graveyard' }).length, 0, name);
    assert.equal(summonProblems(named(name), { how: 'fusion', from: 'extraDeck' }).length, 0, name);
  }
});

test('a Level change until the end of the turn ends with it', { skip }, () => {
  const mine = board({ m1: row({ 3: up('Tragoedia') }) });
  const pick = { side: 'mine', zone: 'monsters', index: 3, card: mine.m1[3].card };
  const step = { do: 'level', set: 4, until: 'turn', pick: { from: ['monsters'], side: 'mine', filter: {} } };
  const out = applyStep({ mine, theirs: board(), step, picks: [pick], me: 'ann', opponent: 'ben', turn: 3 });
  const now = out.mine.m1[3].card || out.mine.m1[3];
  assert.equal(now.levelNow, 4);
  assert.equal(now.levelUntil, 3);
});

const moments = (before, after) => findMoments(before, after, { me: 'ann', board: 'hostBoard' }).map((t) => t.card.name);
const dead = (name, more = {}) => ({ ...named(name), exists: false, user: 'ann', uid: `u-${name}`, destroyedTurn: 3, ...more });

test('"You must control ... to activate and to resolve this effect" is a condition', { skip }, () => {
  const [hedgehog] = parseActions(named('Quillbolt Hedgehog')).effects;
  const card = dead('Quillbolt Hedgehog');
  assert.ok(boardNeedsProblem(hedgehog, board(), board(), card));
  assert.equal(boardNeedsProblem(hedgehog, board({ m1: row({ 2: up('Junk Synchron') }) }), board(), card) || null, null);
  const [valhalla] = parseActions(named('Valhalla, Hall of the Fallen')).effects;
  assert.ok(boardNeedsProblem(valhalla, board({ m1: row({ 2: up('Junk Synchron') }) }), board(), up('Valhalla, Hall of the Fallen')));
});

test('"this card you control": not while the opponent controlled it', { skip }, () => {
  const event = { event: { by: 'ben', kind: 'effect', name: 'X', steps: [] } };
  const mine = [room({ m1: row({ 3: up('Card Trooper') }) }), room({ graveyard: [dead('Card Trooper')] }, {}, event)];
  const theirs = [room({}, { m1: row({ 3: up('Card Trooper', { controlTaken: true }) }) }), room({ graveyard: [dead('Card Trooper')] }, {}, event)];
  assert.deepEqual(moments(...mine), ['Card Trooper']);
  assert.deepEqual(moments(...theirs), []);
});

test('Crystal Beasts go to the Spell & Trap Zone only from a Monster Zone, face-up', { skip }, () => {
  const name = 'Crystal Beast Sapphire Pegasus', after = room({ graveyard: [dead(name)] });
  const placed = (texts) => texts.filter((t) => /place it face-up/.test(t)).length;
  assert.equal(placed(offers(room({ m1: row({ 3: up(name) }) }), after)), 1);
  assert.equal(placed(offers(room({ m1: row({ 3: up(name, { set: true, defensePosition: true }) }) }), after)), 0, 'face-down');
  assert.equal(placed(offers(room({ st: row({ 3: up(name) }) }), after)), 0, 'from the Spell & Trap Zone');
});

test('an Arcana Force tosses its coin when Flip Summoned too', { skip }, () => {
  const name = 'Arcana Force VII - The Chariot';
  assert.equal(offers(room({ m1: row({ 3: up(name, { set: true, defensePosition: true }) }) }), room({ m1: row({ 3: up(name) }) })).length, 1);
});

test('flipped face-up by an attack that destroys it: still flipped face-up', { skip }, () => {
  const name = 'Spellbook Magician of Prophecy', foe = { id: 1, uid: 'foe', name: 'Foe', type: 'Normal Monster', frameType: 'normal', atk: 3000, def: 0, exists: true, user: 'ben' };
  const fight = { by: 'ben', status: 'declared', attackerId: 1, attackerUid: 'foe', attackerIndex: 2, targetId: named(name).id, targetUid: `u-${name}`, targetIndex: 3 };
  const before = (more) => room({ m1: row({ 3: up(name, more) }) }, { m1: row({ 2: foe }) }, { turnPlayer: 'ben', phase: 'battle', pendingAttack: fight });
  const after = room({ graveyard: [dead(name)] }, { m1: row({ 2: foe }) }, { turnPlayer: 'ben', phase: 'battle' });
  assert.deepEqual(moments(before({ set: true, defensePosition: true }), after), [name]);
  assert.deepEqual(moments(before({}), after), [], 'it was face-up already');
});

test('"You can only control 1": a second copy can\'t be Summoned', { skip }, () => {
  const name = 'Evilswarm Ouroboros', second = { ...named('Grandmaster of the Six Samurai'), uid: 'second' };
  const stopped = (m1) => summonProblems(second, { how: 'special', from: 'hand', boards: [board({ m1 }), board()] }).some((p) => /only control 1/.test(p));
  assert.equal(stopped(row({ 3: up('Grandmaster of the Six Samurai') })), true);
  assert.equal(stopped(row({ 3: up('Grandmaster of the Six Samurai', { set: true }) })), false, 'the other one is face-down');
  assert.equal(stopped(row({ 3: up(name) })), false);
});
