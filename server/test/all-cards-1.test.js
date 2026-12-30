// The remaining cards, round 1 (batch40 on): Set cards that can't be activated, monsters that can't be
// Tributed, "during your End Phase", and picks and materials that follow the card chosen before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { withCount, candidates, applyStep } from '../shared/card-actions.js';
import { HANDLERS } from '../shared/card-handlers/index.js';
import { lockedOut } from '../shared/lockdown.js';
import { tributeBlock } from '../shared/restrictions.js';

let n = 1;
const empty = () => ({ card: { exists: false } });
const mon = (name, more = {}) => { const id = 9000 + n++; return { id, uid: `u${id}`, name, type: 'Effect Monster', frameType: 'effect', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1000, def: 1000, desc: '', user: 'yugi', exists: true, set: false, ...more }; };
const trap = (name, more = {}) => mon(name, { type: 'Trap Card', frameType: 'trap', race: 'Normal', set: true, user: 'joey', ...more });
const board = ({ m = [], s = [], ...rest } = {}) => ({ m1: [empty(), ...Array.from({ length: 5 }, (_, i) => m[i] || empty())], st: [empty(), ...Array.from({ length: 6 }, (_, i) => s[i] || empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...rest });
const room = (hostBoard, guestBoard, duel = {}) => ({ host: 'yugi', opponent: 'joey', hostBoard, guestBoard, duel: { turn: 3, turnPlayer: 'yugi', phase: 'main1', startedAt: 1, ...duel } });
const stepsOf = (name, i = 0) => HANDLERS[name].effects[i].steps;
const at = (b, side, zone, index) => { const slot = b[zone === 'monsters' ? 'm1' : 'st'][index]; return { key: `${side}:${zone}:${index}`, side, zone, index, card: slot.card || slot }; };

test('Sergeant Electro stops the Set card only while it is face-up', () => {
  const sergeant = mon('Sergeant Electro'), mine = board({ m: [sergeant] }), theirs = board({ s: [trap('Dust Tornado')] });
  const r = applyStep({ mine, theirs, step: stepsOf('Sergeant Electro')[0], picks: [at(theirs, 'theirs', 'spelltraps', 1)], self: { ...sergeant, card: sergeant, zone: 'monsters', index: 1 }, me: 'yugi', opponent: 'joey', turn: 3 });
  const stopped = r.theirs.st[1].card || r.theirs.st[1];
  assert.match(lockedOut(room(r.mine, r.theirs), stopped) || '', /Sergeant Electro/);
  assert.equal(lockedOut(room(board({ m: [{ ...sergeant, set: true }] }), r.theirs), stopped), null, 'face-down');
  assert.equal(lockedOut(room(board({ graveyard: [sergeant] }), r.theirs), stopped), null, 'gone');
});

test('Cursed Fig stops its 2 Set cards only while it is in the Graveyard', () => {
  const fig = mon('Cursed Fig'), theirs = board({ s: [trap('A'), trap('B')] });
  const r = applyStep({ mine: board({ graveyard: [fig] }), theirs, step: stepsOf('Cursed Fig')[0], picks: [1, 2].map((i) => at(theirs, 'theirs', 'spelltraps', i)), self: { ...fig, card: fig, zone: 'graveyard' }, me: 'yugi', opponent: 'joey', turn: 3 });
  for (const i of [1, 2]) assert.ok(lockedOut(room(board({ graveyard: [fig] }), r.theirs), r.theirs.st[i].card || r.theirs.st[i]), `card ${i}`);
  assert.equal(lockedOut(room(board({ banishedZone: [fig] }), r.theirs), r.theirs.st[1].card || r.theirs.st[1]), null);
});

test('"that card cannot be activated this turn": only that copy, only this turn', () => {
  const a = trap('Twin'), b = trap('Twin', { id: a.id });
  const r = (turn) => room(board(), board({ s: [a, b] }), { turn, locks: [{ kind: 'thatCard', turn: 3, uids: [a.uid], by: 'yugi' }] });
  assert.ok(lockedOut(r(3), a));
  assert.equal(lockedOut(r(3), b), null, 'the other copy');
  assert.equal(lockedOut(r(4), a), null, 'the next turn');
});

test("a monster Summoned by Zenmailfunction can't be Tributed", () => {
  assert.ok(tributeBlock(mon('A', { cannotTribute: true }), 'summon'));
  assert.ok(tributeBlock(mon('A', { cannotTribute: true }), 'cost'));
  assert.equal(tributeBlock(mon('A'), 'summon'), null);
});

test("Jinzo - Returner: destroyed in your End Phase, this turn's or the next", () => {
  const when = (myTurn) => withCount(stepsOf('Jinzo - Returner')[0], board(), [], 0, null, { theirs: board(), turn: 3, myTurn }).endPhaseTurn;
  assert.deepEqual([when(true), when(false)], [undefined, 'next']);
});

test("Tribe-Shocking Virus destroys only monsters with the banished monster's Type", () => {
  const mine = board({ m: [mon('Mine', { race: 'Fiend' })] }), theirs = board({ m: [mon('Fiend', { race: 'Fiend' }), mon('Warrior'), mon('Hidden', { race: 'Fiend', set: true })] });
  const step = withCount(stepsOf('Tribe-Shocking Virus')[1], mine, [{ card: mon('Cost', { race: 'Fiend' }) }], 1, null, { theirs });
  assert.deepEqual(candidates({ step, mine, theirs }).map((o) => o.card.name), ['Mine', 'Fiend']);
});

test('Numbers Overlay Boost attaches to the chosen monster', () => {
  const xyz = (name) => mon(name, { type: 'XYZ Monster', frameType: 'xyz', xyzMaterials: [] });
  const mine = board({ m: [xyz('Number 1: A'), xyz('Number 2: B')], hand: [mon('H1'), mon('H2')] });
  const step = withCount(stepsOf('Numbers Overlay Boost')[1], mine, [at(mine, 'mine', 'monsters', 2)], 1, null, { theirs: board() });
  const r = applyStep({ mine, theirs: board(), step, picks: mine.hand.map((card, index) => ({ key: `mine:hand:${index}`, side: 'mine', zone: 'hand', index, card })), self: { id: 1, zone: 'spelltraps', index: 1 }, me: 'yugi', opponent: 'joey', turn: 3 });
  const mats = [1, 2].map((i) => ((r.mine.m1[i].card || r.mine.m1[i]).xyzMaterials || []).length);
  assert.deepEqual([mats, r.mine.hand.length], [[0, 2], 0]);
});
