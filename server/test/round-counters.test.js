import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterWinAt, counterWinners, counterRules } from '../shared/counters.js';
import { countOf, parseActions } from '../shared/card-actions.js';

const venom = { id: 1, name: 'Vennominaga', type: 'Effect Monster', desc: 'When 3 Hyper-Venom Counters are on this card, you win the Duel.' };

test('counter wins: 3 Hyper-Venom Counters win the Duel', () => {
  assert.equal(counterWinAt(venom), 3);
  const room = (n) => ({ host: 'a', opponent: 'b', hostBoard: { m1: [{ ...venom, exists: true, counters: n }, null], st: [] }, guestBoard: { m1: [], st: [] } });
  assert.deepEqual(counterWinners(room(2)), []);
  assert.deepEqual(counterWinners(room(3)), ['a']);
});

test('"put 1 Spell Counter" each time either player activates a Spell', () => {
  const rules = counterRules({ id: 2, name: 'Flame Lord', desc: 'Each time you or your opponent activates 1 Spell Card, put 1 Spell Counter on this card.' });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].on, 'spell');
});

test('counters on this card count from where the card is', () => {
  assert.equal(countOf({ self: 'counters' }, { self: { zone: 'spelltraps', index: 0, card: { counters: 4 } } }), 4);
  assert.equal(countOf({ self: 'counters' }, { self: { counters: 2, desc: 'x' } }), 2);
});

test('remove counters to destroy: the cost, then the effect', () => {
  const p = parseActions({ id: 3, name: 'Flame Lord', type: 'Effect Monster', desc: 'Remove 3 Spell Counters from this card to destroy all monsters on the field except this card.' });
  const steps = p.effects[0].steps;
  assert.equal(steps[0].do, 'uncounter');
  assert.equal(steps[0].n, 3);
});

test('Token rules: no attacks, no Synchro Material, no Tribute the turn they arrive', async () => {
  const { applyStep } = await import('../shared/card-actions.js');
  const { tributeBlock, materialBlock } = await import('../shared/restrictions.js');
  const board = () => ({ m1: [null, null, null, null, null], st: [], hand: [], graveyard: [], banishedZone: [] });
  const photon = parseActions({ id: 4, name: 'Photon Sanctuary', type: 'Spell Card', race: 'Normal', desc: 'Special Summon 2 "Photon Tokens" (Thunder-Type/LIGHT/Level 4/ATK 2000/DEF 0) in Defense Position. These Tokens cannot attack or be used as Synchro Material Monsters.' }).effects[0].steps[0];
  const made = applyStep({ mine: board(), theirs: board(), step: photon, picks: [], me: 'a', opponent: 'b', turn: 3 }).mine.m1.filter(Boolean);
  assert.equal(made.length, 2);
  assert.equal(made[0].chainedNoAttack, 'Photon Sanctuary');
  assert.ok(materialBlock(made[0], 'synchro', {}));
  const dandy = parseActions({ id: 5, name: 'Dandylion', type: 'Effect Monster', desc: 'Special Summon 2 "Fluff Tokens" (Plant-Type/WIND/Level 1/ATK 0/DEF 0) in Defense Position. These Tokens cannot be Tributed for a Tribute Summon during the turn they are Special Summoned.' }).effects[0].steps[0];
  const fluff = applyStep({ mine: board(), theirs: board(), step: dandy, picks: [], me: 'a', opponent: 'b', turn: 3 }).mine.m1.find(Boolean);
  assert.ok(tributeBlock(fluff, 'summon', { name: 'X', turn: 3 }));
  assert.equal(tributeBlock(fluff, 'summon', { name: 'X', turn: 4 }), null);
});

test('equips: the equipped monster as a pick, and its position and effect rules', async () => {
  const { candidates } = await import('../shared/card-actions.js');
  const { equipRuleOn, EQUIP_NO_POSITION_CHANGE, effectProof } = await import('../shared/restrictions.js');
  const mon = { id: 'm', name: 'M', exists: true, type: 'Effect Monster', user: 'a' };
  const unit = { id: 'u', name: 'Morphtronic Repair Unit', exists: true, type: 'Spell Card', desc: 'Special Summon the selected monster and equip it with this card. The equipped monster cannot change its Battle Position. The equipped monster cannot be destroyed by card effects.', equippedTo: { index: 2, id: 'm' } };
  const mine = { m1: [null, null, mon, null, null], st: [unit, null, null, null, null], hand: [], graveyard: [] };
  const theirs = { m1: [null, null, null, null, null], st: [], hand: [], graveyard: [] };
  const lab = parseActions({ id: 7, name: 'Magical Labyrinth', type: 'Spell Card', race: 'Equip', desc: 'You can Tribute the equipped monster; Special Summon 1 "Wall Shadow" from your Deck.' }).effects[0];
  const got = candidates({ mine, theirs, step: lab.steps[0], self: { side: 'mine', zone: 'spelltraps', index: 0, card: unit } });
  assert.deepEqual(got.map((o) => o.index), [2]);
  assert.ok(equipRuleOn(mon, [mine, theirs], EQUIP_NO_POSITION_CHANGE));
  assert.ok(effectProof(mon, { boards: [mine, theirs] }));
  assert.ok(!effectProof(mon, {}));
});

test('the Charmers: control lasts while this card is face-up', async () => {
  const { applyStep, candidates } = await import('../shared/card-actions.js');
  const { applyControlEquips } = await import('../shared/control-equips.js');
  const dharc = { id: 'd', name: 'Dharc the Dark Charmer', type: 'Flip Effect Monster', exists: true, user: 'a', desc: 'FLIP: Take control of 1 DARK monster your opponent controls, while this card remains face-up on the field.' };
  const foe = { id: 'f', name: 'Foe', type: 'Effect Monster', attribute: 'DARK', exists: true, user: 'b' };
  const empty = () => [null, null, null, null, null, null].map(() => ({ card: { exists: false } }));
  const mine = { m1: empty(), st: empty(), hand: [], graveyard: [] };
  const theirs = { m1: empty(), st: empty(), hand: [], graveyard: [] };
  mine.m1[1] = dharc; theirs.m1[2] = foe;
  const step = parseActions(dharc).effects[0].steps[0];
  assert.equal(step.whileFaceUp, true);
  const self = { side: 'mine', zone: 'monsters', index: 1, id: 'd', card: dharc };
  const picks = candidates({ mine, theirs, step, self });
  assert.equal(picks.length, 1);
  const done = applyStep({ mine, theirs, step, picks, me: 'a', opponent: 'b', turn: 2, self });
  const taken = done.mine.m1.find((s) => s && s.id === 'f');
  assert.equal(taken.controlWhile, 'd');
  const room = { host: 'a', opponent: 'b', hostBoard: done.mine, guestBoard: done.theirs };
  assert.ok(applyControlEquips(room, room).hostBoard.m1.some((s) => s && s.id === 'f'), 'kept while Dharc is face-up');
  const gone = { ...room, hostBoard: { ...done.mine, m1: done.mine.m1.map((s) => (s && s.id === 'd' ? { card: { exists: false } } : s)) } };
  const back = applyControlEquips(room, gone);
  assert.ok(!back.hostBoard.m1.some((s) => s && s.id === 'f'));
  assert.ok(back.guestBoard.m1.some((s) => s && s.id === 'f' && s.controlWhile === undefined), 'back to its owner');
});

test("your opponent's hand: their choice of discard, random destroy, return all, look", () => {
  const steps = (desc) => parseActions({ id: 8, name: 'X', type: 'Spell Card', race: 'Normal', desc }).effects[0].steps;
  const [d] = steps('Your opponent discards 1 card.');
  assert.equal(d.pick.side, 'theirs');
  assert.equal(d.pick.theirChoice, true);
  assert.equal(d.to, 'graveyard');
  const [r] = steps("You can discard 1 card; destroy 1 random card in your opponent's hand.").slice(1);
  assert.equal(r.pick.random, true);
  assert.equal(steps("Return all cards in your opponent's hand to the Deck.")[0].to, 'deck');
  assert.equal(steps("Look at your opponent's hand.")[0].do, 'look');
});
