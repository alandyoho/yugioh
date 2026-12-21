import test from 'node:test';
import assert from 'node:assert/strict';
import { parseActions, describeStep, candidates, applyStep, parseWhich, leavesAfterUse } from '../shared/card-actions.js';

const card = (name, type, desc, extra = {}) => ({ id: name.length * 13 + desc.length, name, type, desc, ...extra });
const steps = (c) => parseActions(c).steps.map(describeStep);

test('reads the common staples', () => {
  assert.deepEqual(steps(card('Pot of Greed', 'Spell Card', 'Draw 2 cards.', { race: 'Normal' })), ['Draw 2 cards']);
  assert.deepEqual(steps(card('Monster Reborn', 'Spell Card', 'Target 1 monster in either GY; Special Summon it.', { race: 'Normal' })), ['Special Summon 1 monster from either graveyard']);
  assert.deepEqual(steps(card('Raigeki', 'Spell Card', 'Destroy all monsters your opponent controls.')), ['Destroy all monsters your opponent controls']);
  assert.deepEqual(steps(card('MST', 'Spell Card', 'Target 1 Spell/Trap on the field; destroy that target.')), ['Destroy 1 Spell/Trap on the field']);
  assert.deepEqual(steps(card('Reinforcement', 'Spell Card', 'Add 1 Level 4 or lower Warrior monster from your Deck to your hand.')), ['Add 1 Level 4 or lower Warrior monster from your Deck to your hand']);
  assert.deepEqual(steps(card('Upstart Goblin', 'Spell Card', 'Draw 1 card, then your opponent gains 1000 LP.')), ['Draw 1 card', 'Your opponent gains 1000 LP']);
  assert.deepEqual(steps(card('Graceful Charity', 'Spell Card', 'Draw 3 cards, then discard 2 cards.')), ['Draw 3 cards', 'Discard 2 cards']);
});

test('keeps separate effects apart and leaves what it cannot read', () => {
  const mimic = parseActions(card('Dark Mimic LV1', 'Flip Effect Monster', 'FLIP: Draw 1 card. Once per turn, during your Standby Phase: You can send this card to the GY; Special Summon 1 "Dark Mimic LV3" from your hand or Deck.'));
  assert.equal(mimic.effects.length, 2);
  assert.deepEqual(mimic.effects[0].steps.map(describeStep), ['Draw 1 card']);
  const teleport = parseActions(card('Emergency Teleport', 'Spell Card', 'Special Summon 1 Level 3 or lower Psychic-Type monster from your hand or Deck, but banish it during the End Phase of this turn.'));
  assert.equal(teleport.effects[0].note, 'But banish it during the End Phase of this turn');
  assert.deepEqual(parseActions(card('Veiler', 'Effect Monster', 'During your opponent\'s Main Phase (Quick Effect): You can send this card from your hand to the GY, then target 1 Effect Monster your opponent controls; negate the effects of that face-up monster.')).steps, []);
  assert.equal(parseWhich('1 Ritual Monster or 1 Ritual Spell'), null);
});

const mon = (name, user, extra = {}) => ({ id: name.length, name, type: 'Normal Monster', frameType: 'normal', race: 'Warrior', atk: 1500, def: 1000, level: 4, user, exists: true, set: false, defensePosition: false, ...extra });
const empty = () => ({ card: { exists: false } });
const board = (m1 = [], extra = {}) => ({ m1: [null, ...[0, 1, 2, 3, 4].map((i) => m1[i] || empty())], st: [null, ...[0, 1, 2, 3, 4, 5].map(() => empty())], hand: [], graveyard: [], banishedZone: [], lifePoints: 8000, ...extra });

test('Monster Reborn takes a monster from the opponent\'s graveyard to my field', () => {
  const step = parseActions(card('Monster Reborn', 'Spell Card', 'Target 1 monster in either GY; Special Summon it.')).steps[0];
  const mine = board();
  const theirs = board([], { graveyard: [{ ...mon('Battle Ox', 'kaiba'), exists: false }] });
  const options = candidates({ mine, theirs, step });
  assert.equal(options.length, 1);
  const r = applyStep({ mine, theirs, step, picks: options, me: 'yugi', opponent: 'kaiba', position: 'defense' });
  assert.equal(r.theirs.graveyard.length, 0);
  assert.equal(r.mine.m1[1].name, 'Battle Ox');
  assert.equal(r.mine.m1[1].defensePosition, true);
});

test('destroying sends each card to its owner\'s graveyard', () => {
  const step = parseActions(card('Dark Hole', 'Spell Card', 'Destroy all monsters on the field.')).steps[0];
  const mine = board([mon('Celtic Guardian', 'yugi')]);
  const theirs = board([mon('Battle Ox', 'kaiba'), mon('Stolen', 'yugi')]);
  const r = applyStep({ mine, theirs, step, picks: candidates({ mine, theirs, step }), me: 'yugi', opponent: 'kaiba' });
  assert.deepEqual(r.mine.graveyard.map((c) => c.name).sort(), ['Celtic Guardian', 'Stolen']);
  assert.deepEqual(r.theirs.graveyard.map((c) => c.name), ['Battle Ox']);
  assert.ok([1, 2, 3, 4, 5].every((i) => !r.mine.m1[i].exists && !r.theirs.m1[i].exists));
  assert.equal(leavesAfterUse({ type: 'Spell Card', race: 'Normal' }), true);
  assert.equal(leavesAfterUse({ type: 'Spell Card', race: 'Continuous' }), false);
});

test('a card the step is used on can be "this card"', () => {
  const step = parseActions(card('Cyber Dragon', 'Effect Monster', 'If only your opponent controls a monster, you can Special Summon this card (from your hand).')).steps[0];
  const me = mon('Cyber Dragon', 'yugi', { exists: false });
  const mine = board([], { hand: [me] });
  const options = candidates({ mine, theirs: board(), step, self: { side: 'mine', zone: 'hand', index: 0, id: me.id, card: me } });
  const r = applyStep({ mine, theirs: board(), step, picks: options, me: 'yugi', opponent: 'kaiba', position: 'attack' });
  assert.equal(r.mine.hand.length, 0);
  assert.equal(r.mine.m1[1].name, 'Cyber Dragon');
});
