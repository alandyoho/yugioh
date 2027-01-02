// Effects about a card's controller, and others offered at the wrong time (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, applyStep, ownNeedsProblem } from '../shared/card-actions.js';
import { findTriggers, battleNegator } from '../shared/triggers.js';
import { findMoments } from '../shared/moments.js';
import { materialBlock } from '../shared/restrictions.js';
import { currentStats } from '../shared/stats.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const effects = (name, more) => parseActions(card(name, more)).effects;
const run = (step, mine, theirs, picks) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self: null });

// Destroyed by an effect on `held`'s side: what its owner (yugi) is offered.
const destroyed = (name, held, set = false) => {
  const c = card(name, { uid: 'd', set }), at = board({ m1: row(c) }), dead = { ...c, exists: false, set: false, destroyedTurn: 3, left: { turn: 3, from: 'field', to: 'graveyard', faceUp: !set, side: held === 'mine' ? 'hostBoard' : 'guestBoard' } };
  const was = held === 'mine' ? room(at) : room(board(), at);
  return findTriggers(was, room(board({ graveyard: [dead] })), { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === name).map((t) => t.effect.heldBy);
};

test("The Dustons, Giant Kozaky and Storm Caller are about the card's controller", { skip }, () => {
  for (const name of ['Blue Duston', 'Red Duston', 'Green Duston', 'Yellow Duston', 'Giant Kozaky', 'Storm Caller']) {
    assert.deepEqual([destroyed(name, 'mine'), destroyed(name, 'theirs')], [['mine'], ['theirs']], name);
  }
  assert.deepEqual(destroyed('Giant Kozaky', 'mine', true), []); // (destroyed while face-down)
});

test('... and it is that player who pays', { skip }, () => {
  for (const name of ['Red Duston', 'Giant Kozaky']) {
    // (Life Points are changed by the duel screen, from who the step names.)
    assert.deepEqual(['mine', 'theirs'].map((h) => effects(name).find((e) => e.heldBy === h).steps[0].who), ['me', 'opponent'], name);
  }
  for (const name of ['Blue Duston', 'Green Duston', 'Yellow Duston']) assert.deepEqual(effects(name).filter((e) => e.heldBy).map((e) => e.steps[0].pick.side), ['mine', 'theirs'], name);
});

test('Necklace of Command waits for its monster to lose a battle', { skip }, () => {
  const m = card('Kuriboh', { uid: 'k' }), foe = card('Blue-Eyes White Dragon', { uid: 'f', user: 'kaiba' });
  const neck = card('Necklace of Command', { uid: 'n', equippedTo: { id: m.id, uid: 'k', board: 'hostBoard', index: 1 } });
  assert.deepEqual(effects('Necklace of Command').map((e) => [e.from[0], e.steps[0].do]), [['graveyard', 'draw'], ['graveyard', 'move']]);
  const was = room(board({ m1: row(m), st: row(neck) }), board({ m1: row(foe) }));
  const same = findMoments(was, was, { me: 'yugi', board: 'hostBoard' }).filter((t) => t.card.name === 'Necklace of Command');
  assert.equal(same.length, 0);
});

test("Van'Dalgyon's other effects come only after it Summoned itself", { skip }, () => {
  const rest = effects("Van'Dalgyon the Dark Dragon Lord").filter((e) => e.from[0] === 'monsters');
  assert.deepEqual(rest.map((e) => e.trigger), ['summoned', 'summoned', 'summoned']);
  const problem = (more, kind = 'spell') => ownNeedsProblem(rest[0], board(), card("Van'Dalgyon the Dark Dragon Lord", { exists: true, ...more }), { turn: 3, lastNegated: { turn: 3, links: [{ kind, counterTrap: true }] } }, board());
  assert.ok(problem({})); assert.ok(!problem({ byOwnEffect: 3 }));
  assert.ok(problem({ byOwnEffect: 3 }, 'trap')); // its first effect is for a negated Spell
});

test('Dark Lucius LV8 negates what it destroys, when LV6 Summoned it', { skip }, () => {
  const lv8 = (by) => card('Dark Lucius LV8', { exists: true, ...(by ? { summonedBy: { name: by } } : {}) });
  assert.ok(battleNegator(lv8('Dark Lucius LV6'), board(), card('Sangan')));
  assert.equal(battleNegator(lv8(), board(), card('Sangan')), null);
});

test("Steelswarm Scout can't be a Synchro Material", { skip }, () => assert.match(materialBlock(card('Steelswarm Scout', { exists: true }), 'synchro', null), /Synchro Material/));

test('Naturia Beetle switches its ATK and DEF, and back again', { skip }, () => {
  const beetle = card('Naturia Beetle'), step = effects('Naturia Beetle')[0].steps[0], pick = [{ zone: 'monsters', side: 'mine', index: 1 }];
  const stat = (b) => { const s = currentStats(room(b), 'hostBoard', 1); return [s.atk, s.def]; };
  const a = Number(beetle.atk), d = Number(beetle.def);
  const one = run(step, board({ m1: row(beetle) }), board(), pick).mine, two = run(step, one, board(), pick).mine;
  assert.deepEqual([stat(one), stat(two)], [[d, a], [a, d]]);
});

test('The attacked monster, and what counts as a target', { skip }, () => {
  const mail = effects('Mirror Mail')[0];
  assert.deepEqual([mail.trigger, mail.onYourMonster, mail.steps[1].pick.battling, !!mail.steps[1].pick.target], ['attackDeclared', true, true, false]);
  assert.ok(!effects('D - Counter')[0].steps[0].pick.target);
  assert.ok(effects('Broken Blocker')[0].steps[0].pick.battled);
  for (const [name, e, s] of [['Vylon Matter', 0, 0], ['Shadow Delver', 0, 0], ['Ruthless Denial', 0, 0], ['Neo Flamvell Hedgehog', 0, 0], ['Neo Flamvell Hedgehog', 1, 0], ['Naturia Stag Beetle', 0, 0], ['Genex Recycled', 0, 0], ['Lineage of Destruction', 0, 0]]) {
    assert.ok(effects(name, { exists: true, geminiActive: true })[e].steps[s].pick.target, `${name} ${e}`);
  }
});
