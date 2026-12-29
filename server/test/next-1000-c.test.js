// The next 1,000 cards (batch38): a lasting position lock, the next End Phase, and a targeted monster's Level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCount, candidates, applyStep, handNeedsProblem } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { shieldFor } from '../shared/shields.js';
import { canBeTargeted } from '../shared/restrictions.js';
const position = await import('../../src/utils/position.js').catch(() => null);

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 8000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (duel, hostBoard = board(), guestBoard = board()) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });


const stepsOf = (name, i = 0) => HANDLERS[name].effects[i].steps;

test("a monster marked noPosition can't change position", { skip: !position && 'the phone code is not here' }, () => {
  const why = (c) => position.positionProblems(c, 1, { turn: 3, turnPlayer: 'yugi', phase: 'main1' }, 'yugi', [board({ m: [c] }), board()]).length;
  assert.deepEqual([why(mon('A')), why(mon('A', { noPosition: true }))], [0, 1]);
});

test('the mark goes when the monster leaves the field', () => {
  const mine = board(), theirs = board({ m: [mon('B', { noPosition: true, user: 'joey' })] });
  const r = applyStep({ mine, theirs, step: { do: 'move', to: 'graveyard', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1 } }, picks: [{ key: 'theirs:monsters:1', side: 'theirs', zone: 'monsters', index: 1, card: theirs.m1[1].card || theirs.m1[1] }], me: 'yugi', opponent: 'joey', turn: 3 });
  assert.equal(r.theirs.graveyard.length, 1);
  assert.equal(r.theirs.graveyard[0].noPosition, undefined);
});

test('Reptilianne Medusa and Wattwoodpecker put the mark on', () => {
  const foe = mon('Foe'), theirs = board({ m: [foe] }), mine = board();
  for (const [name, i] of [['Reptilianne Medusa', 2], ['Wattwoodpecker', 0]]) {
    const r = applyStep({ mine, theirs, step: stepsOf(name)[i], picks: [{ key: 'theirs:monsters:1', side: 'theirs', zone: 'monsters', index: 1, card: foe }], me: 'yugi', opponent: 'joey', turn: 3 });
    assert.equal((r.theirs.m1[1].card || r.theirs.m1[1]).noPosition, true, name);
  }
});

test("Box of Friends: destroyed in your next End Phase, whoever's turn it is", () => {
  const at = (myTurn) => withCount(stepsOf('Box of Friends')[0], board(), [], 0, null, { theirs: board(), turn: 3, myTurn }).endPhaseTurn;
  assert.deepEqual([at(true), at(false)], ['yourNext', 'next']);
});

test('Archfiend Palabyrinth matches the targeted monster, and Penalty Game! needs exactly 4 cards', () => {
  const summon = stepsOf('Archfiend Palabyrinth')[2];
  assert.equal(summon.paid || summon.pick.paid, true);
  const mine = board({ hand: [mon('Archfiend A', { level: 4 }), mon('Archfiend B', { level: 7 })] });
  assert.deepEqual(candidates({ step: withCount(summon, mine, [{ card: mon('Archfiend T', { level: 7 }) }], 1, null, { theirs: board() }), mine, theirs: board() }).map((o) => o.card.name), ['Archfiend B']);
  const e = HANDLERS['Penalty Game!'].effects[0];
  assert.deepEqual([3, 4, 5].map((k) => !handNeedsProblem(e, board({ hand: Array.from({ length: k }, () => mon('H')) }))), [false, true, false]);
});

test('The League of Uniform Nomenclature finds the same name; Give and Take adds the Level', () => {
  const summon = stepsOf('The League of Uniform Nomenclature')[1], mine = board();
  const step = withCount(summon, mine, [{ card: mon('Twin') }], 0, null, { theirs: board() });
  assert.deepEqual(candidates({ step, mine, theirs: board(), mainDeck: [mon('Twin'), mon('Other'), mon('Twin')] }).map((o) => o.card.name), ['Twin', 'Twin']);
  assert.equal(withCount(stepsOf('Give and Take')[1], mine, [{ card: mon('Up', { level: 3 }) }], 1, null, { theirs: board() }).by, 3);
});

test('Gaia Drake: monster effects neither target nor destroy it, Spells do', () => {
  const c = mon('Gaia Drake, the Universal Force'), b = board({ m: [c] });
  const target = (type) => canBeTargeted(c, { byOwner: false, board: b, other: board(), by: mon('Y', { type }) });
  const safe = (type) => !!shieldFor(c, { cause: 'effect', turn: 3, own: b, other: board(), by: mon('Y', { type }) });
  assert.deepEqual([target('Effect Monster'), target('Spell Card'), safe('Effect Monster'), safe('Spell Card')], [false, true, true, false]);
});

test('Soul of Fire: the opponent draws first, then half the banished ATK as damage', () => {
  const steps = stepsOf('Soul of Fire');
  assert.deepEqual(steps.map((s) => s.do), ['drawTheirs', 'move', 'lp', 'turnLock']);
  // The duel screen and the bot work the amount out from the card just banished (as for Ectoplasmer).
  assert.deepEqual([steps[2].who, steps[2].equalTo, steps[2].half, steps[2].sign], ['opponent', 'atk', true, -1]);
});

test("Every handler's limit is one the app knows", () => {
  const odd = Object.entries(HANDLERS).flatMap(([name, h]) => (h.effects || []).filter((e) => e.limit && !['turn', 'duel', 'card', 'battle', 'chain'].includes(e.limit.per)).map((e) => `${name}: ${e.limit.per}`));
  assert.deepEqual(odd, []);
});
