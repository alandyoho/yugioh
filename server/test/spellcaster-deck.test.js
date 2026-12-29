import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, describeStep, applyStep, counterProblem, withCount, candidates } from '../shared/card-actions.js';

const empty = () => ({ card: { defenseMode: false, exists: false } });
const board = () => ({ m1: [null, 1, 2, 3, 4, 5].map(() => empty()), st: [null, 1, 2, 3, 4, 5, 6].map(() => empty()), hand: [], graveyard: [], banishedZone: [] });
const card = (name, type, desc, more = {}) => ({ id: name.length * 7, name, type, desc, race: 'Spellcaster', level: 4, atk: 1000, def: 1000, ...more });
const read = (c) => parseActions(c).effects.map((e) => e.steps.map(describeStep).join('; '));

test('Mei-Kou destroys a face-up Continuous Spell or Continuous Trap', () => {
  const mei = card('Mei-Kou, Master of Barriers', 'Effect Monster', 'You can Tribute this card, then target 1 face-up Continuous Spell or Continuous Trap Card on the field; destroy that target.');
  assert.deepEqual(read(mei), ['Send this card to the graveyard; Destroy 1 face-up Continuous Spell/Trap on the field']);
  const step = parseActions(mei).effects[0].steps[1];
  const mine = board(); const theirs = board();
  theirs.st[1] = { id: 1, name: 'Messenger of Peace', type: 'Spell Card', race: 'Continuous', exists: true };
  theirs.st[2] = { id: 2, name: 'Pot of Greed', type: 'Spell Card', race: 'Normal', exists: true };
  theirs.st[3] = { id: 3, name: 'Skull Lair', type: 'Trap Card', race: 'Continuous', exists: true };
  assert.deepEqual(candidates({ mine, theirs, step }).map((o) => o.card.name).sort(), ['Messenger of Peace', 'Skull Lair']);
});

test('Disenchanter can take a counter from either player\'s card', () => {
  const dis = card('Disenchanter', 'Effect Monster', 'Once per turn: You can target 1 face-up Spell on the field; remove 1 Spell Counter from anywhere on the field, and if you do, return that target to the hand.');
  const [uncounter] = parseActions(dis).effects[0].steps;
  assert.equal(uncounter.from, 'any');
  const mine = board(); const theirs = board();
  theirs.st[1] = { id: 9, name: 'Magical Citadel of Endymion', type: 'Spell Card', race: 'Field', exists: true, counters: 2 };
  assert.equal(counterProblem({ mine, theirs, steps: [uncounter] }), null);
  assert.equal(applyStep({ mine, theirs, step: uncounter, picks: [], me: 'a', opponent: 'b' }).theirs.st[1].counters, 1);
  assert.match(counterProblem({ mine, theirs: board(), steps: [uncounter] }), /no Spell Counters/);
});

test('Xyz Energy detaches from any Xyz Monster you control; Zero Gravity turns every face-up monster', () => {
  assert.deepEqual(read(card('Xyz Energy', 'Spell Card', 'Detach 1 Xyz Material you control to target 1 face-up monster your opponent controls; destroy that target.', { race: 'Normal' })),
    ['Detach 1 material from an Xyz Monster you control; Destroy 1 face-up monster your opponent controls']);
  assert.deepEqual(read(card('Zero Gravity', 'Trap Card', 'Change the battle positions of all face-up monsters on the field.', { race: 'Normal' })),
    ['Change the battle position of all face-up monsters on the field']);
});

test('Miracle Restoring and Endymion, the Master Magician', () => {
  assert.deepEqual(read(card('Miracle Restoring', 'Trap Card', 'Remove 2 Spell Counters from your side of the field, then target 1 "Dark Magician" or "Buster Blader" in your Graveyard; Special Summon that target.', { race: 'Normal' })),
    ['Remove 2 counters from your cards; Special Summon 1 "Dark Magician" or "Buster Blader" card from your graveyard']);
  const endymion = card('Endymion, the Master Magician', 'Effect Monster', 'You can Special Summon this card (from your hand or GY) by removing 6 Spell Counters from a "Magical Citadel of Endymion" you control.', { level: 7 });
  const [cost] = parseActions(endymion).effects[0].steps;
  assert.equal(cost.named, 'Magical Citadel of Endymion');
  const mine = board();
  mine.st[1] = { id: 4, name: 'Mythical Beast Cerberus', type: 'Effect Monster', exists: true, counters: 6 };
  mine.st[6] = { id: 5, name: 'Magical Citadel of Endymion', type: 'Spell Card', race: 'Field', exists: true, counters: 5 };
  assert.match(counterProblem({ mine, theirs: board(), steps: [cost] }), /with 6 counters/);
  mine.st[6] = { ...mine.st[6], counters: 7 };
  const r = applyStep({ mine, theirs: board(), step: cost, picks: [], me: 'a', opponent: 'b' });
  assert.equal(r.mine.st[6].counters, 1);
  assert.equal(r.mine.st[1].counters, 6);
});

test('Magical Exemplar Summons a Spellcaster whose Level is the number of counters removed', () => {
  const ex = card('Magical Exemplar', 'Effect Monster', 'Once per turn: You can remove any number of Spell Counters from this card; Special Summon 1 Spellcaster monster from your hand or GY whose Level is equal to the number of Spell Counters you removed.');
  const [cost, summon] = parseActions(ex).effects[0].steps;
  assert.equal(cost.n, 'any');
  const mine = board();
  mine.hand = [{ id: 21, name: 'Skilled Dark Magician', type: 'Effect Monster', race: 'Spellcaster', level: 4 }, { id: 22, name: 'Dark Magician', type: 'Normal Monster', race: 'Spellcaster', level: 7 }];
  const options = candidates({ mine, theirs: board(), step: withCount(summon, mine, [], 7) });
  assert.deepEqual(options.map((o) => o.card.name), ['Dark Magician']);
});

test('Crystal Seer: the top 2 cards, 1 to the hand and the other to the bottom of the Deck', async () => {
  const { applySpecial } = await import('../src/special-effects.js');
  const blank = () => ({ card: { defenseMode: false, exists: false } });
  const b = () => ({ m1: [0, 1, 2, 3, 4, 5].map(blank), st: [0, 1, 2, 3, 4, 5, 6].map(blank), hand: [], graveyard: [], banishedZone: [], lifePoints: 8000 });
  const r = { host: 'ann', opponent: 'bob', hostBoard: b(), guestBoard: b(), duel: { turn: 3, turnPlayer: 'ann', phase: 'main1', log: [] } };
  const seer = { id: 77, name: 'Crystal Seer', type: 'Flip Effect Monster', exists: true, user: 'ann', desc: '' };
  r.hostBoard.m1[1] = seer;
  const deck = ['a', 'b', 'c', 'd'].map((n, i) => ({ id: 100 + i, name: n, type: 'Effect Monster' }));
  const mine = { mainDeck: deck, extraDeck: [] };
  const theirs = { mainDeck: [], extraDeck: [] };
  const first = applySpecial({ room: r, mine, theirs, username: 'ann', request: { name: 'Crystal Seer', id: 77 } });
  assert.deepEqual(first.result.top.map((c) => c.name), ['a', 'b']);
  assert.equal(mine.mainDeck.length, 4);
  applySpecial({ room: r, mine, theirs, username: 'ann', request: { name: 'Crystal Seer', id: 77, choice: 101 } });
  assert.deepEqual(r.hostBoard.hand.map((c) => c.name), ['b']);
  assert.deepEqual(mine.mainDeck.map((c) => c.name), ['c', 'd', 'a']);
});
