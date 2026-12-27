import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { detach } from '../shared/xyz.js';
import { findResponses, applyResponse } from '../shared/attack-responses.js';
import { findActivationResponses, payResponse, applyChainRule } from '../shared/activation-responses.js';
import { findSummonResponses, paySummonResponse } from '../shared/summon-responses.js';
import { applyControlEquips } from '../shared/control-equips.js';
import { applyRoomRules } from '../src/rules.js';
import { tributeBlock } from '../shared/restrictions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
const mon = (name, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'EARTH', level: 4, atk: 1800, def: 1000, id: Math.floor(Math.random() * 1e8), exists: true, desc: '', ...extra });
const mat = (name, user) => ({ ...mon(name), exists: false, user });
const xyz = (name, desc, mats, user = 'ann') => mon(name, { type: 'XYZ Monster', frameType: 'xyz', desc, xyzMaterials: mats, user });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 4, turnPlayer: 'ann', phase: 'main1', log: [] } });

test('detach takes the oldest materials to their owners', () => {
  const b = board(), o = board();
  b.m1[1] = xyz('X', '', [mat('A', 'ann'), mat('B', 'bob'), mat('C', 'ann')]);
  assert.equal(detach({ board: b, other: o, index: 1, n: 4, owner: 'ann' }), null);
  detach({ board: b, other: o, index: 1, n: 2, owner: 'ann' });
  assert.deepEqual(b.m1[1].xyzMaterials.map((m) => m.name), ['C']);
  assert.deepEqual(b.graveyard.map((c) => c.name), ['A']);
  assert.deepEqual(o.graveyard.map((c) => c.name), ['B']);
});

test('Number 39: Utopia detaches to negate an attack and stays', () => {
  const d = board(), a = board();
  d.m1[2] = xyz('Number 39: Utopia', 'x', [mat('A', 'bob')], 'bob');
  a.m1[1] = mon('Attacker', { user: 'ann' });
  const pending = { attackerIndex: 1, attackerId: a.m1[1].id, targetIndex: 2 };
  const [opt] = findResponses({ board: d, duel: { turn: 3 }, pending });
  assert.equal(opt.card.name, 'Number 39: Utopia');
  const r = applyResponse({ option: opt, defender: d, attacker: a, pending, defenderName: 'bob', attackerName: 'ann', turn: 3 });
  assert.equal(r.stop, true);
  assert.equal(r.defender.m1[2].name, 'Number 39: Utopia');
  assert.equal(r.defender.m1[2].xyzMaterials.length, 0);
  d.m1[2] = { ...d.m1[2], xyzMaterials: [] };
  assert.equal(findResponses({ board: d, duel: { turn: 3 }, pending }).filter((o) => o.entry).length, 0);
});

test('Evolzar Dolkka negates a monster effect and destroys it, keeping itself', () => {
  const r = room();
  r.guestBoard.m1[3] = xyz('Evolzar Dolkka', 'x', [mat('A', 'bob'), mat('B', 'bob')], 'bob');
  r.hostBoard.m1[1] = mon('Sangan', { user: 'ann' });
  const p = { by: 'ann', board: 'hostBoard', kind: 'monster', name: 'Sangan', id: r.hostBoard.m1[1].id, zone: 'monsters', index: 1, at: 10, turn: 4, chain: [] };
  const [opt] = findActivationResponses({ board: r.guestBoard, duel: r.duel, pending: p, room: r });
  assert.equal(opt.from, 'm1');
  const paid = payResponse({ option: opt, responder: r.guestBoard });
  assert.equal(paid.m1[3].xyzMaterials.length, 1);
  // Through the Chain: the responder passes, nothing answers it, Sangan's effect is negated and Sangan destroyed.
  const before = { ...r, duel: { ...r.duel, pendingActivation: p } };
  const link = { by: 'bob', board: 'guestBoard', kind: 'monster', name: 'Evolzar Dolkka', id: r.guestBoard.m1[3].id, zone: 'monsters', index: 3, at: 11, turn: 4, response: 'Evolzar Dolkka', chain: [p] };
  const after = applyChainRule(before, { ...r, guestBoard: paid, duel: { ...r.duel, pendingActivation: { ...link, passed: true } } });
  assert.equal(after.duel.activationAnswer.negated, true);
  assert.equal(after.hostBoard.m1[1].card ? after.hostBoard.m1[1].card.exists : after.hostBoard.m1[1].exists, false);
  assert.equal(after.guestBoard.m1[3].name, 'Evolzar Dolkka');
});

test('Evolzar Laggia answers a Summon by detaching 2', () => {
  const r = room();
  r.guestBoard.m1[2] = xyz('Evolzar Laggia', 'x', [mat('A', 'bob'), mat('B', 'bob')], 'bob');
  const pending = { by: 'ann', board: 'hostBoard', at: 5, turn: 4, summons: [{ how: 'normal', index: 1, id: 1, atk: 1700 }] };
  const [opt] = findSummonResponses({ board: r.guestBoard, duel: r.duel, pending, room: r });
  assert.equal(opt.card.name, 'Evolzar Laggia');
  const paid = paySummonResponse({ option: opt, responder: r.guestBoard });
  assert.equal(paid.m1[2].name, 'Evolzar Laggia');
  assert.equal(paid.m1[2].xyzMaterials.length, 0);
});

test('reads the control cards and the popular Xyz effects', () => {
  const steps = (desc, extra = {}) => parseActions({ name: 'X', type: 'Spell Card', race: 'Normal', desc, ...extra }).effects.map((e) => e.steps.map((s) => s.do + (s.control ? '+control' : '') + (s.give ? '+give' : '') + (s.untilEndPhase ? '+untilEnd' : '') + (s.noAttack ? '+noAttack' : '')));
  assert.deepEqual(steps('Target 1 monster your opponent controls; until the End Phase, take control of that target, but it cannot declare an attack or be Tributed.'), [['move+control+untilEnd+noAttack']]);
  assert.deepEqual(steps('Pay 800 LP, then target 1 face-up monster your opponent controls that can be Normal Summoned/Set; take control of that target until the End Phase.'), [['lp', 'move+control+untilEnd']]);
  assert.deepEqual(steps('Return control of all monsters on the field to their original owners.'), [['returnControl']]);
  assert.deepEqual(steps('Select 1 face-up monster you control to activate this card. Give control of the selected monster to your opponent until the End Phase of this turn.', { race: 'Normal', type: 'Trap Card' }), [['move+give+untilEnd']]);
  const x = { type: 'XYZ Monster', frameType: 'xyz' };
  assert.deepEqual(steps('2 Level 3 monsters\nOnce per turn: You can detach 1 material from this card, then target 1 banished Level 4 or lower monster; Special Summon that target to your field.', x), [['detach', 'move']]);
  assert.deepEqual(steps('2 Level 4 monsters\nYou can detach 2 materials from this card, then target 1 Special Summoned monster your opponent controls in face-up Attack Position; attach it to this card as material.', x), [['detach', 'attach']]);
});

test('"all other cards" leaves the card itself (Evilswarm Exciton Knight)', () => {
  const ek = xyz('Evilswarm Exciton Knight', '2 Level 4 monsters\nOnce per chain, during your Main Phase or your opponent\'s Battle Phase, if your opponent has more total cards in their hand and field than you do (Quick Effect): You can detach 1 material from this card; destroy all other cards on the field, also your opponent takes no further damage this turn.', [mat('A', 'ann')]);
  const effect = parseActions(ek).effects[0];
  const step = effect.steps.find((s) => s.do === 'move');
  const mine = board(), theirs = board();
  mine.m1[1] = ek; mine.m1[2] = mon('Mine', { user: 'ann' }); theirs.m1[1] = mon('Theirs', { user: 'bob' });
  const keys = candidates({ step, mine, theirs, self: { side: 'mine', zone: 'monsters', index: 1, id: ek.id, card: ek } }).map((c) => c.key);
  assert.ok(!keys.includes('mine:monsters:1'));
  assert.ok(keys.includes('mine:monsters:2') && keys.includes('theirs:monsters:1'));
});

test('taking control keeps the materials; Mind Control stops Tributes; giving and Owner\'s Seal', () => {
  const mine = board(), theirs = board();
  theirs.m1[2] = xyz('Their Xyz', 'x', [mat('A', 'bob')], 'bob');
  const take = { do: 'move', pick: { from: ['monsters'], side: 'theirs', filter: { kind: 'monster' }, n: 1, target: true }, to: 'field', control: true, untilEndPhase: true, noAttack: true, noTribute: true, position: 'keep' };
  const r = applyStep({ mine, theirs, step: take, picks: [{ side: 'theirs', zone: 'monsters', index: 2, card: theirs.m1[2] }], me: 'ann', opponent: 'bob', turn: 4 });
  const got = r.mine.m1.find((c) => c && c.name === 'Their Xyz');
  assert.equal(got.xyzMaterials.length, 1);
  assert.equal(r.theirs.graveyard.length, 0);
  assert.equal(got.noAttackTurn, 4);
  assert.match(tributeBlock(got, 'summon'), /can't be Tributed/);
  // Owner's Seal sends it back.
  const back = applyStep({ mine: r.mine, theirs: r.theirs, step: { do: 'returnControl' }, picks: [], me: 'ann', opponent: 'bob', turn: 4 });
  assert.ok(back.theirs.m1.some((c) => c && c.name === 'Their Xyz' && !c.controlTaken));
  // Shien's Spy: my monster to their field until the End Phase.
  const mine2 = board(); mine2.m1[1] = mon('Spy Target', { user: 'ann' });
  const give = { do: 'move', pick: { from: ['monsters'], side: 'mine', filter: { kind: 'monster' }, n: 1, target: true }, to: 'field', give: true, untilEndPhase: true };
  const g = applyStep({ mine: mine2, theirs: board(), step: give, picks: [{ side: 'mine', zone: 'monsters', index: 1, card: mine2.m1[1] }], me: 'ann', opponent: 'bob', turn: 4 });
  const gone = g.theirs.m1.find((c) => c && c.name === 'Spy Target');
  assert.equal(gone.user, 'ann');
  assert.equal(gone.controlTaken, true);
});

test('Snatch Steal takes the equipped monster, gives LP each Standby Phase, and gives it back', () => {
  const snatch = { name: 'Snatch Steal', type: 'Spell Card', race: 'Equip', id: 45986603, exists: true, set: false, user: 'ann', desc: 'Equip only to a monster your opponent controls. Take control of the equipped monster. During each of your opponent\'s Standby Phases: They gain 1000 Life Points.' };
  let r = room();
  r.guestBoard.m1[3] = mon('Prize', { user: 'bob' });
  r.hostBoard.st[1] = { ...snatch, equippedTo: { board: 'guestBoard', index: 3, id: r.guestBoard.m1[3].id } };
  r = applyControlEquips(null, r);
  const i = r.hostBoard.m1.findIndex((c) => c && c.name === 'Prize');
  assert.ok(i > 0);
  assert.equal(r.hostBoard.st[1].equippedTo.board, 'hostBoard');
  // Bob's Standby Phase: Bob gains 1000.
  const standby = { ...r, duel: { ...r.duel, turn: 5, turnPlayer: 'bob', phase: 'standby' } };
  assert.equal(applyControlEquips({ ...r, duel: { ...r.duel, phase: 'end' } }, standby).guestBoard.lifePoints, 9000);
  // Through the full server rules: Snatch Steal destroyed, Prize goes back.
  const next = structuredClone(r);
  next.hostBoard.st[1] = blank();
  next.hostBoard.graveyard = [{ ...snatch, exists: false }];
  const after = applyRoomRules(r, next);
  assert.ok(after.guestBoard.m1.some((c) => c && c.name === 'Prize' && !c.controlBy));
  assert.ok(!after.hostBoard.m1.some((c) => c && c.name === 'Prize'));
});

test('Slacker Magician can answer an activation by detaching 1', () => {
  const r = room();
  r.guestBoard.m1[2] = xyz('Slacker Magician', 'x', [mat('A', 'bob')], 'bob');
  const pending = { by: 'ann', board: 'hostBoard', kind: 'spell', name: 'Book of Moon', id: 1, zone: 'spelltraps', index: 1, at: 5, turn: 4 };
  const opts = findActivationResponses({ board: r.guestBoard, duel: r.duel, pending, room: r });
  assert.ok(opts.some((o) => o.card.name === 'Slacker Magician'));
  const none = room();
  none.guestBoard.m1[2] = xyz('Slacker Magician', 'x', [], 'bob');
  assert.ok(!findActivationResponses({ board: none.guestBoard, duel: none.duel, pending, room: none }).some((o) => o.card.name === 'Slacker Magician'));
});

test("Silent Swordsman: an opponent's Spell that targets it does nothing to it", () => {
  const sw = mon('Silent Swordsman LV3', { user: 'bob', desc: "Negate your opponent's Spell effects that target this card." });
  const mine = board(), theirs = board();
  theirs.m1[1] = sw;
  const step = { do: 'move', destroy: true, to: 'graveyard', pick: { from: ['monsters'], side: 'theirs', filter: {}, n: 1, target: true } };
  const r = applyStep({ mine, theirs, step, picks: [{ side: 'theirs', zone: 'monsters', index: 1, card: sw }], me: 'ann', opponent: 'bob', turn: 4, self: { card: { name: 'X', type: 'Spell Card' } } });
  assert.equal(r.theirs.m1[1].exists, true);
  assert.match(r.replaced[0], /Silent Swordsman/);
});
