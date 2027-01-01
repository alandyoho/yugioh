// Gemini monsters have their effects only once Gemini Summoned, and effects that were missing or
// split in two (the audit of 1 January 2027).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadLibrary } from './support/library.js';
import { parseActions, candidates, withCount, boardNeedsProblem, applyStep } from '../shared/card-actions.js';
import { currentStats } from '../shared/stats.js';
import { applyRestrictions, attacksAllowed, equipGivesPiercing, restrictionsOf } from '../shared/restrictions.js';
import { isTuner } from '../shared/extra-summon.js';

const library = loadLibrary();
const skip = !library.length && 'needs the card library';
const card = (name, more = {}) => { const c = library.find((x) => x.name === name); assert.ok(c, name); return { ...c, user: 'yugi', ...more }; };
const empty = () => ({ exists: false });
const board = (more = {}) => ({ lifePoints: 8000, hand: [], graveyard: [], banishedZone: [], deckCount: 20, extraDeckCount: 0, m1: Array.from({ length: 7 }, empty), st: Array.from({ length: 7 }, empty), ...more });
const row = (...cards) => { const r = Array.from({ length: 7 }, empty); cards.forEach((c, i) => { r[i + 1] = { ...c, exists: true }; }); return r; };
const room = (mine, theirs = board(), more = {}) => ({ host: 'yugi', opponent: 'kaiba', hostBoard: mine, guestBoard: theirs, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', ...more } });
const up = (name, more) => card(name, { exists: true, ...more });
const foe = (more) => card('Blue-Eyes White Dragon', { uid: 'f', user: 'kaiba', exists: true, ...more });
const effects = (name) => parseActions(card(name, { exists: true, geminiActive: true })).effects;
const cands = (step, mine, theirs = board(), self = null) => candidates({ mine, theirs, step: withCount(step, mine, [], 0, null, { theirs, self, turn: 3 }), self });
const run = (step, mine, theirs, picks, more = {}) => applyStep({ mine, theirs, step, picks, me: 'yugi', opponent: 'kaiba', turn: 3, self: null, ...more });
const stat = (c) => currentStats(room(board({ m1: row(c) })), 'hostBoard', 1);

test('A Gemini monster that was not Gemini Summoned has no battle effects', { skip }, () => {
  for (const [name, rule] of [['Gemini Lancer', 'piercing'], ['Gemini Soldier', 'indestructibleByBattleOnce'], ['Grasschopper', 'attacksAllOnce'], ['Magical Reflect Slime', 'reflectBattleDamage']]) {
    assert.ok(!restrictionsOf(up(name))[rule], `${name} waiting`);
    assert.ok(restrictionsOf(up(name, { geminiActive: true }))[rule], `${name} active`);
  }
  for (const [name, n] of [['Grasschopper', 5], ['Chthonian Emperor Dragon', 2]]) assert.deepEqual([attacksAllowed(up(name)), attacksAllowed(up(name, { geminiActive: true }))], [1, n], name);
});

test('Gemini monsters whose original ATK or DEF changes, or that become Tuners', { skip }, () => {
  for (const [name, key, was, now] of [['Goggle Golem', 'atk', 1500, 2100], ['Dawnbreak Gardna', 'def', 500, 2300], ['Phantom Dragonray Bronto', 'atk', 1500, 2300]]) {
    assert.deepEqual([stat(up(name))[key], stat(up(name, { geminiActive: true }))[key]], [was, now], name);
  }
  assert.deepEqual([isTuner(up('Tuned Magician')), isTuner(up('Tuned Magician', { geminiActive: true }))], [false, true]);
});

test('Magical Reflect Slime sends the battle damage back', { skip }, () => {
  const fight = (slime) => applyRestrictions({ damageToDefender: 2300, damageToAttacker: 0, attackerDestroyed: false, targetDestroyed: true, notes: [] }, foe(), slime, { attackerBoard: board({ m1: row(foe()) }), defenderBoard: board({ m1: row(slime) }), turn: 3 });
  assert.equal(fight(up('Magical Reflect Slime', { geminiActive: true })).damageToAttacker, 2300);
  assert.equal(fight(up('Magical Reflect Slime')).damageToAttacker, 0);
});

test('"This card can attack twice during each Battle Phase" needs no button', { skip }, () => {
  for (const name of ['Darkness Destroyer', 'Wattwoodpecker', 'Wattsquirrel', 'Destiny HERO - Double Dude', 'Wattmole', 'Gem-Knight Topaz']) {
    assert.equal(attacksAllowed(up(name)), 2, name);
    assert.equal(attacksAllowed(up(name, { negated: true })), 1, `${name} negated`);
    assert.ok(!effects(name).some((e) => e.steps.some((s) => s.do === 'attackTwice')), `${name} button`);
  }
});

test('Gemini and Union effects after a battle', { skip }, () => {
  for (const [name, does] of [['Aquarian Alessa', 'move'], ['Lucky Pied Piper', 'draw']]) { const [e] = effects(name); assert.deepEqual([e.trigger, e.steps[0].do], ['battleKill', does], name); }
  for (const name of ['Oilman', 'Vylon Tesseract', 'Vylon Pentachloro']) {
    const e = effects(name).find((x) => /^While equipped/.test(x.text));
    assert.deepEqual([e.from, e.trigger], [['spelltraps'], 'equippedKill'], name);
  }
});

test('Inzektor Giga-Cricket gives piercing', { skip }, () => {
  const host = up('Inzektor Hornet', { uid: 'h' });
  const worn = up('Inzektor Giga-Cricket', { equippedTo: { id: host.id, uid: 'h', board: 'hostBoard', index: 1 } });
  assert.ok(equipGivesPiercing(host, [board({ m1: row(host), st: row(worn) })]));
});

test("Koa'ki Meiru monsters use their effects from the Monster Zone", { skip }, () => {
  for (const name of ["Koa'ki Meiru Hydro Barrier", "Koa'ki Meiru Tornado"]) assert.deepEqual(effects(name)[0].from, ['monsters'], name);
});

test('Costs that were missing', { skip }, () => {
  const shaman = up('Mist Valley Shaman', { uid: 's' }), other = up('Kuriboh', { uid: 'u' });
  const mine = board({ m1: row(shaman, other) }), self = { zone: 'monsters', side: 'mine', index: 1, card: shaman };
  assert.deepEqual(cands(effects('Mist Valley Shaman')[0].steps[0], mine, board(), self).map((p) => p.index), [2]);
  const bug = up('Dreadscythe Harvester', { uid: 'd' });
  const bugs = board({ m1: row(bug, up('Petit Moth', { uid: 'p' }), other) });
  assert.ok(cands(effects('Dreadscythe Harvester')[0].steps[0], bugs, board(), { zone: 'monsters', side: 'mine', index: 1, card: bug }).every((p) => p.index !== 3));
  assert.equal(stat(bug).atk, Number(bug.atk));
});

test('One effect, not two', { skip }, () => {
  assert.deepEqual(effects('Scrap Sheen').map((e) => e.steps.map((s) => s.do)), [['move', 'stats']]);
  assert.deepEqual(effects('Reckoned Power').map((e) => e.steps.map((s) => s.do)), [['choose', 'move']]);
  assert.equal(effects('The Fabled Peggulsus').filter((e) => e.trigger === 'flip').length, 1);
  assert.equal(effects('Guard Mines').length, 0);
});

test('Requirements that were not checked', { skip }, () => {
  const problem = (name, mine, theirs = board()) => boardNeedsProblem(effects(name)[0], mine, theirs, card(name));
  const psy = () => ({ ...card('Krebons'), exists: false });
  assert.ok(problem('Psychic Trigger', board({ lifePoints: 1000, graveyard: [psy()] })));
  assert.ok(!problem('Psychic Trigger', board({ lifePoints: 1000, graveyard: [psy(), psy()] })));
  assert.ok(problem('Defenders Intersect', board(), board({ m1: row(foe()) })));
  assert.ok(!problem('Defenders Intersect', board(), board({ m1: row(foe({ defensePosition: true })) })));
  assert.ok(problem('Numbers Overlay Boost', board({ hand: [card('Kuriboh')] })));
  assert.equal(effects('Gusto Falco')[0].cause, 'notBattle');
});

test('Where the cards can come from', { skip }, () => {
  const jet = effects('D.D. Jet Iron')[0].steps[0];
  assert.deepEqual(cands(jet, board({ m1: row(up('D.D. Esper Star Sparrow')) })).map((p) => p.zone), ['monsters']);
  const beacon = effects('Unicorn Beacon')[0].steps[1];
  assert.equal(cands(beacon, board(), board({ banishedZone: [{ ...card('Mystical Shine Ball'), name: 'Beast', race: 'Beast', level: 4, user: 'kaiba', exists: false }] })).length, 1);
  const dust = effects('Karakuri Gold Dust')[0].steps[0];
  assert.equal(cands(dust, board(), board({ m1: row(up('Karakuri Komachi mdl 224 "Ninishi"', { user: 'kaiba' })) })).length, 1);
});

test('Photon Trident gives ATK and piercing', { skip }, () => {
  const mine = board({ m1: row(up('Photon Thrasher', { uid: 't' })) }), [a, b] = effects('Photon Trident').find((e) => e.steps[0].do === 'stats').steps;
  const pick = { zone: 'monsters', side: 'mine', index: 1 };
  const one = run(a, mine, board(), [pick]), two = run(b, one.mine, board(), [pick]);
  assert.deepEqual([currentStats(room(two.mine), 'hostBoard', 1).atk, two.mine.m1[1].pierceTurn], [2800, 3]);
});
