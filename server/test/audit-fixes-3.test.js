// The cards in saved Decks the audit of 1 January 2027 found unfinished (round 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, ownNeedsProblem, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { attackProblems } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';
import { shieldFor } from '../shared/shields.js';
import { applyResponse, findResponses } from '../shared/attack-responses.js';
import { findActivationResponses } from '../shared/activation-responses.js';
import { applyRoomRules } from '../src/rules.js';
import { loadLibrary } from './support/library.js';

const library = loadLibrary(), named = (name) => library.find((c) => c.name === name);
const skip = library.length ? false : 'needs the card library';
const row = (at = {}) => Array.from({ length: 7 }, (_, i) => ({ card: at[i] || { exists: false } }));
const up = (name, more = {}) => ({ ...named(name), exists: true, user: 'ann', uid: `u-${name}`, ...more });
const off = (name, more = {}) => ({ ...named(name), exists: false, user: 'ann', uid: `u-${name}`, ...more });
const foe = (name, more = {}) => up(name, { user: 'ben', ...more });
const board = (more = {}) => ({ lifePoints: 8000, m1: row(), st: row(), hand: [], graveyard: [], banishedZone: [], deckCount: 30, extraDeckCount: 10, ...more });
const room = (mine, theirs, duel = {}) => ({ host: 'ann', opponent: 'ben', hostBoard: board(mine), guestBoard: board(theirs), duel: { startedAt: 1, turn: 3, turnPlayer: 'ann', phase: 'main1', ...duel } });
const at = (b, row_, i) => { const s = b[row_][i]; return (s && s.card) || s; };
const offered = (before, after) => findTriggers(before, after, { me: 'ann', board: 'hostBoard' });

test('Shadow Spell holds the monster while it stays, and goes when the monster does', { skip }, () => {
  const skull = foe('Summoned Skull'), trap = up('Shadow Spell', { set: true, setTurn: 1 });
  const pending = { by: 'ben', status: 'declared', attackerId: skull.id, attackerUid: skull.uid, attackerIndex: 3, attackerName: skull.name, targetId: null, targetIndex: null, at: 1 };
  const bare = (cards) => row(cards).map((s) => s.card);
  const mine = board({ st: bare({ 2: trap }) }), theirs = board({ m1: bare({ 3: skull }) });
  const option = findResponses({ board: mine, duel: { turn: 4 }, pending, me: 'ann' }).find((o) => o.card.name === 'Shadow Spell');
  const out = applyResponse({ option, pending, defender: mine, attacker: theirs, defenderName: 'ann', attackerName: 'ben', turn: 4, attackerBoardName: 'guestBoard' });
  assert.equal(out.stop, true);
  const now = room({ st: out.defender.st }, { m1: out.attacker.m1 }, { turn: 6, turnPlayer: 'ben', phase: 'battle' });
  const held = at(now.guestBoard, 'm1', 3);
  assert.ok(attackProblems({ attacker: held, attackerIndex: 3, target: null, mine: now.guestBoard, theirs: now.hostBoard, turn: 6, duel: now.duel }).some((p) => /Shadow Spell/.test(p)));
  assert.equal(currentStats(now, 'guestBoard', 3).atk, skull.atk - 700);
  const gone = { ...now, guestBoard: board({ graveyard: [off('Summoned Skull', { user: 'ben' })] }) };
  const after = applyRoomRules(now, gone, { writer: 'ben' });
  assert.ok(after.hostBoard.graveyard.some((c) => c.name === 'Shadow Spell'));
});

test('Solemn Warning answers an activation that Special Summons, and no other', { skip }, () => {
  const ask = (name) => {
    const card = foe(name), r = room({ st: row({ 2: up('Solemn Warning', { set: true, setTurn: 1 }) }) }, { st: row({ 3: card }), graveyard: [off('Summoned Skull', { user: 'ben' })] }, { turn: 4, turnPlayer: 'ben' });
    const pending = { by: 'ben', board: 'guestBoard', kind: 'spell', name, id: card.id, uid: card.uid, zone: 'spelltraps', index: 3, at: 5, turn: 4 };
    return findActivationResponses({ board: r.hostBoard, pending, duel: r.duel, room: r, me: 'ann' }).map((o) => o.card.name);
  };
  assert.deepEqual(ask('Monster Reborn'), ['Solemn Warning']);
  assert.deepEqual(ask('Pot of Greed'), []);
});

test('Shrink halves the original ATK, and what the monster gained still counts', { skip }, () => {
  const [step] = parseActions(named('Shrink')).effects[0].steps;
  const strong = foe('Summoned Skull', { gained: { atk: 500, def: 0 } });
  const out = applyStep({ mine: board(), theirs: board({ m1: row({ 3: strong }) }), step, picks: [{ side: 'theirs', zone: 'monsters', index: 3, card: strong }], me: 'ann', opponent: 'ben', turn: 3, self: { card: named('Shrink') } });
  assert.equal(currentStats(room({}, { m1: out.theirs.m1 }), 'guestBoard', 3).atk, strong.atk / 2 + 500);
});

test('Spellbook of Power: the search comes when its monster destroys one by battle', { skip }, () => {
  const book = named('Spellbook of Power'), { effects } = parseActions(book);
  assert.equal(effects.length, 1);
  const magician = up('Dark Magician'), victim = foe('Mystical Elf');
  const out = applyStep({ mine: board({ m1: row({ 3: magician }) }), theirs: board(), step: effects[0].steps[0], picks: [{ side: 'mine', zone: 'monsters', index: 3, card: magician }], me: 'ann', opponent: 'ben', turn: 3, self: { card: up(book.name) } });
  const pendingAttack = { by: 'ann', status: 'declared', attackerId: magician.id, attackerUid: magician.uid, attackerIndex: 3, targetId: victim.id, targetUid: victim.uid, targetIndex: 2, at: 7 };
  const fight = (m1) => {
    const grave = [off(book.name)];
    const before = room({ m1, graveyard: grave }, { m1: row({ 2: victim }) }, { phase: 'battle', pendingAttack });
    const after = applyRoomRules(before, room({ m1, graveyard: grave }, { graveyard: [off('Mystical Elf', { user: 'ben', destroyedTurn: 3 })] }, { phase: 'battle', pendingAttack: null }), { writer: 'ann' });
    return offered(before, after).map((t) => t.card.name);
  };
  assert.deepEqual(fight(out.mine.m1), [book.name]);
  assert.deepEqual(fight(row({ 3: magician })), []);
});

test('Silent Swordsman LV5: only after a direct attack did damage', { skip }, () => {
  const card = up('Silent Swordsman LV5'), effect = parseActions(card).effects.find((e) => e.phase === 'standby');
  const attack = { by: 'ann', status: 'declared', attackerId: card.id, attackerUid: card.uid, attackerIndex: 3, targetId: null, targetIndex: null, at: 7 };
  const m1 = row({ 3: card });
  const after = applyRoomRules(room({ m1 }, {}, { phase: 'battle', pendingAttack: attack }), room({ m1 }, { lifePoints: 5700 }, { phase: 'battle', pendingAttack: null }), { writer: 'ann' });
  const hit = at(after.hostBoard, 'm1', 3);
  const problem = (c, turn) => ownNeedsProblem(effect, board({ m1: row({ 3: c }) }), c, { turn });
  assert.equal(problem(hit, 5), null);
  assert.match(problem(hit, 7), /direct attack/);
  assert.match(problem(card, 5), /direct attack/);
});

test('Azure-Eyes Silver Dragon protects your Dragons until the end of the next turn', { skip }, () => {
  const azure = up('Azure-Eyes Silver Dragon', { specialSummoned: true, summonedTurn: 3 }), dragon = up('Blue-Eyes White Dragon'), other = up('Dark Magician');
  const mine = board({ m1: row({ 2: azure, 3: dragon, 4: other }) });
  const [hit] = offered(room({ m1: row({ 3: dragon, 4: other }) }), room(mine)).filter((t) => t.card.name === azure.name);
  const step = hit.effect.steps[0];
  const picks = candidates({ mine, theirs: board(), step, self: hit.self, source: azure });
  const out = applyStep({ mine, theirs: board(), step, picks, me: 'ann', opponent: 'ben', turn: 3, self: hit.self });
  const aim = parseActions({ name: 'Aim', type: 'Spell Card', race: 'Normal', desc: 'Target 1 monster your opponent controls; destroy that target.' }).effects[0].steps[0];
  assert.deepEqual(candidates({ mine: board(), theirs: out.mine, step: aim }).map((o) => o.card.name), ['Dark Magician']);
  const safe = (turn) => !!shieldFor(at(out.mine, 'm1', 3), { cause: 'effect', zone: 'monsters', own: out.mine, other: board(), turn, by: named('Raigeki') });
  assert.deepEqual([safe(3), safe(4), safe(5)], [true, true, false]);
});
