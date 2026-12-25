import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDependsRule } from '../src/rules.js';
import { parseActions, applyStep, candidates } from '../shared/card-actions.js';
import { findTriggers } from '../shared/triggers.js';
import { materialBlock } from '../shared/restrictions.js';

const blank = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, deckCount: 30 });
let nextId = 5000;
const mon = (name, user, extra = {}) => ({ name, type: 'Effect Monster', race: 'Warrior', attribute: 'LIGHT', level: 4, atk: 1600, def: 1000, desc: '', id: nextId++, exists: true, user, ...extra });
const room = () => ({ host: 'ann', opponent: 'bob', hostBoard: board(), guestBoard: board(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [], startedAt: 1 } });
const read = (desc, extra = {}) => parseActions({ name: 'X', type: 'Effect Monster', race: 'Zombie', level: 2, id: nextId++, desc, ...extra });

test('Effects used from the graveyard read, with their costs', () => {
  for (const desc of [
    'If this card is in your GY: You can send the top card of your Deck to the GY, and if you do, Special Summon this card.',
    'If this card is in your GY: You can place 1 card from your hand on the top of the Deck; Special Summon this card, but banish it when it leaves the field.',
    'If this card is in your Graveyard: You can Tribute 1 monster; Special Summon this card from the Graveyard.',
    'If this card is in your Graveyard: You can banish 1 "Gem-Knight" monster from your Graveyard; add this card to your hand.',
    'If this card is in your GY: You can discard 1 "Fabled" monster to the GY, except "Fabled Kushano"; add this card to your hand.',
  ]) {
    const p = read(desc);
    assert.deepEqual(p.left, [], desc);
    assert.deepEqual(p.effects[0].from, ['graveyard'], desc);
  }
  // Plaguespreader Zombie's cost goes on top of the Deck; the summon is banished when it leaves.
  const [cost, summon] = read('If this card is in your GY: You can place 1 card from your hand on the top of the Deck; Special Summon this card, but banish it when it leaves the field.').effects[0].steps;
  assert.equal(cost.to, 'deck');
  assert.equal(cost.top, true);
  assert.equal(summon.banishOnLeave, true);
});

test('"Add this card to your hand" from the graveyard moves it there', () => {
  const mine = board();
  const me = mon('Gem-Knight Fusion', 'ann', { type: 'Spell Card', exists: false });
  mine.graveyard = [me];
  const step = read('If this card is in your Graveyard: You can banish 1 "Gem-Knight" monster from your Graveyard; add this card to your hand.').effects[0].steps[1];
  const r = applyStep({ mine, theirs: board(), step, picks: [{ key: 'self', card: me, side: 'mine', zone: 'graveyard', index: 0 }], me: 'ann', opponent: 'bob', self: { side: 'mine', zone: 'graveyard', index: 0, card: me } });
  assert.deepEqual(r.mine.hand.map((c) => c.name), ['Gem-Knight Fusion']);
  assert.deepEqual(r.mine.graveyard, []);
});

const LURRIE = 'If this card is discarded to the GY: Special Summon it.';
const WULF = 'Must be Special Summoned by a card effect. If this card is sent from your Deck to the GY: Special Summon it.';
test('Discarded and sent-from-the-Deck triggers read and fire only for that move', () => {
  const lurrie = read(LURRIE).effects[0];
  assert.equal(lurrie.trigger, 'graveyard');
  assert.equal(lurrie.fromHand, true);
  assert.equal(lurrie.steps[0].pick.self, true);
  const wulf = read(WULF).effects[0];
  assert.equal(wulf.fromDeck, true);

  const card = mon('Fabled Lurrie', 'ann', { race: 'Fiend', desc: LURRIE });
  const before = room();
  before.hostBoard.hand = [card];
  const after = structuredClone(before);
  after.hostBoard.hand = [];
  after.hostBoard.graveyard = [{ ...card, exists: false }];
  assert.equal(findTriggers(before, after, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === 'Fabled Lurrie').length, 1);
  // Destroyed on the field: not discarded.
  const onField = room();
  onField.hostBoard.m1[1] = card;
  const gone = structuredClone(onField);
  gone.hostBoard.m1[1] = blank();
  gone.hostBoard.graveyard = [{ ...card, exists: false }];
  assert.equal(findTriggers(onField, gone, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === 'Fabled Lurrie').length, 0);

  const beast = mon('Wulf, Lightsworn Beast', 'ann', { race: 'Beast', desc: WULF });
  const milled = structuredClone(before);
  milled.hostBoard.hand = [card];
  const later = structuredClone(milled);
  later.hostBoard.deckCount = 27;
  later.hostBoard.graveyard = [{ ...beast, exists: false }];
  assert.equal(findTriggers(milled, later, { me: 'ann', board: 'hostBoard' }).filter((t) => t.card.name === 'Wulf, Lightsworn Beast').length, 1);
});

test('Night Assailant: a Flip Effect Monster in the graveyard, except this card', () => {
  const p = read('When this card is sent from the hand to the Graveyard: Target 1 Flip Effect Monster in your Graveyard, except this card; return that target to the hand.');
  const step = p.effects[0].steps[0];
  assert.equal(p.effects[0].fromHand, true);
  const mine = board();
  const self = mon('Night Assailant', 'ann', { type: 'Flip Effect Monster', exists: false });
  mine.graveyard = [self, mon('Old Flip', 'ann', { type: 'Flip Effect Monster', exists: false })];
  const names = candidates({ mine, theirs: board(), step, self: { side: 'mine', zone: 'graveyard', index: 0, id: self.id, card: self } }).map((o) => o.card.name);
  assert.deepEqual(names, ['Old Flip']);
});

test('The older LP wordings and "Synchro Material Monster"', () => {
  assert.deepEqual(read('Increase your Life Points by 1000 points.').effects[0].steps, [{ do: 'lp', who: 'me', amount: 1000 }]);
  assert.deepEqual(read('Inflict 200 points of damage to your opponent\'s Life Points.').effects[0].steps, [{ do: 'lp', who: 'opponent', amount: -200 }]);
  assert.deepEqual(read('Inflict 1000 points of damage to your opponent\'s Life Points and 500 points of damage to your Life Points.').effects[0].steps.map((s) => [s.who, s.amount]), [['opponent', -1000], ['me', -500]]);
  assert.match(materialBlock({ name: 'Gagaga Magician', desc: 'This card cannot be used as a Synchro Material Monster.' }, 'synchro'), /Synchro Material/);
});

test('Toons go when "Toon World" leaves, Malefics without a Field Spell', () => {
  const before = room();
  const world = { name: 'Toon World', type: 'Spell Card', race: 'Continuous', id: nextId++, exists: true, user: 'ann', desc: '' };
  before.hostBoard.st[1] = world;
  before.hostBoard.m1[1] = mon('Toon Mermaid', 'ann', { desc: 'If "Toon World" on the field is destroyed, destroy this card.' });
  before.hostBoard.st[6] = { name: 'Field', type: 'Spell Card', race: 'Field', id: nextId++, exists: true, user: 'ann' };
  before.hostBoard.m1[2] = mon('Malefic Stardust Dragon', 'ann', { desc: 'If there is no face-up Field Spell Card on the field, destroy this card.' });
  const after = structuredClone(before);
  after.hostBoard.st[1] = blank();
  after.hostBoard.graveyard = [{ ...world, exists: false }];
  let out = applyDependsRule(before, after);
  assert.equal(out.hostBoard.m1[1].card.exists, false);
  assert.equal(out.hostBoard.m1[2].exists, true);
  const noField = structuredClone(out);
  noField.hostBoard.st[6] = blank();
  out = applyDependsRule(out, noField);
  assert.equal(out.hostBoard.m1[2].card.exists, false);
  assert.deepEqual(out.hostBoard.graveyard.map((c) => c.name), ['Toon World', 'Toon Mermaid', 'Malefic Stardust Dragon']);
});

test('An attacker that "is changed to Defense Position at the end of the Battle Phase"', () => {
  const before = room();
  before.duel.phase = 'battle';
  before.duel.attacks = [1];
  before.hostBoard.m1[1] = mon('Goblin Attack Force', 'ann', { desc: 'If this card attacks, it is changed to Defense Position at the end of the Battle Phase.' });
  before.hostBoard.m1[2] = mon('Spear Dragon', 'ann', { desc: 'If this card attacks, it is changed to Defense Position at the end of the Damage Step.' });
  const after = structuredClone(before);
  after.duel.phase = 'main2';
  const out = applyDependsRule(before, after);
  assert.equal(out.hostBoard.m1[1].defensePosition, true);
  assert.ok(!out.hostBoard.m1[2].defensePosition, 'it did not attack');
});
